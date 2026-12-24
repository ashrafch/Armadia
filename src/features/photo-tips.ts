import type { PhotoIssue } from '@/imaging/light';

const TIPS: Record<PhotoIssue, string> = {
  dark: 'La foto è scura: avvicinati a una finestra.',
  blurry: 'La foto è mossa: appoggia i gomiti e tocca il capo sullo schermo per mettere a fuoco.',
  cropped: 'Un pezzo è fuori dall’inquadratura: allontanati un po’.',
  'low-contrast': 'Lo sfondo ha quasi lo stesso colore: scegline uno più chiaro o più scuro.',
  'busy-background': 'Lo sfondo è troppo pieno: usa un piano o una parete a tinta unita.',
};

/** One or two sentences on how to get a better shot, the most useful first; empty when the photo is fine. */
export const photoTips = (issues: PhotoIssue[]): string => issues.slice(0, 2).map((issue) => TIPS[issue]).join(' ');
