import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { BackupError, exportBackup, readBackup } from '@/data/backup';
import { setDailyReminder } from '@/data/reminder';
import { useStore } from '@/data/store';
import { formatDay, toDay } from '@/domain/dates';
import { Card, Pair } from '@/ui/card';
import { attempt, confirm } from '@/ui/dialogs';
import { DressedModel } from '@/ui/dressed-model';
import { Button, Notice, Options, Screen, Section, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

const HOURS = [6, 7, 8, 21];

export default function ProfileScreen() {
  const { settings, setSetting } = useStore();
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const connected = settings.serverUrl !== '' && settings.aiConsent;

  const changeReminder = async (hour: number) => {
    const next = hour < 0 ? null : hour;
    const allowed = await setDailyReminder(next);
    setNotice(allowed ? null : { tone: 'error', text: 'Le notifiche sono bloccate. Consentile dalle impostazioni del telefono e riprova.' });
    if (allowed) await setSetting('reminderHour', next);
  };

  const report = (error: unknown) => {
    if (!(error instanceof BackupError)) console.error('Backup failed', error);
    setNotice({ tone: 'error', text: error instanceof BackupError ? error.message : 'La copia non è riuscita. Controlla lo spazio libero e riprova.' });
  };

  const save = async () => {
    setNotice(null);
    await exportBackup().catch(report);
  };

  const restore = async () => {
    setNotice(null);
    try {
      const backup = await readBackup();
      if (!backup) return;
      const { garments, outfits, furniture, createdAt } = backup.summary;
      const content = `Copia di ${formatDay(toDay(new Date(createdAt))).toLowerCase()}: ${garments} ${garments === 1 ? 'capo' : 'capi'}, ${outfits} outfit, ${furniture} ${furniture === 1 ? 'mobile' : 'mobili'}. Sostituisce tutto quello che c’è ora sul telefono.`;
      if (!(await confirm('Ripristina la copia', content, 'Sostituisci tutto'))) return;
      await backup.restore();
      setNotice({ tone: 'success', text: 'Copia ripristinata: il tuo armadio è di nuovo qui.' });
    } catch (error) {
      report(error);
    }
  };

  return (
    <Screen title="Profilo" back>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      <View style={{ gap: space.m }}>
        <Card tone="plum" title="Il tuo modello" detail={settings.body ? 'Pronto per provare gli outfit' : 'Aggiungi una tua foto intera e provi gli outfit su di te'} onPress={() => router.push('/body')}
          aside={<DressedModel body={settings.body} garments={[]} height={120} />} />
        <Pair>
          <Card tone="brass" icon="pin" title={settings.city?.name ?? 'Città'} detail={settings.city ? 'Per gli outfit col meteo giusto' : 'Serve per il meteo'} onPress={() => router.push('/city')} style={{ minHeight: 148 }} />
          <Card tone="petrol" icon="chart" title="Statistiche" detail="Cosa usi, cosa dimentichi, cosa manca" onPress={() => router.push('/insights')} style={{ minHeight: 148 }} />
        </Pair>
        <Card tone="dark" title="Funzioni AI" detail={connected ? 'Collegate' : 'Riconosce i capi, li mette in posa da studio e ti veste davvero'} onPress={() => router.push('/ai')} />
      </View>
      {Platform.OS !== 'web' ? (
        <Section title="Promemoria">
          <Options label="Ricordami l’outfit del giorno" value={settings.reminderHour ?? -1} onChange={(hour) => attempt(changeReminder(hour))}
            options={[{ value: -1, label: 'Mai' }, ...HOURS.map((hour) => ({ value: hour, label: `Alle ${hour}` }))]} />
        </Section>
      ) : null}
      <Section title="I tuoi dati">
        <Card>
          <Type color={colors.textSoft}>
            Capi, foto e abitudini restano su questo telefono. Le foto escono solo verso il server AI che colleghi tu, quando usi una funzione AI. Se cambi o perdi il telefono ti serve una copia.
          </Type>
          <View style={{ gap: space.s, marginTop: space.l }}>
            <Button label="Crea una copia" onPress={save} />
            <Button kind="secondary" label="Ripristina una copia" onPress={restore} />
          </View>
        </Card>
      </Section>
    </Screen>
  );
}
