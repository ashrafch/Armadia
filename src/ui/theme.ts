/**
 * A triad 120 degrees apart in OKLCH: aubergine 322, brass 82, petrol 202.
 * Each hue has a job: aubergine acts, brass is about clothes, petrol is about places.
 * Every step shares the same lightness, so tints can be swapped without losing contrast:
 * `deep` carries text (7:1 on cotton), `mid` graphics (3:1), `wash` card backgrounds.
 * Neutrals are the aubergine hue with almost no chroma and cover about 60% of a screen.
 */
export const colors = {
  plum: '#3C1D41',
  plumDeep: '#643B6A',
  plumSoft: '#A66EAF',
  plumLight: '#E4C5E9',
  plumWash: '#F4E3F7',

  brass: '#A87E24',
  brassDark: '#644701',
  brassLight: '#E5CEA5',
  brassWash: '#F4E8D2',

  petrol: '#0398A1',
  petrolDark: '#05585D',
  petrolLight: '#A3DDE2',
  petrolWash: '#D2F0F3',

  cotton: '#F3EFF4',
  paper: '#FFFFFF',
  mist: '#E1D9E2',
  haze: '#EAE4EB',
  text: '#29182C',
  textSoft: '#645567',

  moss: '#2B6241',
  mossLight: '#D6F2DE',
  berry: '#AE2749',
  berryLight: '#FEDFE2',
} as const;

export const fonts = {
  display: 'BricolageGrotesque_600SemiBold',
  displayBold: 'BricolageGrotesque_700Bold',
  body: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 40 } as const;

/** Nested corners stay concentric: the inner radius is the outer one minus the padding between them. */
export const radius = { s: 12, m: 16, l: 28, pill: 999 } as const;

/** Splits a row in the golden ratio. */
export const GOLDEN = { major: 1.618, minor: 1 } as const;

/** Readable column on tablets. */
export const MAX_WIDTH = 680;
export const HIT = 48;
/** Room the floating tab bar takes above the safe area. */
export const TAB_BAR = 88;

export const shadow = { boxShadow: '0 10px 30px rgba(60, 29, 65, 0.16)' } as const;
