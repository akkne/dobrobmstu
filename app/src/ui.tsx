import { createContext, useContext, type ReactNode } from "react";
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type TextInputProps, type ViewStyle,
} from "react-native";
import { ChevronRight, type LucideIcon } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { errorText, useSettings, type Action, type Resource } from "./state";

const light = {
  canvas: "#F5F8FD", glass: "rgba(255,255,255,.80)", dock: "rgba(255,255,255,.82)",
  edge: "rgba(186,206,235,.60)", inset: "rgba(241,246,253,.92)", ink: "#0F172A",
  muted: "#5B677A", accent: "#0558CC", cta: "#0B74FF", selected: "#E3EEFF",
  glow: "rgba(166,204,255,.55)", danger: "#8F2639", warning: "#9A5B00", dark: false,
};
const dark = {
  canvas: "#070C18", glass: "rgba(23,34,58,.88)", dock: "rgba(20,30,52,.88)",
  edge: "rgba(148,180,235,.22)", inset: "rgba(10,16,30,.74)", ink: "#F1F5F9",
  muted: "#94A3B8", accent: "#8EC0FF", cta: "#1B72F5", selected: "rgba(59,142,255,.18)",
  glow: "rgba(28,100,242,.23)", danger: "#FFACB9", warning: "#FCD34D", dark: true,
};
export const palettes = { light, dark };
export const PaletteContext = createContext(light);
export const usePalette = () => useContext(PaletteContext);

export function Label({ children, kind = "body" }: { children: ReactNode; kind?: "body" | "muted" | "accent" | "warning" | "danger" | "title" | "heading" | "metric" }) {
  const p = usePalette();
  const color = kind === "muted" ? p.muted : kind === "accent" ? p.accent
    : kind === "warning" ? p.warning : kind === "danger" ? p.danger : p.ink;
  return <Text accessibilityRole={kind === "title" || kind === "heading" ? "header" : undefined}
    style={[styles[kind], { color }]}>{children}</Text>;
}

export function Page({ children, scrollRef, onScroll, onContentSizeChange }: {
  children: ReactNode; scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>; onScroll?: React.ComponentProps<typeof ScrollView>["onScroll"]; onContentSizeChange?: () => void;
}) {
  return <ScrollView ref={scrollRef} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
    onScroll={onScroll} onContentSizeChange={onContentSizeChange} contentContainerStyle={styles.page}>{children}</ScrollView>;
}

export function Card({ children, title, icon: Icon }: { children: ReactNode; title?: string; icon?: LucideIcon }) {
  const p = usePalette();
  return <View style={[styles.card, { backgroundColor: p.glass, borderColor: p.edge }]}>
    {title && <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {Icon && <View style={{ borderRadius: 12, padding: 8, backgroundColor: p.selected }}>
        <Icon size={18} color={p.accent} accessible={false} />
      </View>}
      <View style={{ flex: 1 }}><Label kind="heading">{title}</Label></View>
    </View>}
    {children}
  </View>;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Button({ label, onPress, primary, disabled, selected, role = "button", icon: Icon, iconOnly, variant }: {
  label: string; onPress: () => void; primary?: boolean; disabled?: boolean; selected?: boolean; role?: "button" | "radio";
  icon?: LucideIcon; iconOnly?: boolean; variant?: "plain" | "danger";
}) {
  const p = usePalette();
  const cta = p.dark ? "#1B67E4" : "#065CD5";
  const segment = selected !== undefined || role === "radio";
  const plain = variant === "plain";
  const danger = variant === "danger";
  const color = primary ? "#FFFFFF" : danger ? p.danger : selected || plain ? p.accent : p.ink;
  const surface = p.dark ? "#212E49" : "#FFFFFF";
  const edge = p.dark ? "#344663" : "#DCE7F5";
  return <Pressable accessibilityRole={role} accessibilityLabel={label}
    accessibilityState={role === "radio" ? { disabled, checked: selected } : { disabled, selected }}
    onPress={onPress} disabled={disabled}
    style={({ pressed }) => [styles.button, primary && !iconOnly && styles.primaryButton, iconOnly && styles.squareButton, {
      backgroundColor: primary ? cta : plain ? "transparent" : pressed || selected ? p.selected : segment ? p.inset : surface,
      borderColor: plain ? "transparent" : primary ? cta : danger ? p.danger : selected ? p.accent : edge,
      opacity: disabled ? 0.45 : primary && pressed ? 0.82 : 1,
      transform: [{ scale: pressed ? 0.98 : 1 }],
    }]}>
    {primary && <LinearGradient colors={["rgba(255,255,255,.16)", "rgba(255,255,255,0)"]}
      pointerEvents="none" style={StyleSheet.absoluteFill} />}
    {Icon && <Icon size={iconOnly ? 19 : 16} strokeWidth={2} color={color} accessible={false} importantForAccessibility="no" />}
    {!iconOnly && <Text style={[styles.buttonLabel, { color, fontSize: primary ? 15 : 14 }]}>{label}</Text>}
  </Pressable>;
}

export function Entry({ title, detail, onPress, right }: {
  title: string; detail?: string | null; onPress?: () => void; right?: string;
}) {
  const p = usePalette();
  return <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress}
    style={({ pressed }) => [styles.entry, { borderColor: p.edge, backgroundColor: pressed ? p.selected : undefined }]}>
    <View style={{ flex: 1, gap: 3 }}>
      <Label>{title}</Label>
      {!!detail && <Label kind="muted">{detail}</Label>}
    </View>
    {!!right && <Label kind="accent">{right}</Label>}
    {!!onPress && <ChevronRight size={17} color={p.muted} importantForAccessibility="no" />}
  </Pressable>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const p = usePalette();
  return <View style={styles.field}>
    <Label kind="muted">{label}</Label>
    <TextInput accessibilityLabel={label} placeholderTextColor={p.muted}
      autoCorrect={false} {...props} style={[
        styles.input, { backgroundColor: p.inset, color: p.ink, borderColor: p.edge },
        props.multiline && { minHeight: 88, textAlignVertical: "top" },
      ]} />
  </View>;
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const p = usePalette();
  return <Row style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
    <View style={{ flex: 1 }}><Label>{label}</Label></View>
    <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: p.cta }} />
  </Row>;
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useSettings();
  const p = usePalette();
  return <View style={{ gap: 8 }}>
    <Text accessibilityRole="alert" style={{ color: p.danger, fontSize: 14 }}>{errorText(error, t)}</Text>
    {retry && <Row><Button label={t("Повторить", "Retry")} onPress={retry} /></Row>}
  </View>;
}

export function ActionState({ action }: { action: Action }) {
  const p = usePalette();
  return <>{action.busy && <ActivityIndicator color={p.cta} />}
    {action.error != null && <ErrorState error={action.error} />}</>;
}

export function Data<T>({ resource, children, empty }: {
  resource: Resource<T>; children: (data: T) => ReactNode; empty?: string;
}) {
  const { t } = useSettings();
  const p = usePalette();
  return <>
    {resource.loading && <ActivityIndicator color={p.cta} accessibilityLabel={t("Загрузка", "Loading")} />}
    {resource.error != null && <ErrorState error={resource.error} retry={resource.retry} />}
    {resource.data !== undefined && (Array.isArray(resource.data) && !resource.data.length
      ? <Label kind="muted">{empty ?? t("Пока ничего нет", "Nothing here yet")}</Label>
      : children(resource.data))}
  </>;
}

export function useConfirm() {
  const { t } = useSettings();
  return (title: string, run: () => void) => Alert.alert(title, undefined, [
    { text: t("Назад", "Go back"), style: "cancel" },
    { text: t("Подтвердить", "Confirm"), onPress: run },
  ]);
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 16, paddingBottom: 26, gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  card: { padding: 15, borderRadius: 24, borderWidth: 1, gap: 10, overflow: "hidden" },
  button: {
    minHeight: 44, maxWidth: "100%", paddingHorizontal: 15, paddingVertical: 9, borderWidth: 1, borderRadius: 22,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, overflow: "hidden",
  },
  primaryButton: { minHeight: 46, borderRadius: 24, paddingHorizontal: 18 },
  squareButton: { width: 44, paddingHorizontal: 0, borderRadius: 12 },
  buttonLabel: { flexShrink: 1, fontWeight: "600", textAlign: "center", lineHeight: 20 },
  entry: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  field: { gap: 5 },
  input: { paddingHorizontal: 12, paddingVertical: 9, minHeight: 46, borderWidth: 1, borderRadius: 14, fontSize: 16 },
  title: { fontSize: 30, lineHeight: 35, fontWeight: "700", letterSpacing: -1.05 },
  heading: { fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  body: { fontSize: 15, lineHeight: 21, fontVariant: ["tabular-nums"] },
  muted: { fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  accent: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  warning: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  danger: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  metric: { fontSize: 29, fontWeight: "700", fontVariant: ["tabular-nums"], letterSpacing: -0.9 },
});
