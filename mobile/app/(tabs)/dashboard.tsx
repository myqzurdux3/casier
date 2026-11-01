/** Accueil : chiffres, action principale, casiers, tâches secondaires. */

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { Empty, ErrorBanner, Loading } from '@/components/Feedback';
import { Grille } from '@/components/Grille';
import { Touche } from '@/components/Touche';
import * as api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDonnee } from '@/lib/cache';
import { useI18n, type Traduire } from '@/lib/i18n';
import { ouvrirLien } from '@/lib/stockage';
import { bannerStyle, colors, styles } from '@/lib/theme';

/**
 * Copies de `spotify_sort/config.py`, uniquement pour estimer la durée d'un tri
 * sans ajouter d'appel réseau. Une dérive entre les deux fausse l'estimation
 * affichée, jamais le classement lui-même — le serveur reste seul maître.
 */
const BATCH_SIZE = 40;
const MAX_CONCURRENCY = 6;
/** Ordre de grandeur d'un lot classé par Claude. Volontairement grossier. */
const SECONDES_PAR_LOT = 25;

/**
 * Durée approximative d'un tri.
 *
 * Le premier lot part seul — il amorce le cache de prompt que les suivants
 * relisent —, puis les autres passent par vagues de MAX_CONCURRENCY.
 */
function estimation(likedCount: number, t: Traduire): string {
  const lots = Math.ceil(likedCount / BATCH_SIZE);
  if (lots === 0) return t('accueil.rien_a_classer');
  const vagues = 1 + Math.ceil((lots - 1) / MAX_CONCURRENCY);
  const secondes = vagues * SECONDES_PAR_LOT;
  return secondes < 90 ? `~${secondes} s` : `~${Math.round(secondes / 60)} min`;
}

const ACTION_PRINCIPALE: api.JobAction = 'sort';

const SECONDAIRES: api.JobAction[] = [
  'fetch',
  'import',
  'sync-likes',
  'reference',
  'doctor',
];

function Chip({ on, label }: { on: boolean; label: string }) {
  return (
    <View
      style={[
        styles.chip,
        on
          ? { backgroundColor: colors.accent, borderColor: colors.accent }
          : { backgroundColor: 'transparent', borderColor: colors.warn },
      ]}
    >
      <Text style={[styles.chipText, { color: on ? colors.onAccent : colors.warn }]}>
        {label}
      </Text>
    </View>
  );
}

export default function DashboardScreen() {
  const { signOut } = useAuth();
  const { t } = useI18n();
  const etat = useDonnee('etat', api.getStatus);
  const resume = useDonnee('resume', api.getResumeOuRien);
  const [erreurAction, setErreurAction] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const status = etat.donnee;
  const erreur = erreurAction ?? etat.erreur;

  const refresh = useCallback(() => {
    etat.rafraichir();
    resume.rafraichir();
  }, [etat.rafraichir, resume.rafraichir]);
  useFocusEffect(refresh);

  const casiers = useMemo(
    () =>
      [...(resume.donnee?.playlists ?? [])]
        .sort((a, b) => b.count - a.count)
        .map((p) => ({ key: p.key, name: p.name, legende: p.count })),
    [resume.donnee]
  );
  const ouvrir = useCallback(
    (key: string) => router.push({ pathname: '/casier/[key]', params: { key } }),
    []
  );

  async function launch(action: api.JobAction) {
    setBusy(true);
    setErreurAction(null);
    try {
      const { job_id } = await api.startJob(action);
      router.push({ pathname: '/job', params: { id: job_id } });
    } catch (err) {
      // Un job déjà en cours n'est pas un échec : on va le regarder.
      if (err instanceof api.ApiError && err.code === 'job_busy' && err.jobId) {
        router.push({ pathname: '/job', params: { id: err.jobId } });
      } else {
        setErreurAction(err);
      }
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    try {
      await api.logout();
    } finally {
      await signOut();
      router.replace('/login');
    }
  }

  if (!status && !erreur) return <Loading label={t('commun.lecture_etat')} />;

  const entete = (
    <View>
      <ErrorBanner error={erreur} onRetry={refresh} />
      {!status && erreur ? <Empty>{t('accueil.etat_illisible')}</Empty> : null}

      {status && (
        <>
          <View style={[styles.card, { borderTopWidth: 0 }]}>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.metric}>{status.liked_count}</Text>
                <Text style={styles.label}>{t('accueil.titres_en_cache')}</Text>
              </View>
              <View style={{ flex: 1, gap: 2, paddingLeft: 20 }}>
                <Text style={styles.metric}>
                  {status.has_result ? status.playlist_count : '—'}
                </Text>
                <Text style={styles.label}>{t('accueil.casiers')}</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <Chip
                on={status.spotify_ready}
                label={t(status.spotify_ready ? 'accueil.compte_lie' : 'accueil.compte_non_lie')}
              />
              <Chip
                on={status.anthropic_ready}
                label={t(status.anthropic_ready ? 'accueil.cle_ok' : 'accueil.cle_absente')}
              />
            </View>
          </View>

          {!status.spotify_ready && (
            <View style={[styles.banner, bannerStyle('warn')]}>
              <Text style={styles.text}>{t('accueil.avertissement_spotify')}</Text>
              <Touche
                style={[styles.buttonGhost, { marginTop: 10 }]}
                onPress={() =>
                  void api
                    .lierSpotify()
                    .then(({ url }) => ouvrirLien(url))
                    .catch(setErreurAction)
                }
              >
                <Text style={styles.buttonGhostText}>{t('accueil.lier_compte')}</Text>
              </Touche>
            </View>
          )}

          <View style={[styles.card, { borderTopWidth: 0 }]}>
            {status.job ? (
              <Touche
                style={styles.button}
                onPress={() => router.push({ pathname: '/job', params: { id: status.job!.id } })}
              >
                <Text style={styles.buttonText}>
                  {t('accueil.suivre_job', { name: status.job.name })}
                </Text>
              </Touche>
            ) : (
              <>
                <Touche
                  style={[styles.button, busy && styles.disabled]}
                  disabled={busy}
                  onPress={() => launch(ACTION_PRINCIPALE)}
                >
                  <Text style={styles.buttonText}>{t('accueil.trier')}</Text>
                </Touche>
                <Text style={[styles.label, { textAlign: 'center' }]}>
                  {t('accueil.estimation', {
                    count: status.liked_count,
                    duree: estimation(status.liked_count, t),
                  })}
                </Text>
              </>
            )}
          </View>
        </>
      )}
    </View>
  );

  const pied = status ? (
    <View style={{ marginTop: 16 }}>
      <View style={styles.card}>
        <Text style={styles.label}>{t('accueil.autres_taches')}</Text>
        {SECONDAIRES.map((action) => (
          <Touche
            key={action}
            style={[styles.listRow, busy && styles.disabled]}
            disabled={busy}
            accessibilityHint={t(`tache.${action}.aide`)}
            onPress={() => launch(action)}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.text}>{t(`tache.${action}`)}</Text>
              <Text style={styles.muted}>{t(`tache.${action}.aide`)}</Text>
            </View>
          </Touche>
        ))}
      </View>
      <View style={styles.card}>
        <Touche style={styles.listRow} onPress={disconnect}>
          <Text style={[styles.text, { flex: 1, color: colors.muted }]}>
            {t('accueil.deconnexion')}
          </Text>
        </Touche>
      </View>
    </View>
  ) : undefined;

  return (
    <Grille
      casiers={casiers}
      entete={entete}
      pied={pied}
      vide={status ? <Empty>{t('tri.aucun_casier')}</Empty> : undefined}
      chargement={etat.chargement || resume.chargement}
      surOuvrir={ouvrir}
      surRafraichir={refresh}
    />
  );
}
