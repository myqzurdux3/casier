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
import { cleDepuisNom } from '@/lib/cle';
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
  const [edition, setEdition] = useState<Edition | null>(null);
  const etat = useDonnee('etat', api.getStatus);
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

  function enregistrerCategorie(group: string, cle: string, name: string, description: string) {
    if (!settings) return;
    setEdition(null);
    void patch({
      categories: {
        ...settings.categories,
        [group]: { ...settings.categories[group], [cle]: { name, description } },
      },
    });
  }

  function delier() {
    demander({
      titre: t('reglages.delier_titre'),
      message: t('reglages.delier_message'),
      confirmer: t('reglages.delier'),
      onConfirmer: () => {
        void api
          .delierSpotify()
          .then(etat.rafraichir)
          .catch(setErreurEcriture);
      },
    });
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
                  onPress={() => setEdition({ group, cle: key })}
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

            {open && edition?.group === group ? (
              <FormulaireCategorie
                key={edition.cle ?? 'nouvelle'}
                initiale={edition.cle ? settings.categories[group][edition.cle] : undefined}
                surAnnuler={() => setEdition(null)}
                surEnregistrer={(name, description) =>
                  enregistrerCategorie(
                    group,
                    edition.cle ?? cleDepuisNom(name, Object.keys(settings.categories[group])),
                    name,
                    description
                  )
                }
              />
            ) : open ? (
              <Touche style={styles.buttonGhost} onPress={() => setEdition({ group, cle: null })}>
                <Text style={styles.buttonGhostText}>{t('reglages.ajouter')}</Text>
              </Touche>
            ) : null}
          </View>
        );
      })}

      {etat.donnee?.spotify_ready ? (
        <View style={styles.card}>
          <Text style={styles.heading}>{t('reglages.compte')}</Text>
          <Touche style={styles.buttonGhost} onPress={delier}>
            <Text style={styles.buttonGhostText}>{t('reglages.delier')}</Text>
          </Touche>
        </View>
      ) : null}
    </ScrollView>
  );
}

/** `cle` nulle : une catégorie à créer. */
interface Edition {
  group: string;
  cle: string | null;
}

function FormulaireCategorie({
  initiale,
  surAnnuler,
  surEnregistrer,
}: {
  initiale?: { name: string; description: string };
  surAnnuler: () => void;
  surEnregistrer: (name: string, description: string) => void;
}) {
  const { t } = useI18n();
  const [nom, setNom] = useState(initiale?.name ?? '');
  const [description, setDescription] = useState(initiale?.description ?? '');
  const complet = nom.trim().length > 0 && description.trim().length > 0;

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{t('reglages.nom')}</Text>
      <TextInput
        style={styles.input}
        aria-label={t('reglages.nom')}
        value={nom}
        onChangeText={setNom}
        maxLength={80}
      />
      <Text style={styles.label}>{t('reglages.description')}</Text>
      <TextInput
        style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
        aria-label={t('reglages.description')}
        value={description}
        onChangeText={setDescription}
        placeholder={t('reglages.description_aide')}
        placeholderTextColor={colors.faint}
        multiline
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Touche style={[styles.buttonGhost, { flex: 1 }]} onPress={surAnnuler}>
          <Text style={styles.buttonGhostText}>{t('reglages.annuler')}</Text>
        </Touche>
        <Touche
          style={[styles.button, { flex: 1 }]}
          disabled={!complet}
          onPress={() => surEnregistrer(nom.trim(), description.trim())}
        >
          <Text style={styles.buttonText}>{t('reglages.enregistrer')}</Text>
        </Touche>
      </View>
    </View>
  );
}
