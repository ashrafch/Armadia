import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Children, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showMessage } from './dialogs';
import { Icon, type IconName } from './icon';
import { colors, fonts, HIT, MAX_WIDTH, radius, space, TAB_BAR } from './theme';

// Major third scale from a 16 point body: 13, 16, 20, 25, 31, 39.
const VARIANTS = StyleSheet.create({
  hero: { fontFamily: fonts.displayBold, fontSize: 39, lineHeight: 42, letterSpacing: -1.2, color: colors.text },
  title: { fontFamily: fonts.displayBold, fontSize: 31, lineHeight: 35, letterSpacing: -0.8, color: colors.text },
  heading: { fontFamily: fonts.display, fontSize: 25, lineHeight: 30, letterSpacing: -0.5, color: colors.text },
  cardTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, letterSpacing: -0.3, color: colors.text },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.text },
  strong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.textSoft },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colors.textSoft },
});

const HEADINGS = ['hero', 'title', 'heading'];

interface TypeProps extends TextProps {
  variant?: keyof typeof VARIANTS;
  color?: string;
}

export function Type({ variant = 'body', color, style, ...props }: TypeProps) {
  return (
    <Text
      accessibilityRole={HEADINGS.includes(variant) ? 'header' : undefined}
      maxFontSizeMultiplier={1.6}
      {...props}
      style={[VARIANTS[variant], color ? { color } : null, style]}
    />
  );
}

export function tap() {
  if (Platform.OS !== 'web') void Haptics.selectionAsync();
}

/** May return a promise: the control stays locked until it settles, so a double tap runs once. */
export type Action = () => void | Promise<unknown>;

export function useAction(action: Action | undefined): [pending: boolean, run: () => void] {
  const [pending, setPending] = useState(false);
  // State only changes on the next render; the ref stops a second tap in the same frame.
  const locked = useRef(false);
  const run = () => {
    if (locked.current || !action) return;
    tap();
    const result = action();
    if (!(result instanceof Promise)) return;
    locked.current = true;
    setPending(true);
    result
      .catch((error: unknown) => {
        console.error('Action failed', error);
        showMessage('Operazione non riuscita', 'Le modifiche non sono state salvate. Riprova.');
      })
      .finally(() => {
        locked.current = false;
        setPending(false);
      });
  };
  return [pending, run];
}

interface HeaderProps {
  title: string;
  subtitle?: string;
  /** Shows a back button; tabs leave it out. */
  back?: boolean;
  /** Smaller title for screens above the tabs that have no back button. */
  inner?: boolean;
  action?: ReactNode;
}

export function Header({ title, subtitle, back = false, inner = back, action }: HeaderProps) {
  return (
    <View style={styles.header}>
      {back ? <IconButton icon="back" label="Indietro" onPress={goBack} /> : null}
      <View style={styles.headerText}>
        <Type variant={inner ? 'title' : 'hero'}>{title}</Type>
        {subtitle ? <Type variant="small" style={{ marginTop: 2 }}>{subtitle}</Type> : null}
      </View>
      {action}
    </View>
  );
}

interface ScreenProps extends HeaderProps {
  footer?: ReactNode;
  children: ReactNode;
}

/** Keeps the clock and the phone's icons readable when the page scrolls under them. */
export function StatusShade() {
  const { top } = useSafeAreaInsets();
  return <View pointerEvents="none" style={[styles.statusShade, { height: top }]} />;
}

export function Screen({ footer, children, ...header }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottom = footer ? space.xl : insets.bottom + (header.back ? space.xxl : TAB_BAR + space.l);
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.l, paddingBottom: bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Header {...header} />
        {children}
      </ScrollView>
      <StatusShade />
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + space.m }]}><View style={styles.footerInner}>{footer}</View></View> : null}
    </KeyboardAvoidingView>
  );
}

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

interface ButtonProps {
  label: string;
  onPress: Action;
  icon?: IconName;
  /** `light` and `ghost` sit on dark cards. */
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'light' | 'ghost';
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, icon, kind = 'primary', busy = false, disabled = false, style }: ButtonProps) {
  const ink = kind === 'primary' || kind === 'ghost' ? colors.paper : kind === 'danger' ? colors.berry : colors.plum;
  const [pending, run] = useAction(onPress);
  const inactive = busy || disabled || pending;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={run}
      style={({ pressed }) => [
        styles.button, kind === 'primary' && styles.buttonPrimary, kind === 'secondary' && styles.buttonSecondary, kind === 'light' && { backgroundColor: colors.paper },
        { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon ? <Icon name={icon} size={20} color={ink} /> : null}
      <Type variant="strong" color={ink} numberOfLines={1}>{label}</Type>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: Action;
  tone?: 'plain' | 'solid';
  active?: boolean;
}

export function IconButton({ icon, label, onPress, tone = 'plain', active = false }: IconButtonProps) {
  const [, run] = useAction(onPress);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={run}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: tone === 'solid' ? colors.plum : colors.paper }, pressed && { opacity: 0.6 }]}
    >
      <Icon name={icon} color={tone === 'solid' ? colors.paper : active ? colors.berry : colors.plum} filled={active} />
    </Pressable>
  );
}

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress: Action;
  swatch?: string;
}

export function Chip({ label, selected = false, onPress, swatch }: ChipProps) {
  const [, run] = useAction(onPress);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={4}
      onPress={run}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      {swatch ? <View style={[styles.swatch, { backgroundColor: swatch }]} /> : null}
      <Type variant="label" color={selected ? colors.paper : colors.text}>{label}</Type>
    </Pressable>
  );
}

export function ChipRow({ children, wrap = false }: { children: ReactNode; wrap?: boolean }) {
  if (wrap) return <View style={styles.chipWrap}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chipScroll} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

interface OptionsProps<T extends string | number> {
  label: string;
  options: { value: T; label: string }[];
  value: T | T[];
  onChange: (value: T) => void;
}

/** A labelled group of chips; pass an array as value for multiple choice. */
export function Options<T extends string | number>({ label, options, value, onChange }: OptionsProps<T>) {
  return (
    <Field label={label}>
      <ChipRow wrap>
        {options.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={Array.isArray(value) ? value.includes(option.value) : value === option.value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </ChipRow>
    </Field>
  );
}

interface SegmentsProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Switches between two or three views of the same content. */
export function Segments<T extends string>({ options, value, onChange }: SegmentsProps<T>) {
  return (
    <View accessibilityRole="tablist" style={styles.segments}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { tap(); onChange(option.value); }} style={[styles.segment, on && { backgroundColor: colors.plum }]}>
            <Type variant="label" color={on ? colors.paper : colors.text}>{option.label}</Type>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.s, marginBottom: space.l }}>
      <Type variant="label">{label}</Type>
      {children}
    </View>
  );
}

export function Input({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <Field label={label}>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.textSoft} {...props} style={[styles.input, props.multiline && { minHeight: 84, textAlignVertical: 'top' }]} />
    </Field>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ marginTop: space.xxl }}>
      <View style={styles.sectionHead}>
        <Type variant="heading" style={{ flex: 1 }}>{title}</Type>
        {action}
      </View>
      {children}
    </View>
  );
}

interface RowProps {
  title: string;
  detail?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: Action;
}

export function Row({ title, detail, leading, trailing, onPress }: RowProps) {
  const [, run] = useAction(onPress);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={run}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.haze }]}
    >
      {leading}
      <View style={{ flex: 1 }}>
        <Type variant="strong">{title}</Type>
        {detail ? <Type variant="small">{detail}</Type> : null}
      </View>
      {trailing ?? (onPress ? <Icon name="next" size={18} color={colors.textSoft} /> : null)}
    </Pressable>
  );
}

/** Rows on one sheet, with hairlines between them. */
export function List({ children }: { children: ReactNode }) {
  return (
    <View style={styles.list}>
      {Children.toArray(children).map((child, index) => (
        <View key={index} style={index > 0 ? styles.divider : null}>{child}</View>
      ))}
    </View>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' }) {
  const palette = {
    info: [colors.brassWash, colors.text], error: [colors.berryLight, colors.berry], success: [colors.mossLight, colors.moss],
  }[tone];
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: palette[0] }]}>
      <Type color={palette[1]} style={{ fontSize: 15 }}>{children}</Type>
    </View>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Type variant="heading">{title}</Type>
      <Type color={colors.textSoft} style={{ marginTop: space.xs, marginBottom: space.l }}>{text}</Type>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cotton },
  statusShade: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.cotton, opacity: 0.94 },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m, marginBottom: space.xl },
  headerText: { flex: 1, justifyContent: 'center', minHeight: HIT },
  footer: { backgroundColor: colors.paper, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.mist, paddingTop: space.m, paddingHorizontal: space.l },
  footerInner: { width: '100%', maxWidth: MAX_WIDTH - space.l * 2, alignSelf: 'center', gap: space.s },
  button: { minHeight: 54, borderRadius: radius.pill, paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  buttonPrimary: { backgroundColor: colors.plum },
  buttonSecondary: { backgroundColor: colors.plumWash },
  iconButton: { width: HIT, height: HIT, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.paper, flexDirection: 'row', alignItems: 'center', gap: 7 },
  segments: { flexDirection: 'row', backgroundColor: colors.paper, borderRadius: radius.pill, padding: space.xs, marginBottom: space.l },
  segment: { flex: 1, minHeight: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: colors.plum },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chipScroll: { gap: space.s, paddingHorizontal: space.l },
  bleed: { marginHorizontal: -space.l, flexGrow: 0 },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.mist },
  input: { minHeight: 52, borderRadius: radius.m, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.mist, paddingHorizontal: space.l, paddingVertical: 11, fontFamily: fonts.body, fontSize: 16, color: colors.text },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: space.m, gap: space.s },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m, paddingHorizontal: space.l },
  list: { backgroundColor: colors.paper, borderRadius: radius.l, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.mist },
  notice: { borderRadius: radius.m, padding: space.l, marginBottom: space.l },
  empty: { backgroundColor: colors.paper, borderRadius: radius.l, padding: space.xl },
});
