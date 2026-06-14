import React, { useEffect, useRef, useState } from "react";
import { View, ScrollView, TextInput, KeyboardAvoidingView, Platform, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/src/theme";
import { streamChat, api } from "@/src/api";
import { NRText, NeonButton } from "@/src/ui";

interface ProposedAction {
  type: "book" | "donate" | "redeem";
  mode?: string;
  item_id?: string;
  name?: string;
  price?: number;
  amount?: number;
  reward_id?: string;
}
interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: ProposedAction[];
  status?: { [k: number]: "pending" | "done" | "error"; msgs?: { [k: number]: string } };
}

// Extract [[ACTION:{...}]] tags
function parseMessage(raw: string): { text: string; actions: ProposedAction[] } {
  const actions: ProposedAction[] = [];
  const text = raw.replace(/\[\[ACTION:(\{[^\]]+?\})\]\]/g, (_, json) => {
    try {
      const a = JSON.parse(json);
      actions.push(a);
      return ""; // strip from rendered text
    } catch {
      return "";
    }
  });
  return { text: text.trim(), actions };
}

export default function Assistant() {
  const { t } = useTheme();
  const [sessionId] = useState(() => `nr-${Date.now()}`);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    setMessages([{
      id: "g0",
      role: "assistant",
      content: "Hi — I'm your NeuralRail booking agent.\n\nI can BOOK trains/flights/cabs/lounges/passes, DONATE credits to station hygiene, or REDEEM rewards.\n\nI'll always ask you to confirm before doing anything. Try:\n• \"Book the cheapest train to Howrah\"\n• \"Donate 100 credits to hygiene\"\n• \"Redeem a food voucher\"",
      actions: [],
    }]);
  }, []);

  const send = async () => {
    const text = input.trim();
    if (!text || streaming) return;
    const userMsg: Msg = { id: `u-${Date.now()}`, role: "user", content: text, actions: [] };
    const aId = `a-${Date.now()}`;
    setMessages((m) => [...m, userMsg, { id: aId, role: "assistant", content: "", actions: [] }]);
    setInput("");
    setStreaming(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    let raw = "";
    try {
      await streamChat(sessionId, text, (chunk) => {
        raw += chunk;
        const parsed = parseMessage(raw);
        setMessages((m) => m.map((x) => x.id === aId ? { ...x, content: parsed.text, actions: parsed.actions } : x));
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch (e: any) {
      setMessages((m) => m.map((x) => x.id === aId ? { ...x, content: `[Error: ${e?.message || "failed"}]` } : x));
    } finally {
      setStreaming(false);
    }
  };

  const execAction = async (msgId: string, idx: number, a: ProposedAction) => {
    setMessages((m) => m.map((x) => x.id === msgId ? { ...x, status: { ...(x.status || {}), [idx]: "pending" } } : x));
    try {
      let result = "";
      if (a.type === "book" && a.mode && a.item_id) {
        const b = await api<any>("/bookings", { method: "POST", body: { mode: a.mode, item_id: a.item_id, passengers: 1 } });
        // Auto-confirm so it shows up in user's record
        await api(`/bookings/${b.id}/confirm`, { method: "POST" });
        result = `Booked & confirmed · ${b.qr_code} · +${b.credits_earned} CR`;
      } else if (a.type === "donate" && a.amount) {
        await api("/donations", { method: "POST", body: { amount: a.amount } });
        result = `Donated ${a.amount} CR to Station Hygiene 💚`;
      } else if (a.type === "redeem" && a.reward_id) {
        const r = await api<any>(`/rewards/redeem/${a.reward_id}`, { method: "POST" });
        result = `Redeemed · code ${r.code}`;
      } else {
        result = "Invalid action payload";
      }
      setMessages((m) => m.map((x) => x.id === msgId
        ? { ...x, status: { ...(x.status || {}), [idx]: "done" }, content: (x.content + `\n\n✓ ${result}`) }
        : x));
    } catch (e: any) {
      setMessages((m) => m.map((x) => x.id === msgId
        ? { ...x, status: { ...(x.status || {}), [idx]: "error" }, content: (x.content + `\n\n✗ ${e?.message || "Failed"}`) }
        : x));
    }
  };

  const actionLabel = (a: ProposedAction) => {
    if (a.type === "book") return `BOOK · ${a.name || a.mode?.toUpperCase()} · ₹${a.price ?? "?"}`;
    if (a.type === "donate") return `DONATE · ${a.amount} CR TO HYGIENE`;
    if (a.type === "redeem") return `REDEEM · ${a.name || a.reward_id}`;
    return "CONFIRM";
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top"]}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: t.divider }}>
        <NRText size="sm" mute style={{ letterSpacing: 2 }}>NEURAL_RAIL · AGENTIC AI</NRText>
        <NRText size="2xl" bold>Booking Agent</NRText>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }} keyboardVerticalOffset={80}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ padding: 16, paddingBottom: 16 }}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.map((m) => {
            const isUser = m.role === "user";
            return (
              <View key={m.id} style={{ marginBottom: 12, alignItems: isUser ? "flex-end" : "flex-start" }}>
                <View
                  testID={`msg-${m.role}`}
                  style={{
                    maxWidth: "92%",
                    backgroundColor: isUser ? (t.isDark ? t.brand : t.text) : t.bgAlt,
                    borderWidth: 1,
                    borderColor: isUser ? (t.isDark ? t.brand : t.text) : (t.isDark ? t.brandSecondary : t.border),
                    padding: 12,
                    borderRadius: 2,
                    shadowColor: t.isDark ? (isUser ? t.brand : t.brandSecondary) : "transparent",
                    shadowOpacity: t.isDark ? 0.45 : 0,
                    shadowRadius: 6,
                  }}
                >
                  <NRText style={{ color: isUser ? (t.isDark ? "#0F172A" : t.bg) : t.text }}>
                    {m.content || (streaming ? "…" : "")}
                  </NRText>
                </View>

                {/* Proposed action cards */}
                {!isUser && m.actions && m.actions.map((a, i) => {
                  const st = m.status?.[i];
                  return (
                    <View
                      key={i}
                      testID={`action-card-${m.id}-${i}`}
                      style={{
                        marginTop: 8,
                        padding: 12,
                        borderWidth: 1,
                        borderColor: t.brand,
                        backgroundColor: t.bgElev,
                        borderRadius: 2,
                        maxWidth: "92%",
                        shadowColor: t.isDark ? t.brand : "transparent",
                        shadowOpacity: t.isDark ? 0.5 : 0,
                        shadowRadius: 6,
                      }}
                    >
                      <NRText size="sm" mute style={{ letterSpacing: 2, marginBottom: 6 }}>PROPOSED ACTION</NRText>
                      <NRText bold>{actionLabel(a)}</NRText>
                      <View style={{ marginTop: 10 }}>
                        <NeonButton
                          testID={`confirm-action-${m.id}-${i}`}
                          title={st === "pending" ? "EXECUTING..." : st === "done" ? "✓ DONE" : st === "error" ? "✗ RETRY" : "CONFIRM & EXECUTE"}
                          onPress={() => execAction(m.id, i, a)}
                          disabled={st === "pending" || st === "done"}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>

        <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: t.divider, flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: t.bg }}>
          <TextInput
            testID="chat-input"
            value={input}
            onChangeText={setInput}
            placeholder="Tell the agent what to do..."
            placeholderTextColor={t.textMute}
            style={{
              flex: 1,
              color: t.text,
              fontFamily: t.fontFamily,
              borderWidth: 1,
              borderColor: t.divider,
              padding: 12,
              borderRadius: 2,
              fontSize: 14,
              minHeight: 44,
            }}
            multiline
            onSubmitEditing={send}
          />
          <Pressable
            testID="chat-send-button"
            onPress={send}
            disabled={streaming || !input.trim()}
            style={{
              backgroundColor: t.isDark ? t.brand : t.text,
              padding: 14,
              borderRadius: 2,
              opacity: streaming || !input.trim() ? 0.4 : 1,
              shadowColor: t.isDark ? t.brand : "transparent",
              shadowOpacity: t.isDark ? 0.6 : 0,
              shadowRadius: 6,
            }}
          >
            <Feather name="send" size={18} color={t.isDark ? "#0F172A" : t.bg} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
