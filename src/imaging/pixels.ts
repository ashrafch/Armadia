import { AlphaType, ColorType, ImageFormat, Skia } from '@shopify/react-native-skia';

import type { Raster } from './raster';

export async function readPixels(uri: string): Promise<Raster> {
  const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
  if (!image) throw new Error('The image could not be decoded');
  const width = image.width();
  const height = image.height();
  const data = image.readPixels(0, 0, {
    width, height, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888,
  });
  image.dispose();
  if (!data) throw new Error('The image could not be read');
  return { width, height, data: data as Uint8Array };
}

export async function encodePng({ width, height, data }: Raster): Promise<Uint8Array> {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const image = Skia.Image.MakeImage(
    { width, height, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 },
    Skia.Data.fromBytes(bytes),
    width * 4,
  );
  if (!image) throw new Error('The image could not be encoded');
  const png = image.encodeToBytes(ImageFormat.PNG);
  image.dispose();
  return png;
}
