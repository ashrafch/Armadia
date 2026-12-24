import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { fetchWithTimeout } from '@/data/http';
import { readAccessCode, writeAccessCode } from '@/data/secret';
import { useStore } from '@/data/store';
import { Icon } from '@/ui/icon';
import { Button, goBack, Input, Notice, Screen, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

/** Plain http is only acceptable for a server on the developer's own network. */
const isAcceptable = (url: string) => /^https:\/\/[^\s/]+/.test(url) || (__DEV__ && /^http:\/\/[^\s/]+/.test(url));

export default function AiScreen() {
  const { settings, setSetting } = useStore();
  const [url, setUrl] = useState(settings.serverUrl);
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(settings.aiConsent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void readAccessCode().then((saved) => setCode(saved ?? '')); }, []);

  const connect = async () => {
    const address = url.trim().replace(/\/+$/, '');
    if (!isAcceptable(address)) return setError('L’indirizzo deve iniziare con https://');
    setBusy(true);
    setError(null);
    try {
      const response = await fetchWithTimeout(`${address}/v1/session`, { headers: { Authorization: `Bearer ${code.trim()}` } }, 10_000);
      if (response.status === 401) return setError('Il codice di accesso non è valido.');
      if (!response.ok) return setError('Questo indirizzo risponde, ma non è un server Armadia.');
      await writeAccessCode(code.trim());
      await setSetting('serverUrl', address);
      await setSetting('aiConsent', true);
      goBack();
    } catch {
      setError('Il server non risponde. Controlla indirizzo e connessione.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    await writeAccessCode('');
    await setSetting('serverUrl', '');
    await setSetting('aiConsent', false);
    goBack();
  };

  return (
    <Screen title="Funzioni AI" back footer={<Button label="Collega" busy={busy} disabled={!consent || !url || !code} onPress={() => connect()} />}>
      <Type color={colors.textSoft} style={{ marginBottom: space.l }}>
        Ritaglio, organizzazione e outfit funzionano già sul telefono. Collegando un server Armadia aggiungi riconoscimento dei capi, foto da studio, scomparti trovati dalla foto, prova realistica e stylist.
      </Type>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Input label="Indirizzo del server" value={url} onChangeText={setUrl} placeholder="https://" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Input label="Codice di accesso" value={code} onChangeText={setCode} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: space.m, paddingVertical: space.s }}>
        <View style={{ width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: colors.plum, backgroundColor: consent ? colors.plum : colors.paper, alignItems: 'center', justifyContent: 'center' }}>
          {consent ? <Icon name="check" size={18} color={colors.paper} /> : null}
        </View>
        <Type style={{ flex: 1 }}>Ho almeno 18 anni, le foto di persone ritraggono solo me e accetto che vengano inviate al server e ai fornitori AI che usa per elaborarle.</Type>
      </Pressable>
      {settings.serverUrl ? <Button kind="danger" label="Scollega" onPress={() => disconnect()} style={{ marginTop: space.l }} /> : null}
    </Screen>
  );
}
