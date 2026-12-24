import { useState } from 'react';
import { View } from 'react-native';

import { FORMALITY_LABELS, GARMENT_INFO, PATTERN_LABELS, SEASON_LABELS, WARMTH_LABELS } from '@/domain/catalog';
import { COLOR_SWATCHES, colorName } from '@/domain/color';
import { GARMENT_TYPES, PATTERNS, SEASONS, type Garment, type GarmentType, type Season } from '@/domain/types';
import { glyphAspect } from '@/ui/garment-art';
import { Button, Chip, ChipRow, Field, Input, Options } from '@/ui/kit';

interface Props {
  value: Garment;
  onChange: (garment: Garment) => void;
}

const levels = (labels: string[]) => labels.map((label, index) => ({ value: index + 1, label }));

/** Name suggested from type and colour, kept in step until the user writes their own. */
export const suggestedName = (type: GarmentType, color: string): string =>
  `${GARMENT_INFO[type].label} ${colorName(color).toLowerCase()}`;

/** Changing type also resets what usually depends on it. */
export function withType(garment: Garment, type: GarmentType): Garment {
  const info = GARMENT_INFO[type];
  const automatic = garment.name === '' || garment.name === suggestedName(garment.type, garment.color);
  return {
    ...garment, type, warmth: info.warmth, formality: info.formality, seasons: info.seasons,
    name: automatic ? suggestedName(type, garment.color) : garment.name,
    imageAspect: garment.image ? garment.imageAspect : glyphAspect(type),
  };
}

export function GarmentForm({ value, onChange }: Props) {
  const [more, setMore] = useState(false);
  const set = (change: Partial<Garment>) => onChange({ ...value, ...change });
  const setColor = (color: string) => set({
    color, name: value.name === suggestedName(value.type, value.color) ? suggestedName(value.type, color) : value.name,
  });
  const toggleSeason = (season: Season) => set({
    seasons: value.seasons.includes(season) ? value.seasons.filter((item) => item !== season) : [...value.seasons, season],
  });

  return (
    <View>
      <Options label="Che capo è" value={value.type} onChange={(type) => onChange(withType(value, type))}
        options={GARMENT_TYPES.map((type) => ({ value: type, label: GARMENT_INFO[type].label }))} />
      <Input label="Nome" value={value.name} onChangeText={(name) => set({ name })} placeholder="Camicia azzurra" />
      <Field label={`Colore: ${colorName(value.color).toLowerCase()}`}>
        <ChipRow>
          {COLOR_SWATCHES.map((swatch) => (
            <Chip key={swatch.hex} label={swatch.name} swatch={swatch.hex} selected={colorName(value.color) === swatch.name} onPress={() => setColor(swatch.hex)} />
          ))}
        </ChipRow>
      </Field>
      <Options label="Stagioni" value={value.seasons} onChange={toggleSeason}
        options={SEASONS.map((season) => ({ value: season, label: SEASON_LABELS[season] }))} />
      <Options label="Quanto tiene caldo" value={value.warmth} onChange={(warmth) => set({ warmth })} options={levels(WARMTH_LABELS)} />
      <Options label="Quanto è elegante" value={value.formality} onChange={(formality) => set({ formality })} options={levels(FORMALITY_LABELS)} />
      {more ? (
        <>
          <Options label="Fantasia" value={value.pattern} onChange={(pattern) => set({ pattern })}
            options={PATTERNS.map((pattern) => ({ value: pattern, label: PATTERN_LABELS[pattern] }))} />
          <Options label="Pioggia" value={value.waterproof ? 1 : 0} onChange={(choice) => set({ waterproof: choice === 1 })}
            options={[{ value: 0, label: 'Non impermeabile' }, { value: 1, label: 'Impermeabile' }]} />
          <Input label="Marca" value={value.brand} onChangeText={(brand) => set({ brand })} />
          <Input label="Taglia" value={value.size} onChangeText={(size) => set({ size })} />
          <Input label="Tessuto" value={value.fabric} onChangeText={(fabric) => set({ fabric })} placeholder="Cotone, lana…" />
          <PriceInput value={value.price} onChange={(price) => set({ price })} />
          <Input label="Note" value={value.notes} onChangeText={(notes) => set({ notes })} multiline />
        </>
      ) : (
        <Button kind="quiet" label="Aggiungi marca, taglia, prezzo e note" onPress={() => setMore(true)} />
      )}
    </View>
  );
}

function PriceInput({ value, onChange }: { value: number | null; onChange: (price: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value).replace('.', ','));
  return (
    <Input label="Prezzo in euro" value={text} keyboardType="decimal-pad" onChangeText={(next) => {
      setText(next);
      const price = Number.parseFloat(next.replace(',', '.'));
      onChange(Number.isFinite(price) && price >= 0 ? price : null);
    }} />
  );
}
