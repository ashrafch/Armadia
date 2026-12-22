import type { ImagePayload } from './contract.ts';
import { NotConfiguredError, RefusedError } from './errors.ts';

export interface Images {
  garmentStudio(image: ImagePayload, type: string, background: string): Promise<ImagePayload>;
  bodyStudio(image: ImagePayload): Promise<ImagePayload>;
  tryOn(body: ImagePayload, garments: { type: string; name: string; image: ImagePayload }[]): Promise<ImagePayload>;
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  inlineData?: { mimeType: string; data: string };
}
interface GeminiAnswer {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

export function readImage(answer: GeminiAnswer): ImagePayload {
  const parts = answer.candidates?.[0]?.content?.parts ?? [];
  const image = parts.find((part) => !part.thought && part.inlineData)?.inlineData;
  if (!image) throw new RefusedError(answer.promptFeedback?.blockReason ?? answer.candidates?.[0]?.finishReason ?? 'No image');
  if (image.mimeType !== 'image/png' && image.mimeType !== 'image/jpeg') throw new Error(`Unexpected ${image.mimeType}`);
  return { mediaType: image.mimeType, data: image.data };
}

const SAME_PERSON =
  'Keep the same adult person: identical face, hair, skin tone, height, weight and body proportions. Do not slim, enlarge, retouch or beautify the body.';

export function createImages(apiKey: string | undefined, model: string): Images {
  async function generate(prompt: string, images: ImagePayload[], aspectRatio: string): Promise<ImagePayload> {
    if (!apiKey) throw new NotConfiguredError('GEMINI_API_KEY is missing');
    const response = await fetch(`https://generativelanguage.googleapis.com/v1/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(150_000),
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [{ text: prompt }, ...images.map(({ mediaType, data }) => ({ inline_data: { mime_type: mediaType, data } }))],
        }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio, imageSize: '1K' } },
      }),
    });
    if (!response.ok) throw new Error(`Image provider answered ${response.status}`);
    return readImage((await response.json()) as GeminiAnswer);
  }

  return {
    garmentStudio: (image, type, background) => generate(
      `Turn this photo into a catalogue picture of the same ${type}. Show only the garment, complete, front view, symmetrical, laid flat or as if worn by an invisible mannequin, wrinkles pressed out, evenly lit. Reproduce exactly the real colour, fabric texture, pattern, buttons, seams, logos and cut: do not invent or remove details. Plain solid ${background} background filling the whole frame, no shadow, no hanger, no person, no text.`,
      [image], '3:4',
    ),
    bodyStudio: (image) => generate(
      `Edit this photo so the person stands upright, facing the camera, full body from head to feet, arms relaxed slightly away from the torso, legs slightly apart, neutral expression, even studio light, on a plain solid light grey background. ${SAME_PERSON} Keep the clothes they are wearing.`,
      [image], '9:16',
    ),
    tryOn: (body, garments) => generate(
      `Image 1 is a person. The following images are their own clothes: ${garments.map((item, index) => `image ${index + 2} is ${item.type}`).join(', ')}. Create a photorealistic full-body picture of the person from image 1 wearing all of these clothes together, layered naturally, with realistic fit, folds and shadows. Reproduce each garment faithfully: colour, pattern, length and details. Clothes not provided stay as in image 1. ${SAME_PERSON} Same pose, plain light grey background.`,
      [body, ...garments.map((item) => item.image)], '9:16',
    ),
  };
}
