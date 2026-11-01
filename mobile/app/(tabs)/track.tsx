/**
 * Titre à l'unité — l'écran qui justifie une app native.
 *
 * Depuis Spotify : « Partager → Casier ». Le lien arrive par l'intention
 * Android, `PartageRacine` l'ouvre ici avec `?lien=` et le classement démarre
 * sans autre geste.
 */

import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, Text, TextInput, View } from 'react-native';

import { ErrorBanner, Loading } from '@/components/Feedback';
import { Pochette } from '@/components/Pochette';
import { SquareSwitch } from '@/components/SquareSwitch';
import { Touche } from '@/components/Touche';
import { useI18n } from '@/lib/i18n';
import * as api from '@/lib/api';
import { colors, styles } from '@/lib/theme';

/** Couleur du verdict, pour repérer d'un coup d'œil ce qui a échoué. */
function statusColor(status: api.Verdict): string {
  if (status === 'failed') return colors.error;
  if (status === 'added') return colors.accent;
  if (status === 'playlist_missing') return colors.warn;
  return colors.muted;
}

export default function TrackScreen() {
  const { t } = useI18n();
  const [link, setLink] = useState('');
  const [add, setAdd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<api.ClassifyResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  const { lien, partage } = useLocalSearchParams<{ lien?: string; partage?: string }>();
  // Le classement est asynchrone : sans cette garde, un rendu intermédiaire
  // relancerait la requête sur le même partage.
  const handled = useRef<string | null>(null);

  const classify = useCallback(
    async (target: string, withAdd: boolean) => {
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        setResult(await api.classifyTrack(target, withAdd));
      } catch (err) {
        setError(err);
      } finally {
        setBusy(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!lien || !partage || handled.current === partage) return;

    handled.current = partage;
    setLink(lien);
    void classify(lien, add);
  }, [lien, partage, add, classify]);

  // Ctrl+V sans avoir à cliquer dans le champ. Dans un champ, le navigateur colle
  // déjà tout seul.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      const surColler = (evenement: ClipboardEvent) => {
        const cible = evenement.target as HTMLElement | null;
        if (cible?.tagName === 'INPUT' || cible?.tagName === 'TEXTAREA') return;
        const texte = evenement.clipboardData?.getData('text').trim();
        if (texte) setLink(texte);
      };
      document.addEventListener('paste', surColler);
      return () => document.removeEventListener('paste', surColler);
    }, [])
  );

  const canSubmit = link.trim().length > 0 && !busy;
  const casiers = result?.rows.filter((row) => row.key !== null) ?? [];
  const lignes = result?.rows.filter((row) => row.key === null || row.status === 'failed') ?? [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={[styles.card, { borderTopWidth: 0 }]}>
        <Text style={styles.muted}>{t('titre.aide')}</Text>

        <TextInput
          style={styles.input}
          aria-label={t('titre.classer')}
          value={link}
          onChangeText={setLink}
          placeholder="https://open.spotify.com/track/…"
          placeholderTextColor={colors.faint}
          autoCapitalize="none"
          autoCorrect={false}
        />

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.text}>{t('titre.ajouter')}</Text>
            <Text style={styles.muted}>{t('titre.ajouter_aide')}</Text>
          </View>
          <SquareSwitch
            label={t('titre.ajouter')}
            value={add}
            onValueChange={setAdd}
            disabled={busy}
          />
        </View>

        <Touche
          style={[styles.button, !canSubmit && styles.disabled]}
          disabled={!canSubmit}
          onPress={() => classify(link.trim(), add)}
        >
          <Text style={styles.buttonText}>{busy ? t('titre.en_cours') : t('titre.valider')}</Text>
        </Touche>
      </View>

      {busy && <Loading label={t('titre.analyse')} />}

      <ErrorBanner error={error} onRetry={() => classify(link.trim(), add)} />

      {result && (
        <View style={styles.card}>
          <Text style={styles.heading}>{result.track.title}</Text>
          <Text style={styles.label}>
            {result.track.artists.join(', ')} · {result.track.release_date?.slice(0, 4)} ·{' '}
            {t('titre.n_casiers', { n: casiers.length })}
          </Text>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {casiers.map((row) => (
              <Pochette
                key={row.key}
                taille={132}
                casier={{
                  key: row.key as string,
                  name: row.name,
                  legende: t(`verdict.${row.status}`, { detail: '' }),
                }}
              />
            ))}
          </View>

          {/* « Titres likés » n'est pas un casier, et un échec a besoin de la
              place de son détail : les deux gardent une ligne. */}
          {lignes.map((row, index) => (
            <View key={index} style={styles.listRow}>
              <Text style={[styles.text, { flex: 1 }]} numberOfLines={1}>
                {row.name === api.LIKED_SONGS ? t('verdict.liked_songs') : row.name}
              </Text>
              <Text style={[styles.chipText, { color: statusColor(row.status) }]}>
                {t(`verdict.${row.status}`, { detail: row.detail ?? '' })}
              </Text>
            </View>
          ))}

          {!add && (
            <Text style={styles.muted}>{t('titre.rien_modifie')}</Text>
          )}
        </View>
      )}
    </ScrollView>
  );
}
