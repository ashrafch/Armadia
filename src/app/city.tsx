import { useState } from 'react';
import { View } from 'react-native';

import { useStore } from '@/data/store';
import { searchCities } from '@/data/weather';
import { Button, goBack, Input, List, Notice, Row, Screen, Type } from '@/ui/kit';

export default function CityScreen() {
  const setSetting = useStore((state) => state.setSetting);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Awaited<ReturnType<typeof searchCities>> | null>(null);
  const [failed, setFailed] = useState(false);

  const search = async () => {
    if (name.trim().length < 2) return;
    setBusy(true);
    setFailed(false);
    try {
      setResults(await searchCities(name.trim()));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="La tua città" back>
      <Input label="Nome della città" value={name} onChangeText={setName} onSubmitEditing={() => void search()} returnKeyType="search" autoFocus />
      <Button label="Cerca" icon="search" busy={busy} disabled={name.trim().length < 2} onPress={() => search()} />
      {failed ? <Notice tone="error">Ricerca non riuscita. Controlla la connessione e riprova.</Notice> : null}
      {results?.length === 0 ? <Type style={{ marginTop: 16 }}>Nessuna città con questo nome.</Type> : null}
      {results && results.length > 0 ? <View style={{ marginTop: 16 }}><List>{results.map(({ region, ...city }) => (
        <Row key={`${city.latitude},${city.longitude}`} title={city.name} detail={region} onPress={() => setSetting('city', city).then(goBack)} />
      ))}</List></View> : null}
    </Screen>
  );
}
