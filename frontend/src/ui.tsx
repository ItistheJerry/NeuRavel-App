import React from "react";
import { Pressable, Text, View, StyleSheet, ViewStyle, TextStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { useTheme } from "./theme";

// Brutalist card with thin neon border (dark) or black outline (light)
export function NeonCard({
  children,
  style,
  glow = "brand",
  testID,
}: {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  glow?: "brand" | "secondary" | "tertiary" | "none";
  testID?: string;
}) {
  const { t } = useTheme();
  const color =
    glow === "secondary" ? t.brandSecondary :
    glow === "tertiary" ? t.brandTertiary :
    glow === "none" ? t.divider : t.brand;
  const shadow = t.isDark && glow !== "none"
    ? {
        shadowColor: color,
        shadowOpacity: 0.55,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 0 },
        elevation: 4,
      }
    : {};
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: t.bgAlt,
          borderColor: t.isDark ? color : t.border,
          borderWidth: 1,
          borderRadius: 2,
          padding: 16,
        },
        shadow as any,
        style as any,
      ]}
    >
      {children}
    </View>
  );
}

export function NeonButton({
  title,
  onPress,
  variant = "primary",
  disabled,
  testID,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
  testID?: string;
  style?: ViewStyle;
}) {
  const { t } = useTheme();
  const bg =
    variant === "primary" ? (t.isDark ? t.brand : t.text) :
    variant === "secondary" ? "transparent" : "transparent";
  const fg =
    variant === "primary" ? (t.isDark ? "#0F172A" : t.bg) :
    variant === "secondary" ? t.text : t.text;
  const border =
    variant === "primary" ? (t.isDark ? t.brand : t.text) :
    variant === "secondary" ? (t.isDark ? t.brandSecondary : t.text) :
    "transparent";
  const handle = () => {
    if (disabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };
  return (
    <Pressable
      testID={testID}
      onPress={handle}
      disabled={disabled}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderColor: border,
          borderWidth: variant === "ghost" ? 0 : 1,
          borderRadius: 2,
          paddingVertical: 14,
          paddingHorizontal: 18,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
          minHeight: 48,
          shadowColor: t.isDark ? border : "transparent",
          shadowOpacity: t.isDark && variant !== "ghost" ? 0.5 : 0,
          shadowRadius: 6,
        },
        style,
      ]}
    >
      <Text
        style={{
          color: fg,
          fontWeight: t.isDark ? "700" : "400",
          letterSpacing: 1,
          fontSize: 13,
          textTransform: "uppercase",
          fontFamily: t.fontFamily,
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function NRText({
  children,
  style,
  size = "base",
  mute,
  bold,
  testID,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: TextStyle | TextStyle[];
  size?: "sm" | "base" | "lg" | "xl" | "2xl" | "3xl";
  mute?: boolean;
  bold?: boolean;
  testID?: string;
  numberOfLines?: number;
}) {
  const { t } = useTheme();
  const sizes = { sm: 12, base: 14, lg: 16, xl: 20, "2xl": 24, "3xl": 32 } as const;
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      style={[
        {
          color: mute ? t.textMute : t.text,
          fontSize: sizes[size],
          fontFamily: t.fontFamily,
          fontWeight: bold ? "700" : "400",
        },
        style as any,
      ]}
    >
      {children}
    </Text>
  );
}

export function Divider() {
  const { t } = useTheme();
  return <View style={{ height: 1, backgroundColor: t.divider, marginVertical: 12 }} />;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16 },
  row: { flexDirection: "row", alignItems: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
