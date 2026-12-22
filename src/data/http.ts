/** `AbortSignal.timeout` is missing from some React Native runtimes. */
export async function fetchWithTimeout(url: string, init: RequestInit, milliseconds: number): Promise<Response> {
  const controller = new AbortController();
  // The timer outlives the headers, so a body that stops halfway also ends. After the body, aborting does nothing.
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}
