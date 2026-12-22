import { describe, expect, it } from 'vitest';

import { GARMENT_INFO } from './catalog';
import { colorName, isNeutral } from './color';
import { addDays, daysBetween, seasonOf, toDay } from './dates';
import { wardrobeInsights } from './insights';
import { OCCASIONS, suggestOutfits, warmthTarget, type OutfitRequest } from './outfits';
import { planTrip } from './packing';
import { estimateCapacity, FURNITURE_TEMPLATES, planStorage, usedCapacity, type PlanInput } from './storage';
import { garmentFixture as garment, wardrobeFixture } from './testing';
import type { Furniture, Slot, SlotKind } from './types';

describe('dates', () => {
  it('works on local days across months and daylight saving', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(toDay(new Date(2026, 11, 3, 0, 5))).toBe('2026-12-03');
    expect(seasonOf('2026-12-22')).toBe('winter');
  });
});

describe('colour', () => {
  it('names colours in Italian', () => {
    expect(colorName('#FFFFFF')).toBe('Bianco');
    expect(colorName('#1B2540')).toBe('Blu navy');
    expect(colorName('#B51F2B')).toBe('Rosso');
  });
  it('knows neutrals', () => {
    expect(['#141414', '#F1E9D8', '#1C2740'].every(isNeutral)).toBe(true);
    expect(isNeutral('#C2242F')).toBe(false);
  });
});

const wardrobe = [
  garment('white-shirt', 'shirt', { color: '#FAFAFA' }),
  garment('tee', 'tshirt', { color: '#141414' }),
  garment('red-tee', 'tshirt', { color: '#C2242F' }),
  garment('jeans', 'jeans', { color: '#4F6B8F' }),
  garment('trousers', 'trousers', { color: '#1C2740' }),
  garment('shorts', 'shorts', { color: '#D3BF9E' }),
  garment('sweater', 'sweater', { color: '#8C8F94' }),
  garment('blazer', 'blazer', { color: '#1C2740' }),
  garment('coat', 'coat', { color: '#B98B56' }),
  garment('raincoat', 'jacket', { color: '#6C7040', waterproof: true }),
  garment('sneakers', 'sneakers', { color: '#FAFAFA' }),
  garment('shoes', 'shoes', { color: '#6B4429' }),
  garment('pyjama', 'pajamas'),
];
const ask = (over: Partial<OutfitRequest> = {}) =>
  suggestOutfits({
    garments: wardrobe, wearLog: [], today: '2026-12-22', season: 'winter', temperature: 4, rain: false,
    occasion: OCCASIONS[0], ...over,
  });
const layers = (ids: string[]) =>
  ids.map((id) => GARMENT_INFO[wardrobe.find((item) => item.id === id)!.type].layer);

describe('suggestOutfits', () => {
  it('always dresses the whole body and never uses sleepwear', () => {
    const outfits = ask();
    expect(outfits.length).toBeGreaterThan(0);
    for (const { garmentIds } of outfits) {
      expect(layers(garmentIds)).toEqual(expect.arrayContaining(['base', 'bottom', 'feet']));
      expect(garmentIds).not.toContain('pyjama');
      expect(new Set(garmentIds).size).toBe(garmentIds.length);
    }
  });

  it('adds a coat in the cold and drops layers in the heat', () => {
    expect(layers(ask()[0].garmentIds)).toContain('outer');
    const summer = ask({ temperature: 32, season: 'summer' })[0].garmentIds;
    expect(layers(summer)).not.toContain('outer');
    expect(layers(summer)).not.toContain('mid');
    expect(warmthTarget(32)).toBeLessThan(warmthTarget(0));
  });

  it('dresses up for a ceremony', () => {
    const [best] = ask({ occasion: OCCASIONS[3], temperature: 16, season: 'spring' });
    expect(best.garmentIds).toEqual(expect.arrayContaining(['white-shirt', 'trousers', 'shoes']));
  });

  it('chooses the waterproof jacket in the rain', () => {
    expect(ask({ rain: true, temperature: 14, season: 'autumn' })[0].garmentIds).toContain('raincoat');
  });

  it('honours required garments and skips unavailable ones', () => {
    for (const { garmentIds } of ask({ include: ['red-tee'] })) expect(garmentIds).toContain('red-tee');
    const garments = wardrobe.map((item) => (item.id === 'jeans' ? { ...item, status: 'laundry' as const } : item));
    for (const { garmentIds } of ask({ garments })) expect(garmentIds).not.toContain('jeans');
  });

  it('layers for the real temperature', () => {
    const freezing = ask({ temperature: 3 })[0].garmentIds;
    expect(freezing).toEqual(expect.arrayContaining(['sweater', 'coat']));
    expect(layers(ask({ temperature: 22, season: 'spring' })[0].garmentIds)).toEqual(['base', 'bottom', 'feet']);
    // A summer storm calls for an umbrella, not for a coat.
    const storm = ask({ temperature: 29, season: 'summer', rain: true, garments: wardrobe.filter((item) => item.id !== 'raincoat') })[0];
    expect(layers(storm.garmentIds)).not.toContain('outer');
    expect(storm.reasons).toContain('Prendi l’ombrello');
  });

  it('keeps shorts and sandals for warm days', () => {
    const garments = [...wardrobe, garment('sandals', 'sandals', { color: '#B98B56', seasons: [] })];
    const picked = ask({ garments, limit: 6 }).flatMap((outfit) => outfit.garmentIds);
    expect(picked).not.toContain('shorts');
    expect(picked).not.toContain('sandals');
  });

  it('still offers alternatives with one pair of jeans and one pair of shoes', () => {
    const small = [
      garment('a', 'tshirt'), garment('b', 'tshirt', { color: '#FAFAFA' }), garment('c', 'tshirt', { color: '#C2242F' }),
      garment('jeans', 'jeans', { color: '#4F6B8F' }), garment('sneakers', 'sneakers', { color: '#FAFAFA' }),
    ];
    expect(ask({ garments: small, temperature: 22, season: 'spring' })).toHaveLength(3);
  });

  it('does not repeat a combination worn in the last days', () => {
    const [first] = ask();
    const wearLog = [{ id: '1', date: '2026-12-12', garmentIds: first.garmentIds, outfitId: null }];
    const core = (ids: string[]) => ids.filter((id) => ['base', 'bottom'].includes(layers([id])[0])).sort();
    expect(core(ask({ wearLog })[0].garmentIds)).not.toEqual(core(first.garmentIds));
  });

  it('uses a requested garment even when it is in the wash, and every requested accessory', () => {
    const garments = [
      ...wardrobe.map((item) => (item.id === 'red-tee' ? { ...item, status: 'laundry' as const } : item)),
      garment('belt', 'belt'), garment('bag', 'bag'),
    ];
    for (const { garmentIds } of ask({ garments, include: ['red-tee', 'belt', 'bag'] })) {
      expect(garmentIds).toEqual(expect.arrayContaining(['red-tee', 'belt', 'bag']));
    }
  });

  it('is quick and varied with 300 garments', () => {
    const garments = wardrobeFixture(4.5);
    expect(garments.length).toBeGreaterThanOrEqual(300);
    const wearLog = garments.map((item, i) => ({ id: item.id, date: addDays('2026-12-22', -i), garmentIds: [item.id], outfitId: null }));
    const times = Array.from({ length: 5 }, () => {
      const start = performance.now();
      const outfits = ask({ garments, wearLog, rain: true, limit: 6 });
      expect(new Set(outfits.flatMap((outfit) => outfit.garmentIds)).size).toBeGreaterThan(14);
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(50);
  });

  it('returns nothing when an outfit cannot be completed', () => {
    expect(ask({ garments: [garment('only', 'tshirt')] })).toEqual([]);
  });
});

const closet: Furniture = {
  id: 'closet', name: 'Armadio', room: '', image: null, imageAspect: 0.5, widthCm: 100, heightCm: 220, createdAt: '',
};
const slot = (id: string, kind: SlotKind, y: number, h: number, capacity: number): Slot => ({
  id, kind, y, h, capacity, x: 0, w: 1, furnitureId: 'closet', label: id,
});
const slots = [
  slot('box', 'box', 0, 0.15, 12), slot('rail', 'rail', 0.15, 0.6, 20),
  slot('drawer-high', 'drawer', 0.76, 0.1, 10), slot('drawer-low', 'drawer', 0.88, 0.1, 10),
];
const plan = (over: Partial<PlanInput> = {}) =>
  planStorage({ garments: wardrobe, furniture: [closet], slots, season: 'winter', wearCounts: {}, keepPlaced: false, ...over });
const slotOf = (result: ReturnType<typeof plan>, id: string) =>
  result.groups.find((group) => group.garmentIds.includes(id))?.slotId;

describe('planStorage', () => {
  it('accounts for every garment exactly once and never overfills', () => {
    const result = plan();
    const all = [...result.groups.flatMap((g) => g.garmentIds), ...result.unplaced.map((u) => u.garmentId)];
    expect(all.sort()).toEqual(wardrobe.map((item) => item.id).sort());
    for (const group of result.groups) {
      const items = group.garmentIds.map((id) => wardrobe.find((item) => item.id === id)!);
      expect(usedCapacity(items)).toBeLessThanOrEqual(slots.find((s) => s.id === group.slotId)!.capacity);
      expect(group.instructions.length).toBeGreaterThan(0);
    }
  });

  it('hangs what must hang and stores off-season clothes away', () => {
    const result = plan();
    for (const id of ['coat', 'blazer', 'white-shirt']) expect(slotOf(result, id)).toBe('rail');
    expect(slotOf(result, 'shorts')).toBe('box');
  });

  it('gives the handier drawer to the garment worn most', () => {
    const garments = [garment('daily', 'tshirt'), garment('rare', 'pajamas')];
    const tight = [slot('high', 'drawer', 0.4, 0.1, 1.5), slot('low', 'drawer', 0.88, 0.1, 1.5)];
    expect(slotOf(plan({ garments, slots: tight, wearCounts: { daily: 9 } }), 'daily')).toBe('high');
  });

  it('keeps placed garments still when asked', () => {
    const garments = [garment('a', 'tshirt', { slotId: 'box' }), garment('b', 'tshirt')];
    expect(slotOf(plan({ garments, keepPlaced: true }), 'a')).toBe('box');
  });

  it('explains what does not fit', () => {
    const result = plan({ garments: [garment('dress', 'dress')], slots: [slots[2]] });
    expect(result.unplaced).toEqual([{ garmentId: 'dress', reason: 'Serve asta' }]);
    const full = plan({ garments: [garment('x', 'coat'), garment('y', 'coat')], slots: [slot('r', 'rail', 0, 1, 3)] });
    expect(full.unplaced[0].reason).toBe('Gli spazi adatti sono pieni');
  });

  it('never hangs knitwear and never mixes shoes with clothes', () => {
    const garments = [garment('knit', 'sweater'), garment('tee', 'tshirt'), garment('sneakers', 'sneakers')];
    const result = plan({ garments, slots: [slot('rail', 'rail', 0, 0.6, 20), slot('box', 'box', 0.8, 0.15, 20)] });
    expect(slotOf(result, 'knit')).not.toBe('rail');
    const boxed = result.groups.find((group) => group.slotId === 'box')!.garmentIds;
    expect(boxed.includes('sneakers') && boxed.length > 1).toBe(false);
    expect(plan({ garments: [garments[2]], slots: [slots[1]] }).unplaced[0].reason).toContain('scarpiera');
  });

  it('fills a drawer to the last pair of socks', () => {
    const garments = Array.from({ length: 10 }, (_, i) => garment(`s${i}`, 'socks'));
    expect(plan({ garments, slots: [slot('d', 'drawer', 0.5, 0.1, 3)] }).unplaced).toEqual([]);
    expect(usedCapacity(garments)).toBe(3);
  });

  it('refuses a rail that would crumple a long dress', () => {
    const short = [slot('short', 'rail', 0.2, 0.3, 20)];
    expect(plan({ garments: [garment('d', 'dress')], slots: short }).unplaced[0].reason).toBe('Serve un’asta più alta');
    expect(slotOf(plan({ garments: [garment('s', 'shirt')], slots: short }), 's')).toBe('short');
  });

  it('measures reach from the floor, so the top drawer of a low dresser is the handy one', () => {
    const drawers = [0, 0.25, 0.5, 0.75].map((y, i) => slot(`d${i}`, 'drawer', y, 0.25, 1));
    const result = plan({ garments: [garment('daily', 'tshirt')], slots: drawers, furniture: [{ ...closet, heightCm: 90 }], wearCounts: { daily: 9 } });
    expect(slotOf(result, 'daily')).toBe('d0');
  });

  it('keeps wool out of damp rooms and heavy things at the bottom of a box', () => {
    const furniture = [closet, { ...closet, id: 'cellar', room: 'Cantina' }];
    const boxes = [{ ...slot('damp', 'box', 0.5, 0.2, 20), furnitureId: 'cellar' }, slot('dry', 'box', 0, 0.2, 20)];
    const garments = [garment('tee', 'top'), garment('knit', 'sweater')];
    const result = plan({ garments, furniture, slots: boxes, season: 'summer' });
    expect(slotOf(result, 'knit')).toBe('dry');
    const [group] = plan({ garments, slots: [boxes[1]] }).groups;
    expect(group.garmentIds).toEqual(['knit', 'tee']);
  });

  it('gives each kind of clothing its own drawer when there is room', () => {
    const garments = (['tshirt', 'jeans', 'underwear'] as const).flatMap((type) => [0, 1, 2].map((i) => garment(`${type}${i}`, type)));
    const drawers = [0.3, 0.45, 0.6, 0.75].map((y, i) => slot(`d${i}`, 'drawer', y, 0.15, 30));
    for (const group of plan({ garments, slots: drawers }).groups) {
      expect(new Set(group.garmentIds.map((id) => id.slice(0, -1))).size).toBe(1);
    }
  });

  it('plans a large wardrobe quickly', () => {
    const types = ['tshirt', 'shirt', 'sweater', 'jeans', 'coat', 'sneakers', 'socks', 'shorts'] as const;
    const garments = Array.from({ length: 400 }, (_, i) => garment(`g${i}`, types[i % types.length]));
    const many = Array.from({ length: 12 }, (_, i) =>
      slot(`s${i}`, (['drawer', 'shelf', 'rail', 'box', 'shoes', 'hooks'] as const)[i % 6], (i % 6) / 6, 0.16, 40));
    const wearCounts = Object.fromEntries(garments.map((item, i) => [item.id, i % 9]));
    const start = performance.now();
    plan({ garments, slots: many, wearCounts });
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('estimates believable capacities and valid templates', () => {
    expect(estimateCapacity('rail', 100, 120)).toBe(40);
    expect(estimateCapacity('drawer', 80, 20)).toBe(40);
    expect(estimateCapacity('shoes', 70, 30)).toBeGreaterThanOrEqual(3);
    for (const { slots: drafts } of FURNITURE_TEMPLATES) {
      for (const d of drafts) {
        expect(d.x + d.w).toBeLessThanOrEqual(1);
        expect(d.y + d.h).toBeLessThanOrEqual(1.0001);
      }
    }
  });
});

describe('planTrip', () => {
  it('packs an outfit per day reusing garments', () => {
    const trip = planTrip({
      garments: wardrobe, wearLog: [], startDay: '2026-12-26', days: 4, season: 'winter', temperature: 5, rain: true,
      occasion: OCCASIONS[0],
    });
    expect(trip.outfits).toHaveLength(4);
    expect(trip.garmentIds.length).toBeLessThan(trip.outfits.flat().length);
    expect(trip.essentials).toContain('Ombrello');
  });
});

describe('planTrip in detail', () => {
  it('gives a clean top every day while there are enough, and essentials that fit the trip', () => {
    const garments = [...wardrobeFixture(1), garment('swim', 'swimwear')];
    const trip = (days: number) => planTrip({
      garments, wearLog: [], startDay: '2026-07-10', days, season: 'summer', temperature: 30, rain: false, occasion: OCCASIONS[0],
    });
    const tops = trip(6).outfits.map((ids) => ids.find((id) => ['base', 'full'].includes(GARMENT_INFO[garments.find((g) => g.id === id)!.type].layer)));
    expect(new Set(tops).size).toBe(6);
    expect(trip(6).essentials).toContain('Costume');
    expect(trip(1).essentials).not.toContain('Pigiama');
  });
});

describe('wardrobeInsights', () => {
  it('does not call an off-season garment forgotten', () => {
    const garments = [garment('coat', 'coat'), garment('shorts', 'shorts')];
    const forgotten = (today: string) => wardrobeInsights(garments, [], today).forgotten.map((item) => item.id);
    expect(forgotten('2026-07-20')).toEqual(['shorts']);
    expect(forgotten('2026-12-22')).toEqual(['coat']);
  });

  it('computes cost per wear and forgotten garments', () => {
    const garments = [garment('a', 'tshirt', { price: 30 }), garment('b', 'jeans', { price: 80 })];
    const log = ['2026-12-01', '2026-12-10', '2026-12-20'].map((date) => ({ id: date, date, garmentIds: ['a'], outfitId: null }));
    const insights = wardrobeInsights(garments, log, '2026-12-22');
    expect(insights.value).toBe(110);
    expect(insights.activeShare).toBe(0.5);
    expect(insights.bestValue[0].costPerWear).toBe(10);
    expect(insights.forgotten.map((item) => item.id)).toEqual(['b']);
  });
});
