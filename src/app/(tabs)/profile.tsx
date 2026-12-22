import { router } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';

import { setDailyReminder } from '@/data/reminder';
import { useStore } from '@/data/store';
import { Icon } from '@/ui/icon';
import { Notice, Options, Row, Screen, Section } from '@/ui/kit';
import { colors } from '@/ui/theme';

const HOURS = [6, 7, 8, 21];

export default function ProfileScreen() {
  const { settings, setSetting } = useStore();
  const [error, setError] = useState<string | null>(null);
  const connected = settings.serverUrl !== '' && settings.aiConsent;

  const changeReminder = async (hour: number) => {
    const next = hour < 0 ? null : hour;
    const allowed = await setDailyReminder(next);
    setError(allowed ? null : 'Le notifiche sono bloccate. Consentile dalle impostazioni del telefono e riprova.');
    if (allowed) await setSetting('reminderHour', next);
  };

  return (
    <Screen title="Profilo">
      <Row leading={<Icon name="person" color={colors.brassDark} />} title="Il tuo modello" detail={settings.body ? 'Pronto per provare gli outfit' : 'Aggiungi una tua foto intera'} onPress={() => router.push('/body')} />
      <Row leading={<Icon name="pin" color={colors.brassDark} />} title="Città" detail={settings.city?.name ?? 'Serve per il meteo'} onPress={() => router.push('/city')} />
      <Row leading={<Icon name="chart" color={colors.brassDark} />} title="Come usi l’armadio" detail="Capi più messi, dimenticati, costo per uso" onPress={() => router.push('/insights')} />
      <Row leading={<Icon name="sparkle" color={colors.brassDark} />} title="Funzioni AI" detail={connected ? 'Collegate' : 'Riconoscimento, foto da studio, prova realistica, stylist'} onPress={() => router.push('/ai')} />
      {Platform.OS !== 'web' ? (
        <Section title="Promemoria">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Options label="Ricordami l’outfit del giorno" value={settings.reminderHour ?? -1} onChange={(hour) => void changeReminder(hour)}
            options={[{ value: -1, label: 'Mai' }, ...HOURS.map((hour) => ({ value: hour, label: `Alle ${hour}` }))]} />
        </Section>
      ) : null}
      <Section title="I tuoi dati">
        <Notice>Capi, foto e abitudini restano su questo telefono. Le foto escono solo verso il server AI che colleghi tu, quando usi una funzione AI.</Notice>
      </Section>
    </Screen>
  );
}
