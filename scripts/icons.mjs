// Draws every app icon from one shape: node scripts/icons.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const bin = dirname(require.resolve('canvaskit-wasm/bin/canvaskit.js'));
const kit = await require('canvaskit-wasm/bin/canvaskit.js')({ locateFile: (file) => join(bin, file) });

// Same values as `colors` in src/ui/theme.ts.
const PLUM = '#3C1D41';
const COTTON = '#F3EEF5';
const BRASS = '#D9A441';

// A 1024 grid with the hanger centred; it stays inside the central 66% that Android never masks.
const HOOK = 'M512 452V410C512 384 536 374 556 356C582 332 584 292 558 267C532 242 490 244 467 270C458 280 453 292 452 305';
const FRAME = 'M512 452L772 640C806 665 790 704 750 704H274C234 704 218 665 252 640Z';

function draw(name, { size, background, scale = 1, hook = BRASS, frame = COTTON, weight = 58 }) {
  const surface = kit.MakeSurface(size, size);
  const canvas = surface.getCanvas();
  canvas.clear(background ? kit.parseColorString(background) : kit.TRANSPARENT);
  canvas.scale(size / 1024, size / 1024);
  canvas.translate(512, 512);
  canvas.scale(scale, scale);
  // The shape spans 215..733 vertically.
  canvas.translate(-512, -474);
  const paint = new kit.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(kit.PaintStyle.Stroke);
  paint.setStrokeWidth(weight);
  paint.setStrokeCap(kit.StrokeCap.Round);
  paint.setStrokeJoin(kit.StrokeJoin.Round);
  for (const [svg, color] of [[HOOK, hook], [FRAME, frame]]) {
    paint.setColor(kit.parseColorString(color));
    canvas.drawPath(kit.Path.MakeFromSVGString(svg), paint);
  }
  surface.flush();
  const bytes = surface.makeImageSnapshot().encodeToBytes(kit.ImageFormat.PNG, 100);
  writeFileSync(new URL(`../assets/images/${name}.png`, import.meta.url), bytes);
  surface.delete();
}

const WHITE = '#FFFFFF';
draw('icon', { size: 1024, background: PLUM, scale: 1.12 });
draw('android-icon-foreground', { size: 1024 });
draw('android-icon-monochrome', { size: 1024, hook: WHITE, frame: WHITE });
draw('splash-icon', { size: 1024, scale: 1.4 });
draw('notification-icon', { size: 96, scale: 1.5, hook: WHITE, frame: WHITE, weight: 72 });
draw('favicon', { size: 48, background: PLUM, scale: 1.3, weight: 74 });
