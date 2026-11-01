/** Connexion : adresse du serveur et mot de passe, échangés contre un jeton. */

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, Text, TextInput, View } from 'react-native';

import { ErrorBanner } from '@/components/Feedback';
import { Logo } from '@/components/Logo';
import { Touche } from '@/components/Touche';
import * as api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import * as session from '@/lib/session';
import { adresseFixe } from '@/lib/stockage';
import { useI18n } from '@/lib/i18n';
import { colors, styles } from '@/lib/theme';

export default function LoginScreen() {
  const { baseUrl: known, signIn } = useAuth();
  const { t } = useI18n();
  const [baseUrl, setBaseUrl] = useState(known);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // L'écran peut s'ouvrir avant la fin de la relecture de la session.
  useEffect(() => setBaseUrl(known), [known]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const url = baseUrl.trim().replace(/\/+$/, '');
      // Enregistrée avant l'appel : sur ordinateur, le pont n'accepte que
      // l'adresse enregistrée.
      await session.saveBaseUrl(url);
      const token = await api.login(password, `${Platform.OS} ${Platform.Version}`);
      await signIn(url, token);
      setPassword('');
      // Navigation impérative depuis un gestionnaire d'événement : le
      // navigateur est monté depuis longtemps, c'est sans risque.
      router.replace('/dashboard');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = baseUrl.trim().length > 0 && password.length > 0 && !busy;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.card, { borderTopWidth: 0, width: '100%', maxWidth: 440, alignSelf: 'center' }]}>
        <View style={{ alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <Logo />
          <Text style={styles.title}>Casier</Text>
        </View>
        <Text style={styles.muted}>{t('connexion.aide')}</Text>

        {adresseFixe ? null : (
          <>
            <Text style={styles.label}>{t('connexion.serveur')}</Text>
            <TextInput
              style={styles.input}
              aria-label={t('connexion.serveur')}
              value={baseUrl}
              onChangeText={setBaseUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://192.0.2.10:8000"
              placeholderTextColor={colors.faint}
            />
          </>
        )}

        <Text style={styles.label}>{t('connexion.mot_de_passe')}</Text>
        <TextInput
          style={styles.input}
          aria-label={t('connexion.mot_de_passe')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          onSubmitEditing={() => canSubmit && submit()}
          returnKeyType="go"
        />

        <ErrorBanner error={error} />

        <Touche
          style={[styles.button, !canSubmit && styles.disabled]}
          disabled={!canSubmit}
          onPress={submit}
        >
          <Text style={styles.buttonText}>{busy ? t('connexion.en_cours') : t('connexion.valider')}</Text>
        </Touche>
      </View>
    </ScrollView>
  );
}
