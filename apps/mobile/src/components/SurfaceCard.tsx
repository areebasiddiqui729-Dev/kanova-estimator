import type { Access, Height, QuoteLine, Soiling } from '@kanova/pricing';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useReadyBusiness } from '../lib/business';
import type { DraftSurface } from '../lib/draft';
import { hours, money, moneyRange, typeName } from '../lib/format';
import { colors, space } from '../lib/theme';
import { Card, Chip, Stepper, text } from './ui';

const SOILING: { value: Soiling; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'heavy', label: 'Heavy' },
];
const HEIGHT: { value: Height; label: string }[] = [
  { value: 'ground', label: 'Ground' },
  { value: 'ladder', label: 'Ladder' },
  { value: 'high_access', label: 'High access' },
];
const ACCESS: { value: Access; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'restricted', label: 'Restricted' },
  { value: 'difficult', label: 'Difficult' },
];

/** One row of chips for a level the AI estimated; the user's pick replaces it. */
function LevelPicker<T extends string>({
  label,
  options,
  value,
  aiValue,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  aiValue: T | undefined;
  onChange: (v: T) => void;
}) {
  const aiLabel = options.find((o) => o.value === aiValue)?.label;
  return (
    <View style={styles.level}>
      <Text style={text.body}>
        {label}
        {aiLabel && aiValue !== value && <Text style={text.muted}>  (AI said {aiLabel.toLowerCase()})</Text>}
      </Text>
      <View style={styles.levelChips}>
        {options.map((o) => (
          <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
        ))}
      </View>
    </View>
  );
}

export function SurfaceCard({
  surface,
  line,
  onChange,
  onRemove,
}: {
  surface: DraftSurface;
  line: QuoteLine | undefined;
  onChange: (s: DraftSurface) => void;
  onRemove: () => void;
}) {
  const { card, catalogue } = useReadyBusiness();
  const service = card.services[surface.type];
  const twoSided = service?.twoSided ?? false;
  const perUnit = service?.pricing === 'per_unit';
  const [areaText, setAreaText] = useState(String(surface.areaM2));

  function changeType(type: string) {
    const next = card.services[type];
    onChange({
      ...surface,
      type,
      ...(next?.pricing === 'per_unit' && surface.unitCount === undefined && { unitCount: 1 }),
      ...(!next?.twoSided && { sides: 1 }),
    });
  }

  function changeArea(value: string) {
    setAreaText(value);
    const n = Number(value.replace(',', '.'));
    // A typed figure is the user's measurement, so it replaces the AI's range.
    if (n > 0) onChange({ ...surface, areaM2: n, areaRangeM2: undefined });
  }

  const ai = surface.ai;

  return (
    <Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {catalogue.map((c) => (
          <Chip key={c.type} label={typeName(c.type)} selected={c.type === surface.type} onPress={() => changeType(c.type)} />
        ))}
      </ScrollView>

      {ai && (
        <Text style={text.muted}>
          AI: {ai.description} · {Math.round(ai.confidence * 100)}% sure
          {ai.source === 'description'
            ? ' · from your description'
            : ai.referenceUsed !== undefined &&
              ` · sized from ${ai.referenceUsed ? 'the A4 sheet or card' : 'scale cues'}${ai.source === 'both' ? ' and your description' : ''}`}
        </Text>
      )}

      {perUnit && service.pricing === 'per_unit' ? (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={text.body}>{typeName(service.unitName)}s (one side)</Text>
            {ai?.unitRange && ai.unitRange[0] !== ai.unitRange[1] && (
              <Text style={text.muted}>
                AI counted {ai.unitCount}, could be {ai.unitRange[0]}–{ai.unitRange[1]}
              </Text>
            )}
          </View>
          <Stepper
            value={surface.unitCount ?? 1}
            onChange={(n) => onChange({ ...surface, unitCount: n, unitRange: undefined })}
          />
        </View>
      ) : (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={text.body}>Area (m²)</Text>
            {surface.areaRangeM2 && (
              <Text style={text.muted}>
                AI range {surface.areaRangeM2[0]}–{surface.areaRangeM2[1]} m²
              </Text>
            )}
          </View>
          <TextInput
            value={areaText}
            onChangeText={changeArea}
            keyboardType="decimal-pad"
            style={styles.input}
            accessibilityLabel="Area in square metres"
          />
        </View>
      )}

      {twoSided && (
        <View style={styles.row}>
          <Text style={[text.body, styles.grow]}>Both sides (inside + outside)</Text>
          <Switch
            value={surface.sides === 2}
            onValueChange={(on) => onChange({ ...surface, sides: on ? 2 : 1 })}
            trackColor={{ true: colors.primary }}
          />
        </View>
      )}

      <LevelPicker
        label="How dirty"
        options={SOILING}
        value={surface.soiling}
        aiValue={ai?.soiling}
        onChange={(soiling) => onChange({ ...surface, soiling })}
      />
      <LevelPicker
        label="Height"
        options={HEIGHT}
        value={surface.height ?? 'ground'}
        aiValue={ai?.height}
        onChange={(height) => onChange({ ...surface, height })}
      />
      <LevelPicker
        label="Access"
        options={ACCESS}
        value={surface.access ?? 'easy'}
        aiValue={ai?.access}
        onChange={(access) => onChange({ ...surface, access })}
      />
      {line && line.hours.expected > 0 && (
        <Text style={text.muted}>
          Time: about {hours(line.hours.expected)}
          {line.hours.low !== line.hours.high && ` (${hours(line.hours.low)}–${hours(line.hours.high)})`}
        </Text>
      )}
      {service && service.pricing !== 'hourly' && !card.applyMultipliersToFixedPrices && (
        <Text style={text.muted}>
          These change the time estimate only. To charge more for dirty or hard-to-reach surfaces, turn it on in Settings.
        </Text>
      )}

      <View style={[styles.row, styles.footer]}>
        <Pressable onPress={onRemove} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.remove}>Remove</Text>
        </Pressable>
        <Text style={text.title}>
          {line ? moneyRange(line.pricing === 'hourly' ? line.labourCost : line.fixedPrice) : money(0)}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  level: { gap: space.xs },
  levelChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    minWidth: 80,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 16,
    textAlign: 'right',
    color: colors.text,
  },
  footer: { justifyContent: 'space-between', marginTop: space.xs },
  remove: { color: colors.danger, fontSize: 14 },
});
