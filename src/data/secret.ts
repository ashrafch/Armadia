import * as SecureStore from 'expo-secure-store';

const KEY = 'armadia.server.code';

/** Access code of the AI server, kept in the Keychain or Keystore. */
export const readAccessCode = (): Promise<string | null> => SecureStore.getItemAsync(KEY);

export const writeAccessCode = (code: string): Promise<void> =>
  code ? SecureStore.setItemAsync(KEY, code) : SecureStore.deleteItemAsync(KEY);
