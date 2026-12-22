import { requireOptionalNativeModule } from 'expo';

interface CutoutModule {
  extractSubject(uri: string): Promise<string>;
}

const native = requireOptionalNativeModule<CutoutModule>('Cutout');

/**
 * Extracts the foreground subject into a transparent PNG and returns its uri,
 * or null where the device has no segmentation model (web, simulators, iOS 16).
 */
export async function extractSubject(uri: string): Promise<string | null> {
  if (!native) return null;
  try {
    return await native.extractSubject(uri);
  } catch (error) {
    console.warn('Native cutout unavailable', error);
    return null;
  }
}
