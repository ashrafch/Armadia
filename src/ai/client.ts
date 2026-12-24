import { GARMENT_INFO } from '@/domain/catalog';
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

export interface DetectedGarment {
  type: GarmentType;
  name: string;
  box: { x: number; y: number; w: number; h: number };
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

/** By error code of the server, or by status when a proxy answers in its place. */
const MESSAGES: Record<string, string> = {
  unauthorized: 'Il codice di accesso non è valido. Controllalo in Profilo.',
  too_large: 'La foto è troppo grande per il server AI.',
  refused: 'L’AI non può elaborare questa immagine. Prova con un’altra foto.',
  invalid_request: 'Il server AI non ha accettato la richiesta. Prova con un’altra foto o aggiorna l’app.',
  rate_limited: 'Troppe richieste ravvicinate. Riprova tra un minuto.',
  busy: 'Il server AI sta finendo altre richieste. Riprova tra poco.',
  daily_limit: 'Hai raggiunto il limite di oggi per questa funzione AI. Riprova domani.',
  not_configured: 'Questa funzione non è attiva sul server AI.',
  overloaded: 'Il servizio AI è sovraccarico. Riprova tra qualche minuto.',
  timeout: 'L’AI ci sta mettendo troppo. Riprova.',
  401: 'Il codice di accesso non è valido. Controllalo in Profilo.',
  404: 'Il server AI non conosce questa funzione: va aggiornato.',
  413: 'La foto è troppo grande per il server AI.',
  429: 'Troppe richieste ravvicinate. Riprova tra un minuto.',
};
const REFUSED_STYLIST = 'Lo stylist non può rispondere a questa domanda. Prova con altre parole.';

/** The server runs four requests at a time per code: a batch of photos waits its turn here instead of failing there. */
const MAX_PARALLEL = 3;
let running = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  try {
    return await task();
  } finally {
    // The place passes straight to the next in line, if any.
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const { serverUrl, aiConsent } = useStore.getState().settings;
  if (!serverUrl || !aiConsent) throw new AiError('Collega il server AI in Profilo.');
  let response: Response;
  try {
    const code = (await readAccessCode()) ?? '';
    response = await inTurn(() => fetchWithTimeout(`${serverUrl.replace(/\/+$/, '')}/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
      body: JSON.stringify(body),
    }, 180_000));
  } catch {
    throw new AiError('Il server AI non risponde. Controlla la connessione e riprova.');
  }
  const answer: unknown = await response.json().catch(() => null);
  if (response.ok && answer) return answer as T;
  const code = (answer as { error?: string } | null)?.error ?? '';
  if (code === 'refused' && path === 'stylist') throw new AiError(REFUSED_STYLIST);
  throw new AiError(MESSAGES[code] ?? MESSAGES[response.status] ?? 'Il server AI ha avuto un problema. Riprova.');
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

/** Recognises every garment in one photo, e.g. an open wardrobe or a pile on the bed. Boxes are fractions 0..1 of the photo. */
export async function detectGarments(image: string): Promise<DetectedGarment[]> {
  const { garments } = await post<{ garments: DetectedGarment[] }>('garments/detect', { image: await encodeForUpload(image, false, 1568) });
  return garments;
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
  // The server refuses private garments and more than eight pictures too.
  const pictures = garments.filter((garment) => garment.image && GARMENT_INFO[garment.type].layer !== 'private').slice(0, 8);
  if (pictures.length === 0) throw new AiError('Questo outfit non ha capi con una foto da provare.');
  return saveResult(await post('try-on', {
    body: await encodeForUpload(bodyRef, true),
    garments: await Promise.all(pictures.map(async (garment) => ({
      type: garment.type, image: await encodeForUpload(garment.image!, true, 768),
    }))),
  }));
}

export async function analyzeFurniture(ref: string): Promise<FurnitureAnalysis> {
  return post('furniture/analyze', { image: await encodeForUpload(ref, false, 1568) });
}

export async function askStylist(question: string, garments: Garment[], context: string): Promise<StylistAnswer> {
  const known = new Set(garments.map((garment) => garment.id));
  const answer = await post<StylistAnswer>('stylist', {
    question: question.slice(0, 600),
    context: context.slice(0, 200),
    garments: garments.slice(0, 600).map(({ id, name, type, color, pattern, warmth, formality, seasons }) => ({
      id, name: name.slice(0, 80), type, color, pattern, warmth, formality, seasons,
    })),
  });
  return {
    ...answer,
    outfits: answer.outfits
      .map((outfit) => ({ ...outfit, garmentIds: outfit.garmentIds.filter((id) => known.has(id)) }))
      .filter((outfit) => outfit.garmentIds.length > 1),
  };
}
