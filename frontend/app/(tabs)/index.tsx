import React, { useEffect, useState, useCallback } from "react";
import { View, ScrollView, RefreshControl, Pressable, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/src/theme";
import { useAuth } from "@/src/ctx";
import { api } from "@/src/api";
import { NeonCard, NRText, NeonButton, Divider } from "@/src/ui";

interface Alert { id: string; kind: string; title: string; body: string; }
interface Arrival { id: string; line: string; destination: string; arrival: string; status: string; }
interface Booking { id: string; mode: string; status: string; qr_code: string; item_snapshot: any; }
interface Suggestion { kind: string; title: string; subtitle: string; item: any; }
interface Proposal { id: string; kind: string; title: string; subtitle: string; action: any; expires_at: string; status?: string; }

export default function Hub() {
  const { t, toggle } = useTheme();
  const { user, signOut, refresh } = useAuth();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [arrivals, setArrivals] = useState<Arrival[]>([]);
  const [activePass, setActivePass] = useState<Booking | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, ar, p, sg, pr] = await Promise.all([
        api<Alert[]>("/alerts", { auth: false }),
        api<Arrival[]>("/arrivals", { auth: false }),
        api<Booking | {}>("/bookings/active"),
        api<Suggestion[]>("/suggestions"),
        api<Proposal[]>("/proposals"),
      ]);
      setAlerts(a);
      setArrivals(ar);
      setActivePass(("id" in (p as any)) ? (p as Booking) : null);
      setSuggestions(sg);
      setProposals(pr);
      await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const acceptProposal = async (pid: string) => {
    setPendingId(pid); setFeedback("");
    try {
      const r = await api<any>(`/proposals/${pid}/accept`, { method: "POST" });
      setFeedback(`✓ Booked · ${r.booking.qr_code} · +${r.booking.credits_earned} CR`);
      await load();
    } catch (e: any) { setFeedback(e?.message || "Failed"); }
    finally { setPendingId(null); }
  };
  const dismissProposal = async (pid: string) => {
    setPendingId(pid); setFeedback("");
    try {
      await api(`/proposals/${pid}/dismiss`, { method: "POST" });
      setProposals((x) => x.filter((p) => p.id !== pid));
    } catch (e: any) { setFeedback(e?.message || "Failed"); }
    finally { setPendingId(null); }
  };
  const generateProposals = async () => {
    try {
      await api("/proposals/seed", { method: "POST" });
      await load();
    } catch {}
  };

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const statusColor = (s: string) => {
    if (s.includes("DELAY")) return t.warning;
    if (s === "CANCELED") return t.error;
    return t.success;
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={t.brand} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.brand} />}
      >
        {/* Header */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <View>
            <NRText size="sm" mute style={{ letterSpacing: 2 }}>RAIL_CORE · TRANSIT HUB</NRText>
            <NRText size="xl" bold style={{ marginTop: 2 }}>Hi, {user?.full_name?.split(" ")[0]}</NRText>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable testID="theme-toggle" onPress={toggle} style={{ padding: 10, borderWidth: 1, borderColor: t.border, borderRadius: 2 }}>
              <Feather name={t.isDark ? "sun" : "moon"} size={16} color={t.text} />
            </Pressable>
            <Pressable testID="sign-out-button" onPress={signOut} style={{ padding: 10, borderWidth: 1, borderColor: t.divider, borderRadius: 2 }}>
              <Feather name="log-out" size={16} color={t.text} />
            </Pressable>
          </View>
        </View>

        {/* Balance card */}
        <NeonCard glow="brand" style={{ marginBottom: 16 }}>
          <NRText size="sm" mute style={{ letterSpacing: 2 }}>ACTIVE CREDITS</NRText>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 4 }}>
            <NRText size="3xl" bold style={{ color: t.brand }}>{user?.credits ?? 0}</NRText>
            <NRText size="lg" mute style={{ marginBottom: 4 }}>CR</NRText>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <View style={{ width: 8, height: 8, backgroundColor: t.brand }} />
              <NRText size="sm" mute>TIER: {user?.tier}</NRText>
            </View>
            <Pressable testID="topup-button" onPress={() => router.push("/(tabs)/book")}>
              <NRText size="sm" style={{ color: t.brandSecondary, letterSpacing: 1 }}>TOP UP →</NRText>
            </Pressable>
          </View>
        </NeonCard>

        {/* Live Alerts */}
        <NRText size="sm" mute style={{ letterSpacing: 2, marginBottom: 8 }}>⚡ LIVE SYSTEM ALERTS</NRText>
        {alerts.slice(0, 3).map((a) => (
          <NeonCard key={a.id} glow={a.kind === "warning" ? "secondary" : "tertiary"} style={{ marginBottom: 8 }} testID={`alert-${a.id}`}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Feather
                name={a.kind === "warning" ? "alert-triangle" : a.kind === "success" ? "check-circle" : "info"}
                size={16}
                color={a.kind === "warning" ? t.warning : a.kind === "success" ? t.success : t.info}
                style={{ marginTop: 2 }}
              />
              <View style={{ flex: 1 }}>
                <NRText bold>{a.title}</NRText>
                <NRText size="sm" mute>{a.body}</NRText>
              </View>
            </View>
          </NeonCard>
        ))}

        {/* Active Pass */}
        {activePass && (
          <NeonCard glow="brand" style={{ marginTop: 16 }} testID="active-pass-card">
            <NRText size="sm" mute style={{ letterSpacing: 2 }}>ACTIVE PASS</NRText>
            <NRText size="lg" bold style={{ marginTop: 4 }}>{activePass.item_snapshot?.name}</NRText>
            <Divider />
            <View style={{ alignItems: "center", paddingVertical: 12 }}>
              <View style={{ padding: 24, borderWidth: 1, borderColor: t.brand, backgroundColor: t.bgElev }}>
                <Feather name="grid" size={64} color={t.brand} />
              </View>
              <NRText size="sm" mute style={{ marginTop: 8, letterSpacing: 1 }}>{activePass.qr_code}</NRText>
            </View>
          </NeonCard>
        )}

        {/* Agent Proposals (background polling agent) */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 20, marginBottom: 8 }}>
          <NRText size="sm" mute style={{ letterSpacing: 2 }}>🔮 AGENT PROPOSALS · LIVE</NRText>
          <Pressable testID="generate-proposals" onPress={generateProposals} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
            <NRText size="sm" style={{ color: t.brand, letterSpacing: 1 }}>⟲ SCAN</NRText>
          </Pressable>
        </View>
        {!!feedback && (
          <View testID="hub-feedback" style={{ padding: 10, borderWidth: 1, borderColor: t.brand, marginBottom: 8 }}>
            <NRText size="sm" style={{ color: t.brand }}>{feedback}</NRText>
          </View>
        )}
        {proposals.length === 0 ? (
          <NeonCard glow="none" style={{ marginBottom: 8 }}>
            <NRText size="sm" mute>No active proposals. Book something — the background agent scans your patterns every ~90s and surfaces Tatkal / lounge / off-peak deals here.</NRText>
          </NeonCard>
        ) : (
          proposals.map((p) => (
            <NeonCard key={p.id} glow="tertiary" style={{ marginBottom: 8 }} testID={`proposal-${p.id}`}>
              <NRText bold>{p.title}</NRText>
              <NRText size="sm" mute style={{ marginTop: 2 }}>{p.subtitle}</NRText>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <NeonButton
                    testID={`proposal-accept-${p.id}`}
                    title={pendingId === p.id ? "WORKING..." : "ACCEPT & BOOK"}
                    onPress={() => acceptProposal(p.id)}
                    disabled={pendingId === p.id}
                  />
                </View>
                <Pressable
                  testID={`proposal-dismiss-${p.id}`}
                  onPress={() => dismissProposal(p.id)}
                  disabled={pendingId === p.id}
                  style={{ paddingHorizontal: 14, justifyContent: "center", borderWidth: 1, borderColor: t.divider, opacity: pendingId === p.id ? 0.4 : 1 }}
                >
                  <NRText size="sm" mute style={{ letterSpacing: 1 }}>DISMISS</NRText>
                </Pressable>
              </View>
            </NeonCard>
          ))
        )}


        {/* Smart Suggestions (pattern-learning) */}
        {suggestions.length > 0 && (
          <>
            <NRText size="sm" mute style={{ letterSpacing: 2, marginTop: 20, marginBottom: 8 }}>
              ✨ SMART SUGGESTIONS · AI LEARNED
            </NRText>
            {suggestions.map((s, i) => (
              <NeonCard key={`sg-${i}`} glow="secondary" style={{ marginBottom: 8 }} testID={`suggestion-${s.kind}`}>
                <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                  <Feather
                    name={s.kind === "reward_ready" ? "gift" : s.kind === "time_pattern" ? "clock" : "trending-up"}
                    size={18}
                    color={t.brandSecondary}
                  />
                  <View style={{ flex: 1 }}>
                    <NRText bold>{s.title}</NRText>
                    <NRText size="sm" mute>{s.subtitle}</NRText>
                  </View>
                  {s.item?.id && (
                    <Pressable
                      testID={`suggestion-cta-${i}`}
                      onPress={() => router.push("/(tabs)/book")}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: t.brandSecondary }}
                    >
                      <NRText size="sm" bold style={{ color: t.brandSecondary, letterSpacing: 1 }}>BOOK →</NRText>
                    </Pressable>
                  )}
                  {s.item?.reward_id && (
                    <Pressable
                      testID={`suggestion-cta-${i}`}
                      onPress={() => router.push("/(tabs)/rewards")}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: t.brandSecondary }}
                    >
                      <NRText size="sm" bold style={{ color: t.brandSecondary, letterSpacing: 1 }}>REDEEM →</NRText>
                    </Pressable>
                  )}
                </View>
              </NeonCard>
            ))}
          </>
        )}

        {/* Quick Book */}
        <NRText size="sm" mute style={{ letterSpacing: 2, marginTop: 20, marginBottom: 8 }}>QUICK BOOK</NRText>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[
            { k: "train", label: "TRAIN", icon: "navigation" },
            { k: "flight", label: "FLIGHT", icon: "send" },
            { k: "cab", label: "CAB", icon: "truck" },
          ].map((q) => (
            <Pressable
              key={q.k}
              testID={`quickbook-${q.k}`}
              onPress={() => router.push({ pathname: "/(tabs)/book", params: { mode: q.k } })}
              style={{
                flex: 1,
                padding: 14,
                borderWidth: 1,
                borderColor: t.isDark ? t.brandTertiary : t.border,
                borderRadius: 2,
                alignItems: "center",
                backgroundColor: t.bgAlt,
                shadowColor: t.isDark ? t.brandTertiary : "transparent",
                shadowOpacity: t.isDark ? 0.4 : 0,
                shadowRadius: 6,
              }}
            >
              <Feather name={q.icon as any} size={20} color={t.isDark ? t.brandTertiary : t.text} />
              <NRText size="sm" bold style={{ marginTop: 6, letterSpacing: 1 }}>{q.label}</NRText>
            </Pressable>
          ))}
        </View>

        {/* Arrivals */}
        <NRText size="sm" mute style={{ letterSpacing: 2, marginTop: 20, marginBottom: 8 }}>🚆 TERMINAL ARRIVALS · LIVE</NRText>
        <NeonCard glow="none">
          {arrivals.map((ar, i) => (
            <View key={ar.id}>
              <View style={{ flexDirection: "row", paddingVertical: 10, alignItems: "center" }}>
                <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: t.border, minWidth: 56 }}>
                  <NRText size="sm" bold style={{ textAlign: "center" }}>{ar.line}</NRText>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <NRText bold>{ar.destination}</NRText>
                  <NRText size="sm" mute>{ar.arrival}</NRText>
                </View>
                <NRText size="sm" bold style={{ color: statusColor(ar.status), letterSpacing: 1 }}>{ar.status}</NRText>
              </View>
              {i < arrivals.length - 1 && <View style={{ height: 1, backgroundColor: t.divider }} />}
            </View>
          ))}
        </NeonCard>
      </ScrollView>
    </SafeAreaView>
  );
}
