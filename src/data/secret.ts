import * as SecureStore from 'expo-secure-store';

const KEY = 'armadia.server.code';

/** Access code of the AI server, kept in the Keychain or Keystore. An unreadable one counts as missing. */
export async function readAccessCode(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch (error) {
    console.warn('Access code not readable', error);
    return null;
  }
}

export const writeAccessCode = (code: string): Promise<void> =>
  code ? SecureStore.setItemAsync(KEY, code) : SecureStore.deleteItemAsync(KEY);
