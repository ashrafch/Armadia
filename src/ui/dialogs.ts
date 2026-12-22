import * as ImagePicker from 'expo-image-picker';
import { Alert, Linking, Platform } from 'react-native';

/** Asks before something that cannot be undone. */
export function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/** Returns the chosen photos, or an empty list when the user cancels. */
export async function pickPhotos(source: 'camera' | 'library', multiple = false): Promise<string[]> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      const open = await confirm('Fotocamera non disponibile', 'Consenti ad Armadia di usare la fotocamera dalle impostazioni del telefono.', 'Apri impostazioni');
      if (open && Platform.OS !== 'web') await Linking.openSettings();
      return [];
    }
  }
  const result = source === 'camera'
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: multiple, selectionLimit: multiple ? 20 : 1 });
  return result.canceled ? [] : result.assets.map((asset) => asset.uri);
}

/** Runs a change that no button is waiting for and says so when it fails. */
export function attempt(change: Promise<unknown>): void {
  change.catch((error: unknown) => {
    console.error('Action failed', error);
    showMessage('Operazione non riuscita', 'Le modifiche non sono state salvate. Riprova.');
  });
}

export function showMessage(title: string, message: string): void {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}
