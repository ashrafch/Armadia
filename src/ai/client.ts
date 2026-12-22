import { hexToLab, isHexColor } from '@/domain/color';
import type { SlotDraft } from '@/domain/storage';
import type { Garment, GarmentType, Pattern, Season } from '@/domain/types';
import { readAccessCode } from '@/data/secret';
import { useStore } from '@/data/store';
import { temporaryImage } from '@/imaging/files';
import { encodeForUpload } from '@/imaging/process';
import { fetchWithTimeout } from '@/data/http';

/** Mirrors `server/src/contract.ts`. Change both together. */
interface ImagePayload {
  mediaType: 'image/png' | 'image/jpeg';
  data: string;
}

export interface GarmentAnalysis {
  name: string;
  type: GarmentType;
  color: string;
  secondaryColor: string | null;
  pattern: Pattern;
  fabric: string;
  brand: string;
  warmth: number;
  formality: number;
  seasons: Season[];
  waterproof: boolean;
}

export interface FurnitureAnalysis {
  name: string;
  widthCm: number;
  heightCm: number;
  slots: SlotDraft[];
}

export interface StylistAnswer {
  message: string;
  outfits: { title: string; garmentIds: string[]; why: string }[];
}

export class AiError extends Error {}

/** AI features need a server and the user's consent; everything else works without them. */
export function useAiReady(): boolean {
  return useStore((state) => state.settings.serverUrl !== '' && state.settings.aiConsent);
}

const MESSAGES: Record<number, string> = {
  401: 'Il codice di accesso non è valido. Controllalo in Profilo.',
  413: 'La foto è troppo grande per il server AI.',
  422: 'L’AI non può elaborare questa immagine. Prova con un’altra foto.',
  429: 'Troppe richieste ravvicinate. Riprova tra un minuto.',
  501: 'Il server AI non ha ancora un generatore di immagini configurato.',
};

async function post<T>(path: string, body: unknown): Promise<T> {
  const { serverUrl, aiConsent } = useStore.getState().settings;
  if (!serverUrl || !aiConsent) throw new AiError('Collega il server AI in Profilo.');
  let response: Response;
  try {
    response = await fetchWithTimeout(`${serverUrl.replace(/\/+$/, '')}/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${(await readAccessCode()) ?? ''}` },
      body: JSON.stringify(body),
    }, 180_000);
  } catch {
    throw new AiError('Il server AI non risponde. Controlla la connessione e riprova.');
  }
  if (!response.ok) throw new AiError(MESSAGES[response.status] ?? 'Il server AI ha avuto un problema. Riprova.');
  return (await response.json()) as T;
}

const saveResult = ({ image }: { image: ImagePayload }) =>
  temporaryImage(image.data, image.mediaType === 'image/png' ? 'png' : 'jpg');

export async function analyzeGarment(ref: string): Promise<GarmentAnalysis> {
  const analysis = await post<GarmentAnalysis>('garments/analyze', { image: await encodeForUpload(ref, true, 768) });
  return {
    ...analysis,
    color: isHexColor(analysis.color) ? analysis.color : '#8C8F94',
    secondaryColor: analysis.secondaryColor && isHexColor(analysis.secondaryColor) ? analysis.secondaryColor : null,
  };
}

/** Returns a studio picture of the garment on a flat background, as a temporary uri. */
export async function studioGarment(garment: Pick<Garment, 'type' | 'name' | 'color'>, ref: string): Promise<string> {
  return saveResult(await post('garments/studio', {
    image: await encodeForUpload(ref, false),
    type: garment.type,
    // A pale garment on white would be impossible to cut out afterwards.
    background: hexToLab(garment.color).l > 70 ? '#6E6E6E' : '#FFFFFF',
  }));
}

export async function studioBody(ref: string): Promise<string> {
  return saveResult(await post('body/studio', { image: await encodeForUpload(ref, false) }));
}

export async function tryOn(bodyRef: string, garments: Garment[]): Promise<string> {
  const pictures = garments.filter((garment) => garment.image);
  return saveResult(await post('try-on', {
    body: await encodeForUpload(bodyRef, true),
    garments: await Promise.all(pictures.map(async (garment) => ({
      type: garment.type, name: garment.name, image: await encodeForUpload(garment.image!, true, 768),
    }))),
  }));
}

export async function analyzeFurniture(ref: string): Promise<FurnitureAnalysis> {
  return post('furniture/analyze', { image: await encodeForUpload(ref, false, 1568) });
}

export async function askStylist(question: string, garments: Garment[], context: string): Promise<StylistAnswer> {
  const known = new Set(garments.map((garment) => garment.id));
  const answer = await post<StylistAnswer>('stylist', {
    question,
    context,
    garments: garments.map(({ id, name, type, color, pattern, warmth, formality, seasons }) => ({
      id, name, type, color, pattern, warmth, formality, seasons,
    })),
  });
  return {
    ...answer,
    outfits: answer.outfits
      .map((outfit) => ({ ...outfit, garmentIds: outfit.garmentIds.filter((id) => known.has(id)) }))
      .filter((outfit) => outfit.garmentIds.length > 1),
  };
}
