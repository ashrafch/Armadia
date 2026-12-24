// The web build is a development preview: the code only lasts for the session.
const KEY = 'armadia.server.code';

export const readAccessCode = async (): Promise<string | null> => sessionStorage.getItem(KEY);

export const writeAccessCode = async (code: string): Promise<void> =>
  code ? sessionStorage.setItem(KEY, code) : sessionStorage.removeItem(KEY);
