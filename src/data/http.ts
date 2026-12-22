/** `AbortSignal.timeout` is missing from some React Native runtimes. */
export async function fetchWithTimeout(url: string, init: RequestInit, milliseconds: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
