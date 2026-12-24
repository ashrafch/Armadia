import type { GarmentStatus, GarmentType, Layer, Pattern, Season, SlotKind } from './types';

export interface GarmentTypeInfo {
  label: string;
  plural: string;
  layer: Layer;
  warmth: number;
  formality: number;
  seasons: Season[];
  /** Space taken in a compartment; a T-shirt is 1. */
  bulk: number;
  /** Suitable compartments, best first. */
  storage: SlotKind[];
  /** Free height a hanging garment needs, in centimetres. */
  hangCm: number;
}

const ALL: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const WARM: Season[] = ['spring', 'summer'];
const COLD: Season[] = ['autumn', 'winter'];
const MID: Season[] = ['spring', 'autumn'];
const NOT_SUMMER: Season[] = ['spring', 'autumn', 'winter'];

function info(
  label: string, plural: string, layer: Layer, warmth: number, formality: number,
  seasons: Season[], bulk: number, storage: SlotKind[], hangCm = 0,
): GarmentTypeInfo {
  return { label, plural, layer, warmth, formality, seasons, bulk, storage, hangCm };
}

export const GARMENT_INFO: Record<GarmentType, GarmentTypeInfo> = {
  tshirt: info('T-shirt', 'T-shirt', 'base', 1, 2, ALL, 1, ['drawer', 'shelf', 'box', 'rail'], 75),
  shirt: info('Camicia', 'Camicie', 'base', 2, 4, ALL, 1, ['rail', 'shelf', 'drawer'], 95),
  polo: info('Polo', 'Polo', 'base', 1, 3, WARM, 1, ['drawer', 'shelf', 'rail', 'box'], 80),
  blouse: info('Blusa', 'Bluse', 'base', 1, 4, ALL, 1, ['rail', 'drawer', 'shelf'], 80),
  top: info('Top', 'Top', 'base', 1, 2, WARM, 0.5, ['drawer', 'shelf', 'box', 'rail'], 65),
  sweater: info('Maglione', 'Maglioni', 'mid', 3, 3, COLD, 2, ['shelf', 'drawer', 'box'], 80),
  hoodie: info('Felpa', 'Felpe', 'mid', 3, 1, NOT_SUMMER, 2, ['shelf', 'drawer', 'rail', 'box', 'hooks'], 80),
  cardigan: info('Cardigan', 'Cardigan', 'mid', 2, 3, NOT_SUMMER, 1.5, ['shelf', 'drawer', 'box'], 85),
  blazer: info('Blazer', 'Blazer', 'mid', 2, 5, NOT_SUMMER, 2, ['rail'], 90),
  jacket: info('Giacca', 'Giacche', 'outer', 3, 3, MID, 2.5, ['rail', 'hooks'], 90),
  coat: info('Cappotto', 'Cappotti', 'outer', 5, 4, COLD, 3, ['rail', 'hooks'], 125),
  trousers: info('Pantaloni', 'Pantaloni', 'bottom', 2, 4, ALL, 1.5, ['rail', 'shelf', 'drawer'], 75),
  jeans: info('Jeans', 'Jeans', 'bottom', 2, 2, ALL, 1.5, ['shelf', 'drawer', 'rail', 'box'], 75),
  shorts: info('Pantaloncini', 'Pantaloncini', 'bottom', 1, 1, ['summer'], 1, ['drawer', 'shelf', 'box'], 60),
  skirt: info('Gonna', 'Gonne', 'bottom', 1, 3, ALL, 1, ['rail', 'drawer', 'shelf'], 80),
  dress: info('Vestito', 'Vestiti', 'full', 2, 4, ALL, 1.5, ['rail'], 130),
  sneakers: info('Sneakers', 'Sneakers', 'feet', 2, 2, ALL, 3, ['shoes', 'box', 'shelf']),
  shoes: info('Scarpe', 'Scarpe', 'feet', 2, 4, ALL, 3, ['shoes', 'box', 'shelf']),
  boots: info('Stivali', 'Stivali', 'feet', 4, 3, COLD, 4, ['shoes', 'box', 'shelf']),
  sandals: info('Sandali', 'Sandali', 'feet', 1, 2, ['summer'], 2, ['shoes', 'box', 'shelf']),
  bag: info('Borsa', 'Borse', 'accessory', 1, 3, ALL, 3, ['shelf', 'hooks', 'box']),
  belt: info('Cintura', 'Cinture', 'accessory', 1, 3, ALL, 0.5, ['hooks', 'drawer', 'box']),
  scarf: info('Sciarpa', 'Sciarpe', 'accessory', 3, 3, COLD, 1, ['drawer', 'hooks', 'shelf', 'box']),
  hat: info('Cappello', 'Cappelli', 'accessory', 2, 2, COLD, 1.5, ['shelf', 'hooks', 'box', 'drawer']),
  tie: info('Cravatta', 'Cravatte', 'accessory', 1, 5, ALL, 0.5, ['hooks', 'drawer', 'box']),
  sportswear: info('Abbigliamento sportivo', 'Capi sportivi', 'private', 1, 1, ALL, 1, ['drawer', 'box', 'shelf']),
  pajamas: info('Pigiama', 'Pigiami', 'private', 2, 1, ALL, 1.5, ['drawer', 'box', 'shelf']),
  underwear: info('Intimo', 'Intimo', 'private', 1, 1, ALL, 0.3, ['drawer', 'box']),
  socks: info('Calze', 'Calze', 'private', 1, 1, ALL, 0.3, ['drawer', 'box']),
  swimwear: info('Costume', 'Costumi', 'private', 1, 1, ['summer'], 0.5, ['drawer', 'box']),
};

export const SEASON_LABELS: Record<Season, string> = {
  spring: 'Primavera', summer: 'Estate', autumn: 'Autunno', winter: 'Inverno',
};

export const PATTERN_LABELS: Record<Pattern, string> = {
  solid: 'Tinta unita', striped: 'Righe', checked: 'Quadri', floral: 'Fiori', graphic: 'Stampa', other: 'Altro',
};

export const STATUS_LABELS: Record<GarmentStatus, string> = {
  available: 'Disponibile', laundry: 'In lavatrice', repair: 'In riparazione', lent: 'Prestato',
};

export const SLOT_LABELS: Record<SlotKind, string> = {
  rail: 'Asta', shelf: 'Ripiano', drawer: 'Cassetto', box: 'Scatola', shoes: 'Scarpiera', hooks: 'Ganci',
};

export const WARMTH_LABELS = ['Leggerissimo', 'Leggero', 'Medio', 'Caldo', 'Pesante'];
export const FORMALITY_LABELS = ['Casa e sport', 'Casual', 'Curato', 'Elegante', 'Cerimonia'];
