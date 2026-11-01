/**
 * Progression d'un job : barre lue dans les lots, journal repliable.
 *
 * Le curseur `since` ne redemande que les lignes nouvelles : un tri produit des
 * centaines de lignes qu'il serait absurde de retélécharger à chaque sondage.
 */

import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { type ElementRef, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Text, View } from 'react-native';

import { ErrorBanner, Loading } from '@/components/Feedback';
import { Touche } from '@/components/Touche';
import * as api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cache } from '@/lib/cache';
import { useI18n } from '@/lib/i18n';
import { DUREE_MS, useMouvementReduit } from '@/lib/mouvement';
import { lireProgression } from '@/lib/progression';
import { bannerStyle, colors, styles } from '@/lib/theme';

const POLL_MS = 1500;
/** Sous cette distance du bas, on considère que le lecteur suit le journal. */
const SEUIL_SUIVI = 40;

function Barre({ fraction }: { fraction: number }) {
  const reduit = useMouvementReduit();
  const largeur = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(largeur, {
      toValue: fraction,
      duration: reduit ? 0 : DUREE_MS,
      // `width` ne passe pas par le pilote natif.
      useNativeDriver: false,
    }).start();
  }, [fraction, reduit, largeur]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface, overflow: 'hidden' }}
    >
      <Animated.View
        style={{
          height: '100%',
          backgroundColor: colors.text,
          width: largeur.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
    </View>
  );
}

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { signedIn } = useAuth();
  const [lines, setLines] = useState<string[]>([]);
  const [job, setJob] = useState<api.JobSnapshot | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [journalOuvert, setJournalOuvert] = useState(true);
  const cursor = useRef(0);
  const suivi = useRef(true);
  const liste = useRef<ElementRef<typeof FlatList<string>>>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const snapshot = await api.getJob(id, cursor.current);
        if (!alive) return;

        if (snapshot.lines.length) {
          cursor.current = snapshot.next;
          setLines((previous) => [...previous, ...snapshot.lines]);
        }
        setJob(snapshot);
        setError(null);

        // On s'arrête net à la fin : le statut n'est publié qu'après le journal
        // complet, donc plus rien ne peut arriver ensuite.
        if (snapshot.status === 'running') {
          timer = setTimeout(poll, POLL_MS);
        } else {
          // Le job vient de changer le classement : les écrans doivent le relire.
          cache.charger('etat', api.getStatus).catch(() => {});
          cache.charger('resume', api.getResumeOuRien).catch(() => {});
        }
      } catch (err) {
        if (!alive) return;
        setError(err);
        // Job oublié au redémarrage du serveur, ou session perdue : réessayer ne
        // changerait rien. Le reste, une coupure surtout, se résorbe tout seul.
        const fini =
          api.isSessionPerdue(err) || (err instanceof api.ApiError && err.code === 'not_found');
        if (!fini) timer = setTimeout(poll, POLL_MS * 4);
      }
    }

    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id]);

  const progression = useMemo(() => lireProgression(lines), [lines]);

  if (api.isSessionPerdue(error) && !signedIn) return <Redirect href="/login" />;
  if (!job && !error) return <Loading label={t('job.ouverture')} />;

  const enTete = (
    <View>
      {job && (
        <View style={[styles.card, { borderTopWidth: 0 }]}>
          <View style={styles.row}>
            <Text style={[styles.heading, { flex: 1 }]}>{job.name}</Text>
            <Text
              style={[
                styles.muted,
                job.status === 'error' && { color: colors.error },
                job.status === 'done' && { color: colors.ok },
              ]}
            >
              {t(`job.${job.status}`)}
            </Text>
          </View>
          {progression && (
            <>
              <Barre fraction={progression.faits / progression.total} />
              <Text style={styles.label}>
                {t('job.lots', { faits: progression.faits, total: progression.total })}
              </Text>
            </>
          )}
          {job.status === 'done' && (
            <Touche style={styles.button} onPress={() => router.navigate('/result')}>
              <Text style={styles.buttonText}>{t('job.voir_resultat')}</Text>
            </Touche>
          )}
        </View>
      )}

      <ErrorBanner error={error} />

      {job?.status === 'error' && job.error && (
        <View style={[styles.banner, bannerStyle('error')]}>
          <Text style={styles.text}>{job.error}</Text>
        </View>
      )}

      <Touche
        style={[styles.listRow, { paddingHorizontal: 20 }]}
        accessibilityState={{ expanded: journalOuvert }}
        onPress={() => setJournalOuvert((ouvert) => !ouvert)}
      >
        <Text style={[styles.label, { flex: 1 }]}>
          {t(journalOuvert ? 'job.masquer_journal' : 'job.voir_journal')}
        </Text>
      </Touche>
    </View>
  );

  return (
    <FlatList
      ref={liste}
      style={styles.screen}
      data={journalOuvert ? lines : []}
      keyExtractor={(_, index) => String(index)}
      ListHeaderComponent={enTete}
      ListEmptyComponent={
        journalOuvert ? (
          <Text style={[styles.muted, { paddingHorizontal: 20 }]}>{t('job.pas_de_sortie')}</Text>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Text style={[styles.mono, { paddingHorizontal: 20 }]}>{item || ' '}</Text>
      )}
      scrollEventThrottle={100}
      // Le suivi cesse dès qu'on remonte lire, et reprend en revenant en bas.
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
        const distance = contentSize.height - layoutMeasurement.height - contentOffset.y;
        suivi.current = distance < SEUIL_SUIVI;
      }}
      onContentSizeChange={() => {
        if (suivi.current) liste.current?.scrollToEnd({ animated: false });
      }}
    />
  );
}
