import React, { useEffect, useState, useCallback } from "react";
import { View, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/src/theme";
import { api } from "@/src/api";
import { NeonCard, NRText, NeonButton, Divider } from "@/src/ui";

type Mode = "train" | "flight" | "cab" | "lounge" | "pass";
interface CatalogItem {
  id: string;
  mode: Mode;
  name: string;
  origin?: string;
  destination?: string;
  depart_at?: string;
  duration?: string;
  price: number;
  occupancy?: number;
  tier_label?: string;
  perks?: string[];
  platform?: string;
  class?: string;
  code?: string;
}

const MODES: { k: Mode; label: string; icon: any }[] = [
  { k: "train", label: "TRAINS", icon: "navigation" },
  { k: "flight", label: "FLIGHTS", icon: "send" },
  { k: "cab", label: "CABS", icon: "truck" },
  { k: "lounge", label: "LOUNGES", icon: "coffee" },
  { k: "pass", label: "PASSES", icon: "credit-card" },
];

export default function Book() {
  const { t } = useTheme();
  const params = useLocalSearchParams<{ mode?: string }>();
  const initial = (params.mode as Mode) || "train";
  const [mode, setMode] = useState<Mode>(initial);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [holdSec, setHoldSec] = useState<number>(0);
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [feedback, setFeedback] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    setItems([]);
    try {
      const data = await api<CatalogItem[]>(`/catalog/${mode}`, { auth: false });
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => { load(); }, [load]);

  // Hold timer
  useEffect(() => {
    if (!bookingId || holdSec <= 0) return;
    const id = setInterval(() => setHoldSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [bookingId, holdSec]);

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const book = async (item: CatalogItem) => {
    setSelected(item);
    setFeedback("");
    try {
      const b = await api<any>("/bookings", { method: "POST", body: { mode, item_id: item.id, passengers: 1 } });
      setBookingId(b.id);
      setHoldSec(30 * 60);
      setFeedback(`HOLD · ${b.qr_code} · +${b.credits_earned} CR earned`);
    } catch (e: any) {
      setFeedback(e?.message || "Booking failed");
    }
  };

  const confirm = async () => {
    if (!bookingId) return;
    try {
      await api(`/bookings/${bookingId}/confirm`, { method: "POST" });
      setFeedback("CONFIRMED · See your QR in Hub / Rewards");
      setBookingId(null);
      setHoldSec(0);
    } catch (e: any) { setFeedback(e?.message || "Failed"); }
  };

  const cancel = async () => {
    if (!bookingId) return;
    try {
      const r = await api<any>(`/bookings/${bookingId}/cancel`, { method: "POST" });
      setFeedback(`CANCELLED · ${r.refund_credits} CR refunded (50%)`);
      setBookingId(null);
      setHoldSec(0);
    } catch (e: any) { setFeedback(e?.message || "Failed"); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top"]}>
      {/* Sticky chip row */}
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, backgroundColor: t.bg }}>
        <NRText size="sm" mute style={{ letterSpacing: 2, marginBottom: 4 }}>RAIL_CORE · BOOKING</NRText>
        <NRText size="2xl" bold>Select Mode</NRText>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 56, flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: "center", paddingVertical: 10 }}
      >
        {MODES.map((m) => {
          const active = m.k === mode;
          return (
            <Pressable
              key={m.k}
              testID={`mode-chip-${m.k}`}
              onPress={() => setMode(m.k)}
              style={{
                paddingHorizontal: 14,
                height: 36,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderWidth: 1,
                borderColor: active ? t.brand : t.divider,
                backgroundColor: active ? (t.isDark ? t.brand : t.text) : "transparent",
                borderRadius: 2,
                flexShrink: 0,
              }}
            >
              <Feather name={m.icon} size={12} color={active ? (t.isDark ? "#0F172A" : t.bg) : t.textMute} />
              <NRText size="sm" bold style={{ color: active ? (t.isDark ? "#0F172A" : t.bg) : t.text, letterSpacing: 1 }}>{m.label}</NRText>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        {/* Hold timer if active */}
        {bookingId && (
          <NeonCard glow="secondary" style={{ marginBottom: 16 }} testID="hold-timer-card">
            <NRText size="sm" mute style={{ letterSpacing: 2 }}>30-MIN HOLD ACTIVE</NRText>
            <NRText size="3xl" bold style={{ color: t.brandSecondary, marginTop: 4 }}>{fmt(holdSec)}</NRText>
            <NRText size="sm" mute style={{ marginTop: 4 }}>Confirm or cancel before expiry. 50% credit refund on cancel.</NRText>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <NeonButton testID="confirm-booking-button" title="CONFIRM" onPress={confirm} />
              </View>
              <View style={{ flex: 1 }}>
                <NeonButton testID="cancel-booking-button" title="CANCEL · 50% REFUND" onPress={cancel} variant="secondary" />
              </View>
            </View>
          </NeonCard>
        )}

        {!!feedback && (
          <View testID="book-feedback" style={{ padding: 12, borderWidth: 1, borderColor: t.brand, marginBottom: 12 }}>
            <NRText size="sm" style={{ color: t.brand, letterSpacing: 1 }}>{feedback}</NRText>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={t.brand} style={{ marginTop: 24 }} />
        ) : items.length === 0 ? (
          <NRText mute>No inventory available.</NRText>
        ) : (
          items.map((item) => (
            <NeonCard key={item.id} glow={mode === "lounge" ? "secondary" : mode === "flight" ? "tertiary" : "brand"} style={{ marginBottom: 12 }} testID={`catalog-item-${item.id}`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <NRText size="lg" bold>{item.name}</NRText>
                  {item.tier_label && (
                    <View style={{ alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: t.brandSecondary, marginTop: 4 }}>
                      <NRText size="sm" style={{ color: t.brandSecondary, letterSpacing: 1 }}>{item.tier_label}</NRText>
                    </View>
                  )}
                  {(item.origin || item.destination) && (
                    <NRText size="sm" mute style={{ marginTop: 6 }}>
                      {item.origin} {item.destination ? `→ ${item.destination}` : ""}
                    </NRText>
                  )}
                  <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
                    {item.depart_at && <NRText size="sm" mute>⏱ {item.depart_at}</NRText>}
                    {item.duration && <NRText size="sm" mute>⏳ {item.duration}</NRText>}
                    {item.platform && <NRText size="sm" mute>📍 {item.platform}</NRText>}
                  </View>
                  {typeof item.occupancy === "number" && (
                    <View style={{ marginTop: 8 }}>
                      <View style={{ height: 4, backgroundColor: t.divider }}>
                        <View style={{ height: 4, width: `${item.occupancy}%`, backgroundColor: item.occupancy > 80 ? t.error : item.occupancy > 50 ? t.warning : t.success }} />
                      </View>
                      <NRText size="sm" mute style={{ marginTop: 4 }}>{item.occupancy}% OCCUPIED</NRText>
                    </View>
                  )}
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <NRText size="xl" bold style={{ color: t.brand }}>₹{item.price}</NRText>
                  <NRText size="sm" mute>+{Math.floor((item.price as number) / 10)} CR</NRText>
                </View>
              </View>
              <View style={{ marginTop: 12 }}>
                <NeonButton
                  testID={`book-button-${item.id}`}
                  title={bookingId ? "FINISH CURRENT HOLD FIRST" : "RESERVE · 30 MIN HOLD"}
                  onPress={() => book(item)}
                  disabled={!!bookingId}
                />
              </View>
            </NeonCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
