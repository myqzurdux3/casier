/**
 * Réglages : tolérance, préfixe, visibilité, et édition de la taxonomie.
 *
 * L'API accepte des mises à jour partielles : chaque enregistrement n'envoie
 * que ce qui a changé, ce qui évite qu'un écran mobile écrase une catégorie
 * ajoutée entre-temps depuis le panel.
 */

import { useFocusEffect } from 'expo-router';
import { useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useConfirmation } from '@/components/Confirmation';
import { ErrorBanner, Loading } from '@/components/Feedback';
import { SquareSwitch } from '@/components/SquareSwitch';
import { Swatch } from '@/components/Swatch';
import { Touche } from '@/components/Touche';
import { useI18n, type LangPref } from '@/lib/i18n';
import * as api from '@/lib/api';
import { cache, useDonnee } from '@/lib/cache';
import { colors, styles } from '@/lib/theme';

const GROUPS = ['moods', 'genres', 'specials'] as const;
const TOLERANCES = ['large', 'stricte'] as const;
const LANGUES: LangPref[] = ['auto', 'fr', 'en'];

/** Choix exclusif : un seul cadre coupé en parts, pour le dire par la forme. */
function Segments<T extends string>({
  valeurs,
  valeur,
  libelle,
  surChoix,
  desactive,
}: {
  valeurs: readonly T[];
  valeur: T;
  libelle: (valeur: T) => string;
  surChoix: (valeur: T) => void;
  desactive?: boolean;
}) {
  return (
    <View
      role="radiogroup"
      style={{
        flexDirection: 'row',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        overflow: 'hidden',
      }}
    >
      {valeurs.map((option) => {
        const actif = valeur === option;
        return (
          <Touche
            key={option}
            role="radio"
            aria-checked={actif}
            aria-disabled={Boolean(desactive)}
            disabled={desactive}
            onPress={() => surChoix(option)}
            style={[
              {
                flex: 1,
                paddingVertical: 13,
                alignItems: 'center',
                backgroundColor: actif ? colors.surface : 'transparent',
              },
              desactive && styles.disabled,
            ]}
          >
            <Text
              style={{
                color: actif ? colors.text : colors.muted,
                fontSize: 15,
                fontWeight: actif ? '700' : '600',
              }}
            >
              {libelle(option)}
            </Text>
          </Touche>
        );
      })}
    </View>
  );
}

export default function SettingsScreen() {
  const { t, pref, setPref } = useI18n();
  const { demander } = useConfirmation();
  const { donnee: settings, erreur, chargement, rafraichir: refresh } = useDonnee('reglages', api.getSettings);
  const [erreurEcriture, setErreurEcriture] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const error = erreurEcriture ?? erreur;

  useFocusEffect(refresh);

  async function patch(changes: Partial<api.Settings>) {
    setBusy(true);
    try {
      cache.poser('reglages', await api.putSettings(changes));
      setErreurEcriture(null);
    } catch (err) {
      setErreurEcriture(err);
    } finally {
      setBusy(false);
    }
  }

  function removeCategory(group: string, key: string, name: string) {
    if (!settings) return;
    demander({
      titre: t('reglages.supprimer_categorie'),
      message: t('reglages.ne_sera_plus_proposee', { name }),
      confirmer: t('reglages.supprimer'),
      onConfirmer: () => {
        const categories = {
          ...settings.categories,
          [group]: Object.fromEntries(
            Object.entries(settings.categories[group]).filter(([k]) => k !== key)
          ),
        };
        void patch({ categories });
      },
    });
  }

  if (!settings) {
    return error ? (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <ErrorBanner error={error} onRetry={refresh} />
      </ScrollView>
    ) : (
      <Loading />
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={chargement} onRefresh={refresh} tintColor={colors.text} />
      }
    >
      <ErrorBanner error={error} onRetry={refresh} />

      <View style={[styles.card, { borderTopWidth: 0 }]}>
        <Text style={styles.heading}>{t('reglages.langue')}</Text>
        <Text style={styles.muted}>{t('reglages.langue_aide')}</Text>
        {/* Purement local : le serveur apprend la langue par l'en-tête
            Accept-Language de la requête suivante. */}
        <Segments
          valeurs={LANGUES}
          valeur={pref}
          libelle={(valeur) => t(`reglages.langue.${valeur}`)}
          surChoix={setPref}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>{t('reglages.tolerance')}</Text>
        <Text style={styles.muted}>{t('reglages.tolerance_aide')}</Text>
        <Segments
          valeurs={TOLERANCES}
          valeur={settings.tolerance}
          libelle={(valeur) => t(`reglages.${valeur}`)}
          surChoix={(tolerance) => patch({ tolerance })}
          desactive={busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>{t('reglages.playlists')}</Text>

        <Text style={styles.label}>{t('reglages.prefixe')}</Text>
        <TextInput
          style={styles.input}
          aria-label={t('reglages.prefixe')}
          defaultValue={settings.playlist_prefix}
          placeholder={t('reglages.prefixe_exemple')}
          placeholderTextColor={colors.faint}
          onEndEditing={(event) => patch({ playlist_prefix: event.nativeEvent.text })}
        />

        <View style={styles.listRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.text}>{t('reglages.publiques')}</Text>
            <Text style={styles.muted}>{t('reglages.publiques_aide')}</Text>
          </View>
          <SquareSwitch
            label={t('reglages.publiques')}
            value={settings.playlist_public}
            disabled={busy}
            onValueChange={(value) => patch({ playlist_public: value })}
          />
        </View>
      </View>

      {GROUPS.map((group) => {
        const entries = Object.entries(settings.categories[group] ?? {});
        const open = openGroup === group;
        return (
          <View key={group} style={styles.card}>
            <Touche
              style={styles.row}
              aria-expanded={open}
              onPress={() => setOpenGroup(open ? null : group)}
            >
              <Text style={[styles.heading, { flex: 1 }]}>{t(`reglages.${group}`)}</Text>
              <Text style={[styles.label, { color: colors.muted }]}>
                {entries.length} {open ? '▾' : '▸'}
              </Text>
            </Touche>

            {/* Une seule fois dans l'en-tête : répété sous chaque catégorie,
                c'était du bruit. */}
            {open && (
              <Text style={styles.label}>{t(Platform.OS === 'web' ? 'reglages.groupe_aide_ordinateur' : 'reglages.groupe_aide')}</Text>
            )}

            {open &&
              entries.map(([key, entry]) => (
                <Touche
                  key={key}
                  style={styles.listRow}
                  aria-label={entry.name}
                  accessibilityActions={[{ name: 'supprimer', label: t('reglages.supprimer') }]}
                  onAccessibilityAction={() => removeCategory(group, key, entry.name)}
                  surRetrait={() => removeCategory(group, key, entry.name)}
                >
                  {/* Aligné sur la première ligne de texte et non centré : la
                      description peut courir sur deux lignes. */}
                  <View style={{ paddingTop: 4, alignSelf: 'flex-start' }}>
                    <Swatch keyName={key} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.text}>{entry.name}</Text>
                    <Text style={styles.muted}>{entry.description}</Text>
                  </View>
                </Touche>
              ))}
          </View>
        );
      })}
    </ScrollView>
  );
}
