import React, { useEffect, useState, useCallback } from "react";
import { View, ScrollView, Pressable, RefreshControl, ActivityIndicator, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/src/theme";
import { useAuth } from "@/src/ctx";
import { api } from "@/src/api";
import { NeonCard, NRText, NeonButton, Divider } from "@/src/ui";

interface Reward { id: string; name: string; credits: number; icon: string; desc: string; }
interface Booking { id: string; mode: string; status: string; amount: number; credits_earned: number; item_snapshot: any; created_at: string; refund_credits?: number; }
interface DonationData { my_donations: any[]; my_total: number; network_total: number; network_goal: number; }

export default function Rewards() {
  const { t } = useTheme();
  const { user, refresh } = useAuth();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [donations, setDonations] = useState<DonationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [donationAmt, setDonationAmt] = useState("50");
  const [feedback, setFeedback] = useState("");

  const load = useCallback(async () => {
    try {
      const [r, b, d] = await Promise.all([
        api<Reward[]>("/rewards", { auth: false }),
        api<Booking[]>("/bookings"),
        api<DonationData>("/donations"),
      ]);
      setRewards(r);
      setBookings(b);
      setDonations(d);
      await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const redeem = async (rid: string) => {
    setFeedback("");
    try {
      const r = await api<any>(`/rewards/redeem/${rid}`, { method: "POST" });
      setFeedback(`Redeemed · code ${r.code}`);
      await load();
    } catch (e: any) { setFeedback(e?.message || "Failed"); }
  };

  const donate = async () => {
    setFeedback("");
    const amt = parseInt(donationAmt) || 0;
    if (amt <= 0) return setFeedback("Enter a positive amount");
    try {
      await api("/donations", { method: "POST", body: { amount: amt } });
      setFeedback(`Donated ${amt} CR to Station Hygiene 💚`);
      setDonationAmt("50");
      await load();
    } catch (e: any) { setFeedback(e?.message || "Failed"); }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={t.brand} />
      </SafeAreaView>
    );
  }

  const credits = user?.credits ?? 0;
  const tier = user?.tier ?? "SILVER";
  const tierGoal = tier === "SILVER" ? 500 : tier === "GOLD" ? 1500 : tier === "PLATINUM" ? 3000 : 5000;
  const tierProgress = Math.min(100, Math.floor((credits / tierGoal) * 100));
  const networkPct = donations ? Math.min(100, Math.floor((donations.network_total / donations.network_goal) * 100)) : 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.brand} />}
      >
        <NRText size="sm" mute style={{ letterSpacing: 2 }}>RAIL_CORE · REWARDS & IMPACT</NRText>
        <NRText size="2xl" bold style={{ marginTop: 4, marginBottom: 16 }}>Your Ledger</NRText>

        {/* Tier card */}
        <NeonCard glow="brand" style={{ marginBottom: 16 }} testID="tier-card">
          <NRText size="sm" mute style={{ letterSpacing: 2 }}>LOYALTY TIER</NRText>
          <NRText size="3xl" bold style={{ color: t.brand, marginTop: 4 }}>{tier}</NRText>
          <NRText size="sm" mute style={{ marginTop: 4 }}>{credits} CR · {Math.max(0, tierGoal - credits)} CR to next tier</NRText>
          <View style={{ height: 4, backgroundColor: t.divider, marginTop: 10 }}>
            <View style={{ height: 4, width: `${tierProgress}%`, backgroundColor: t.brand }} />
          </View>
        </NeonCard>

        {/* Station Hygiene */}
        <NeonCard glow="secondary" style={{ marginBottom: 16 }} testID="donation-card">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Feather name="droplet" size={16} color={t.brandSecondary} />
            <NRText size="sm" mute style={{ letterSpacing: 2 }}>STATION HYGIENE · COMMUNITY</NRText>
          </View>
          <NRText size="lg" bold style={{ marginTop: 4 }}>Donate to keep stations clean</NRText>
          <NRText size="sm" mute style={{ marginTop: 4 }}>Fund air purification & sanitation across the network.</NRText>
          <View style={{ marginTop: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <NRText size="sm" mute>Network Progress</NRText>
              <NRText size="sm" bold>{networkPct}%</NRText>
            </View>
            <View style={{ height: 4, backgroundColor: t.divider, marginTop: 6 }}>
              <View style={{ height: 4, width: `${networkPct}%`, backgroundColor: t.brandSecondary }} />
            </View>
            <NRText size="sm" mute style={{ marginTop: 4 }}>
              {donations?.network_total ?? 0} / {donations?.network_goal ?? 0} CR · You contributed {donations?.my_total ?? 0} CR
            </NRText>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12, alignItems: "center" }}>
            <TextInput
              testID="donation-input"
              value={donationAmt}
              onChangeText={setDonationAmt}
              keyboardType="number-pad"
              placeholderTextColor={t.textMute}
              style={{
                width: 90,
                color: t.text,
                fontFamily: t.fontFamily,
                borderWidth: 1,
                borderColor: t.divider,
                padding: 10,
                borderRadius: 2,
              }}
            />
            <View style={{ flex: 1 }}>
              <NeonButton testID="donate-button" title="DONATE CREDITS" onPress={donate} variant="secondary" />
            </View>
          </View>
        </NeonCard>

        {!!feedback && (
          <View testID="rewards-feedback" style={{ padding: 12, borderWidth: 1, borderColor: t.brand, marginBottom: 12 }}>
            <NRText size="sm" style={{ color: t.brand }}>{feedback}</NRText>
          </View>
        )}

        <NRText size="sm" mute style={{ letterSpacing: 2, marginTop: 8, marginBottom: 8 }}>AVAILABLE REWARDS</NRText>
        {rewards.map((r) => {
          const can = credits >= r.credits;
          return (
            <NeonCard key={r.id} glow="tertiary" style={{ marginBottom: 10 }} testID={`reward-${r.id}`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flexDirection: "row", gap: 12, flex: 1 }}>
                  <View style={{ padding: 10, borderWidth: 1, borderColor: t.brandTertiary }}>
                    <Feather name={r.icon as any} size={18} color={t.brandTertiary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <NRText bold>{r.name}</NRText>
                    <NRText size="sm" mute>{r.desc}</NRText>
                  </View>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <NRText bold style={{ color: t.brand }}>{r.credits} CR</NRText>
                </View>
              </View>
              <View style={{ marginTop: 10 }}>
                <NeonButton
                  testID={`redeem-${r.id}`}
                  title={can ? "REDEEM" : `NEED ${r.credits - credits} MORE CR`}
                  onPress={() => redeem(r.id)}
                  disabled={!can}
                  variant="secondary"
                />
              </View>
            </NeonCard>
          );
        })}

        <NRText size="sm" mute style={{ letterSpacing: 2, marginTop: 16, marginBottom: 8 }}>RECENT ACTIVITY</NRText>
        {bookings.length === 0 ? (
          <NRText mute>No journeys yet. Book your first trip!</NRText>
        ) : (
          <NeonCard glow="none">
            {bookings.slice(0, 10).map((b, i) => (
              <View key={b.id}>
                <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10 }}>
                  <Feather
                    name={b.mode === "train" ? "navigation" : b.mode === "flight" ? "send" : b.mode === "cab" ? "truck" : b.mode === "lounge" ? "coffee" : "credit-card"}
                    size={16}
                    color={b.status === "CONFIRMED" ? t.success : b.status === "CANCELLED" ? t.error : t.brand}
                    style={{ marginRight: 10 }}
                  />
                  <View style={{ flex: 1 }}>
                    <NRText bold numberOfLines={1}>{b.item_snapshot?.name || b.mode.toUpperCase()}</NRText>
                    <NRText size="sm" mute>{new Date(b.created_at).toLocaleString()} · {b.status}</NRText>
                  </View>
                  <NRText bold style={{ color: b.status === "CANCELLED" ? t.warning : t.brand }}>
                    {b.status === "CANCELLED" ? `+${b.refund_credits ?? 0}` : `+${b.credits_earned}`} CR
                  </NRText>
                </View>
                {i < bookings.slice(0, 10).length - 1 && <View style={{ height: 1, backgroundColor: t.divider }} />}
              </View>
            ))}
          </NeonCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
