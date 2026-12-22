import { serve } from '@hono/node-server';

import { createApp } from './app.ts';
import { createImages } from './images.ts';
import { createVision } from './vision.ts';

const { ACCESS_CODE = '', ANTHROPIC_API_KEY, GEMINI_API_KEY, GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-image', PORT = '8787' } = process.env;

const app = createApp({
  accessCode: ACCESS_CODE,
  vision: createVision(ANTHROPIC_API_KEY),
  images: createImages(GEMINI_API_KEY, GEMINI_IMAGE_MODEL),
});

serve({ fetch: app.fetch, port: Number(PORT) }, ({ port }) => {
  console.log(`Armadia AI server on port ${port}`);
  if (!ANTHROPIC_API_KEY) console.warn('ANTHROPIC_API_KEY missing: recognition and stylist are off');
  if (!GEMINI_API_KEY) console.warn('GEMINI_API_KEY missing: studio pictures and try-on are off');
});
