import React, { useState } from "react";
import { View, TextInput, KeyboardAvoidingView, Platform, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/src/theme";
import { useAuth } from "@/src/ctx";
import { NeonButton, NRText, NeonCard } from "@/src/ui";

export default function Login() {
  const { t, toggle } = useTheme();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [pwd, setPwd] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    setErr("");
    if (!email || !pwd) return setErr("Email & password required");
    setLoading(true);
    try {
      await signIn(email.trim(), pwd);
      router.replace("/(tabs)");
    } catch (e: any) {
      setErr(e?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 32 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 32 }}>
            <View>
              <NRText size="sm" mute>NEURAL_RAIL</NRText>
              <NRText size="3xl" bold style={{ marginTop: 4, letterSpacing: -1 }}>
                Login
              </NRText>
              <NRText size="sm" mute style={{ marginTop: 6 }}>
                Access your transit hub
              </NRText>
            </View>
            <Pressable testID="theme-toggle-login" onPress={toggle} style={{ padding: 10, borderWidth: 1, borderColor: t.border, borderRadius: 2 }}>
              <Feather name={t.isDark ? "sun" : "moon"} size={18} color={t.text} />
            </Pressable>
          </View>

          <NeonCard glow="brand" style={{ marginBottom: 16 }}>
            <NRText size="sm" mute style={{ marginBottom: 6, letterSpacing: 1 }}>EMAIL ADDRESS</NRText>
            <TextInput
              testID="login-email-input"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@neuralrail.io"
              placeholderTextColor={t.textMute}
              style={{
                color: t.text,
                fontFamily: t.fontFamily,
                fontSize: 16,
                borderBottomWidth: 1,
                borderBottomColor: t.divider,
                paddingVertical: 8,
              }}
            />
          </NeonCard>

          <NeonCard glow="secondary" style={{ marginBottom: 24 }}>
            <NRText size="sm" mute style={{ marginBottom: 6, letterSpacing: 1 }}>PASSWORD</NRText>
            <TextInput
              testID="login-password-input"
              value={pwd}
              onChangeText={setPwd}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={t.textMute}
              style={{
                color: t.text,
                fontFamily: t.fontFamily,
                fontSize: 16,
                borderBottomWidth: 1,
                borderBottomColor: t.divider,
                paddingVertical: 8,
              }}
            />
          </NeonCard>

          {!!err && (
            <View testID="login-error" style={{ padding: 12, borderWidth: 1, borderColor: t.error, marginBottom: 16 }}>
              <NRText style={{ color: t.error }}>{err}</NRText>
            </View>
          )}

          <NeonButton testID="login-submit-button" title={loading ? "AUTHENTICATING..." : "SECURE LOGIN →"} onPress={submit} disabled={loading} />

          <Pressable testID="goto-register" onPress={() => router.push("/(auth)/register")} style={{ marginTop: 24, alignItems: "center" }}>
            <NRText mute>No account? <NRText style={{ color: t.brand }}>Create one</NRText></NRText>
          </Pressable>

          <NRText size="sm" mute style={{ marginTop: 48, textAlign: "center" }}>
            Encryption: AES-256-GCM · Node: DEL-09-RAIL
          </NRText>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
