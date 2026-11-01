/**
 * Demande de confirmation avant une action qui écrit.
 *
 * Une fenêtre à nous plutôt que `Alert` : `Alert` n'existe pas sur le web, donc
 * pas dans l'app de bureau, et n'adopte pas le thème.
 */

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { Touche } from '@/components/Touche';
import { useI18n } from '@/lib/i18n';
import { useMouvementReduit } from '@/lib/mouvement';
import { colors, styles } from '@/lib/theme';

export interface Demande {
  titre: string;
  message?: string;
  confirmer: string;
  onConfirmer: () => void;
}

const Contexte = createContext<{ demander: (demande: Demande) => void } | null>(null);

export function ConfirmationProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const reduit = useMouvementReduit();
  const [demande, setDemande] = useState<Demande | null>(null);
  const fermer = useCallback(() => setDemande(null), []);
  const valeur = useMemo(() => ({ demander: setDemande }), []);

  return (
    <Contexte.Provider value={valeur}>
      {children}
      <Modal
        transparent
        visible={demande !== null}
        animationType={reduit ? 'none' : 'fade'}
        onRequestClose={fermer}
      >
        <Pressable
          accessibilityLabel={t('commun.annuler')}
          onPress={fermer}
          style={{
            flex: 1,
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          {/* Un clic dans la fenêtre ne doit pas la fermer. */}
          <Pressable
            style={{
              alignSelf: 'center',
              width: '100%',
              maxWidth: 420,
              backgroundColor: colors.surface,
              borderRadius: 8,
              padding: 20,
              gap: 12,
            }}
          >
            <Text style={styles.heading}>{demande?.titre}</Text>
            {demande?.message ? <Text style={styles.text}>{demande.message}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <Touche style={[styles.buttonGhost, { flex: 1 }]} onPress={fermer}>
                <Text style={styles.buttonGhostText}>{t('commun.annuler')}</Text>
              </Touche>
              <Touche
                style={[styles.button, { flex: 1 }]}
                onPress={() => {
                  demande?.onConfirmer();
                  fermer();
                }}
              >
                <Text style={styles.buttonText}>{demande?.confirmer}</Text>
              </Touche>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </Contexte.Provider>
  );
}

export function useConfirmation() {
  const contexte = useContext(Contexte);
  if (!contexte) throw new Error('useConfirmation doit être sous <ConfirmationProvider>.');
  return contexte;
}
