import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showMessage } from './dialogs';
import { Icon, type IconName } from './icon';
import { colors, fonts, HIT, MAX_WIDTH, radius, space } from './theme';

const VARIANTS = StyleSheet.create({
  title: { fontFamily: fonts.displayBold, fontSize: 32, lineHeight: 36, letterSpacing: -0.6, color: colors.text },
  heading: { fontFamily: fonts.display, fontSize: 21, lineHeight: 26, letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.text },
  strong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.textSoft },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colors.textSoft },
});

interface TypeProps extends TextProps {
  variant?: keyof typeof VARIANTS;
  color?: string;
}

export function Type({ variant = 'body', color, style, ...props }: TypeProps) {
  const heading = variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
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

function useAction(action: Action | undefined): [pending: boolean, run: () => void] {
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

interface ScreenProps {
  title: string;
  subtitle?: string;
  /** Shows a back button; tabs leave it out. */
  back?: boolean;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function Screen({ title, subtitle, back = false, action, footer, children }: ScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.l, paddingBottom: footer ? space.xl : insets.bottom + space.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          {back ? <IconButton icon="back" label="Indietro" onPress={goBack} /> : null}
          <View style={styles.headerText}>
            <Type variant="title">{title}</Type>
            {subtitle ? <Type variant="small" style={{ marginTop: 2 }}>{subtitle}</Type> : null}
          </View>
          {action}
        </View>
        {children}
      </ScrollView>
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
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger';
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, icon, kind = 'primary', busy = false, disabled = false, style }: ButtonProps) {
  const ink = kind === 'primary' ? colors.paper : kind === 'danger' ? colors.berry : colors.plum;
  const [pending, run] = useAction(onPress);
  const inactive = busy || disabled || pending;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={run}
      style={({ pressed }) => [
        styles.button, kind === 'primary' && styles.buttonPrimary, kind === 'secondary' && styles.buttonSecondary,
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
      style={({ pressed }) => [styles.iconButton, tone === 'solid' && { backgroundColor: colors.plum }, pressed && { opacity: 0.6 }]}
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
    <View style={{ marginTop: space.xl }}>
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

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' }) {
  const palette = {
    info: [colors.brassLight, colors.text], error: [colors.berryLight, colors.berry], success: [colors.mossLight, colors.moss],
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
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s, marginBottom: space.l },
  headerText: { flex: 1, paddingTop: 6 },
  footer: { backgroundColor: colors.paper, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.mist, paddingTop: space.m, paddingHorizontal: space.l },
  footerInner: { width: '100%', maxWidth: MAX_WIDTH - space.l * 2, alignSelf: 'center', gap: space.s },
  button: { minHeight: HIT, borderRadius: radius.m, paddingHorizontal: space.l, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  buttonPrimary: { backgroundColor: colors.plum },
  buttonSecondary: { borderWidth: 1.5, borderColor: colors.plum },
  iconButton: { width: HIT, height: HIT, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.paper, flexDirection: 'row', alignItems: 'center', gap: 7 },
  chipSelected: { backgroundColor: colors.plum },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chipScroll: { gap: space.s, paddingHorizontal: space.l },
  bleed: { marginHorizontal: -space.l, flexGrow: 0 },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.mist },
  input: { minHeight: HIT, borderRadius: radius.s, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.mist, paddingHorizontal: space.m, paddingVertical: 11, fontFamily: fonts.body, fontSize: 16, color: colors.text },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: space.m, gap: space.s },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.mist },
  notice: { borderRadius: radius.s, padding: space.m, marginBottom: space.l },
  empty: { paddingVertical: space.xl },
});
