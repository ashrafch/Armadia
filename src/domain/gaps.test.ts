import { describe, expect, it } from 'vitest';

import { wardrobeGaps } from './gaps';
import { garmentFixture as garment, wardrobeFixture } from './testing';

const ids = (garments: Parameters<typeof wardrobeGaps>[0]) => wardrobeGaps(garments).map((gap) => gap.id);

const complete = [
  garment('w', 'shirt', { color: '#FAFAFA' }), garment('b', 'shirt', { color: '#A4CDEB' }), garment('t', 'tshirt'),
  garment('g', 'tshirt', { color: '#8C8F94' }), garment('n', 'trousers', { color: '#1C2740' }), garment('j', 'jeans', { color: '#4F6B8F' }),
  garment('k', 'sweater', { color: '#8C8F94' }), garment('c', 'coat', { color: '#B98B56' }),
  garment('r', 'jacket', { waterproof: true }), garment('s', 'shoes'), garment('x', 'sneakers', { color: '#FAFAFA' }),
];

describe('wardrobeGaps', () => {
  it('is quiet when nothing is missing or there is too little to judge', () => {
    expect(wardrobeGaps(complete)).toEqual([]);
    expect(wardrobeGaps([])).toEqual([]);
    expect(wardrobeGaps(complete.slice(0, 6))).toEqual([]);
    const underwear = Array.from({ length: 20 }, (_, i) => garment(`u${i}`, 'underwear'));
    expect(wardrobeGaps([...complete.slice(0, 4), ...underwear])).toEqual([]);
  });

  it('names the piece that is missing and counts what it opens', () => {
    const without = (id: string) => complete.filter((item) => item.id !== id);
    expect(ids(without('c'))).toEqual(['coat']);
    expect(ids(without('s'))).toEqual(['smart-shoes']);
    expect(ids(without('r'))).toEqual(['rain']);
    const [coat] = wardrobeGaps(without('c'));
    // Four tops by two bottoms is the most a coat could serve.
    expect(coat.unlocks).toBeGreaterThanOrEqual(3);
    expect(coat.unlocks).toBeLessThanOrEqual(8);
    expect(coat.color).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('notices many tops for few bottoms', () => {
    const tees = Array.from({ length: 8 }, (_, i) => garment(`tee${i}`, 'tshirt', { color: i % 2 ? '#FAFAFA' : '#8C8F94' }));
    expect(ids([...complete, ...tees])).toContain('bottom');
  });

  it('never lists more than three and copes with 300 garments', () => {
    const start = performance.now();
    expect(wardrobeGaps(wardrobeFixture(4.5)).length).toBeLessThanOrEqual(3);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
