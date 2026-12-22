/** The inside of a wardrobe: aubergine lining, brass fittings, cool cotton. */
export const colors = {
  plum: '#3A1F3D',
  plumSoft: '#5B3D60',
  cotton: '#F1F0F5',
  paper: '#FFFFFF',
  mist: '#DEDAE6',
  haze: '#E8E5EE',
  text: '#2A1A2E',
  textSoft: '#6A5C70',
  brass: '#B5862C',
  brassDark: '#7A5714',
  brassLight: '#EBD9AE',
  moss: '#33634A',
  mossLight: '#D9E8DE',
  berry: '#A92944',
  berryLight: '#F6DEE3',
} as const;

export const fonts = {
  display: 'BricolageGrotesque_600SemiBold',
  displayBold: 'BricolageGrotesque_700Bold',
  body: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 36 } as const;
export const radius = { s: 8, m: 14, l: 22, pill: 999 } as const;

/** Readable column on tablets. */
export const MAX_WIDTH = 680;
export const HIT = 48;
