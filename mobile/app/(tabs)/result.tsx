/** Casiers : la grille de pochettes, une par playlist calculée. */

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Text, View } from 'react-native';

import { Empty, ErrorBanner, Loading } from '@/components/Feedback';
import { Grille } from '@/components/Grille';
import * as api from '@/lib/api';
import { useDonnee } from '@/lib/cache';
import { useI18n } from '@/lib/i18n';
import { styles } from '@/lib/theme';

export default function CasiersScreen() {
  const { t } = useI18n();
  const { donnee: resume, erreur, chargement, rafraichir } = useDonnee(
    'resume',
    api.getResumeOuRien
  );
  useFocusEffect(rafraichir);

  const casiers = useMemo(
    () =>
      (resume?.playlists ?? []).map((playlist) => ({
        key: playlist.key,
        name: playlist.name,
        legende: playlist.count,
      })),
    [resume]
  );
  const ouvrir = useCallback(
    (key: string) => router.push({ pathname: '/casier/[key]', params: { key } }),
    []
  );

  if (resume === undefined && !erreur && chargement) return <Loading />;

  return (
    <Grille
      casiers={casiers}
      surOuvrir={ouvrir}
      surRafraichir={rafraichir}
      chargement={chargement}
      vide={resume ? <Empty>{t('tri.aucun_casier')}</Empty> : undefined}
      entete={
        <View>
          <ErrorBanner error={erreur} onRetry={rafraichir} />
          {resume === null ? (
            <Empty>{t('tri.vide')}</Empty>
          ) : resume?.playlists.length ? (
            <View style={[styles.card, { borderTopWidth: 0 }]}>
              <Text style={[styles.mono, { color: styles.muted.color }]}>
                {t('tri.comptes', {
                  casiers: resume.playlists.length,
                  titres: resume.track_count,
                })}
              </Text>
            </View>
          ) : null}
        </View>
      }
    />
  );
}
