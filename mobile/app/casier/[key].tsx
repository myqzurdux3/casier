/** Détail d'un casier : ses titres, retrait d'un titre mal classé. */

import { Stack, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Platform, FlatList, RefreshControl, Text, View } from 'react-native';

import { useConfirmation } from '@/components/Confirmation';
import { Empty, ErrorBanner, Loading } from '@/components/Feedback';
import { Swatch } from '@/components/Swatch';
import { Touche } from '@/components/Touche';
import * as api from '@/lib/api';
import { cache, useDonnee } from '@/lib/cache';
import { useI18n } from '@/lib/i18n';
import { colors, styles } from '@/lib/theme';

/** Au-delà, la rangée mangerait la largeur du titre. */
const MAX_POCHETTES = 4;

interface Ligne {
  id: string;
  rang: number;
  titre: string;
  artistes: string;
  autres: string[];
}

const LigneTitre = memo(function LigneTitre({
  ligne,
  actionRetirer,
  surRetirer,
}: {
  ligne: Ligne;
  actionRetirer: string;
  surRetirer: (ligne: Ligne) => void;
}) {
  const montres = ligne.autres.slice(0, MAX_POCHETTES);
  const reste = ligne.autres.length - montres.length;

  return (
    <Touche
      style={[styles.listRow, { paddingHorizontal: 20 }]}
      aria-label={ligne.artistes ? `${ligne.titre}, ${ligne.artistes}` : ligne.titre}
      accessibilityActions={[{ name: 'retirer', label: actionRetirer }]}
      onAccessibilityAction={() => surRetirer(ligne)}
      surRetrait={() => surRetirer(ligne)}
    >
      <Text style={[styles.mono, { color: colors.faint, minWidth: 24 }]} numberOfLines={1}>
        {String(ligne.rang).padStart(2, '0')}
      </Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.text} numberOfLines={1}>
          {ligne.titre}
        </Text>
        {ligne.artistes ? (
          <Text style={styles.muted} numberOfLines={1}>
            {ligne.artistes}
          </Text>
        ) : null}
      </View>
      {montres.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          {montres.map((key) => (
            <Swatch key={key} keyName={key} size={10} />
          ))}
          {reste > 0 && <Text style={[styles.label, { letterSpacing: 0 }]}>+{reste}</Text>}
        </View>
      )}
    </Touche>
  );
});

export default function CasierScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { t } = useI18n();
  const { demander } = useConfirmation();
  const { donnee: document, erreur, rafraichir } = useDonnee('resultat', api.getResult);
  const [erreurRetrait, setErreurRetrait] = useState<unknown>(null);

  const casier = document?.playlists.find((playlist) => playlist.key === key);

  const lignes = useMemo<Ligne[]>(() => {
    if (!document || !casier) return [];
    const casiersDuTitre: Record<string, string[]> = {};
    for (const playlist of document.playlists) {
      for (const id of playlist.track_ids) (casiersDuTitre[id] ??= []).push(playlist.key);
    }
    return casier.track_ids.map((id, index) => {
      const titre = document.tracks?.[id];
      return {
        id,
        rang: index + 1,
        titre: titre?.title ?? id,
        artistes: titre?.artists.join(', ') ?? '',
        autres: (casiersDuTitre[id] ?? []).filter((autre) => autre !== key),
      };
    });
  }, [document, casier, key]);

  const surRetirer = useCallback(
    (ligne: Ligne) => {
      demander({
        titre: t('tri.retirer_titre'),
        message: ligne.artistes ? `${ligne.titre} — ${ligne.artistes}` : ligne.titre,
        confirmer: t('tri.retirer'),
        onConfirmer: () => {
          api
            .removeFromResult(key, ligne.id)
            .then((suivant) => {
              cache.poser('resultat', suivant);
              cache.charger('resume', api.getResumeOuRien).catch(() => {});
              setErreurRetrait(null);
            })
            .catch(setErreurRetrait);
        },
      });
    },
    [demander, key, t]
  );

  if (!document && !erreur) return <Loading />;

  return (
    <>
      <Stack.Screen options={{ title: casier?.name ?? '' }} />
      <FlatList
        style={styles.screen}
        data={lignes}
        keyExtractor={(ligne) => ligne.id}
        ListHeaderComponent={
          <>
            <ErrorBanner error={erreurRetrait ?? erreur} onRetry={rafraichir} />
            {casier ? (
              <View style={styles.card}>
                <Text style={styles.muted}>{t(Platform.OS === 'web' ? 'tri.aide_ordinateur' : 'tri.aide')}</Text>
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={document ? <Empty>{t('tri.casier_vide')}</Empty> : undefined}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={rafraichir} tintColor={colors.text} />
        }
        renderItem={({ item }) => (
          <LigneTitre
            ligne={item}
            actionRetirer={t('tri.action_retirer')}
            surRetirer={surRetirer}
          />
        )}
      />
    </>
  );
}
