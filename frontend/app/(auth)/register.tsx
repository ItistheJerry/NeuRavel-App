import React, { useState } from "react";
import { View, TextInput, KeyboardAvoidingView, Platform, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/src/theme";
import { useAuth } from "@/src/ctx";
import { NeonButton, NRText, NeonCard } from "@/src/ui";

export default function Register() {
  const { t } = useTheme();
  const { signUp } = useAuth();
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", aadhar: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const set = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    setErr("");
    if (!form.full_name || !form.email || !form.phone || !form.aadhar || !form.password) {
      return setErr("All fields required");
    }
    if (form.aadhar.length !== 12 || !/^\d+$/.test(form.aadhar)) {
      return setErr("Aadhar must be 12 digits");
    }
    if (form.password.length < 6) return setErr("Password min 6 chars");
    setLoading(true);
    try {
      await signUp({ ...form, full_name: form.full_name.trim(), email: form.email.trim() });
      router.replace("/(tabs)");
    } catch (e: any) {
      setErr(e?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const Field = ({ label, k, opts = {} as any, icon }: any) => (
    <NeonCard glow="brand" style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <Feather name={icon} size={12} color={t.textMute} />
        <NRText size="sm" mute style={{ letterSpacing: 1 }}>{label}</NRText>
      </View>
      <TextInput
        testID={`register-${k}-input`}
        value={(form as any)[k]}
        onChangeText={(v) => set(k, v)}
        placeholderTextColor={t.textMute}
        style={{ color: t.text, fontFamily: t.fontFamily, fontSize: 16, borderBottomWidth: 1, borderBottomColor: t.divider, paddingVertical: 8 }}
        {...opts}
      />
    </NeonCard>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled">
          <NRText size="sm" mute>NEURAL_RAIL · ENROLLMENT</NRText>
          <NRText size="3xl" bold style={{ marginTop: 4, letterSpacing: -1 }}>Secure Node Login</NRText>
          <NRText size="sm" mute style={{ marginTop: 6, marginBottom: 24 }}>
            Verify your identity to access the terminal
          </NRText>

          <Field label="FULL NAME" k="full_name" icon="user" opts={{ placeholder: "Aarav Sharma", autoCapitalize: "words" }} />
          <Field label="EMAIL ADDRESS" k="email" icon="at-sign" opts={{ placeholder: "you@mail.com", autoCapitalize: "none", keyboardType: "email-address" }} />
          <Field label="PHONE" k="phone" icon="phone" opts={{ placeholder: "+91 98765 43210", keyboardType: "phone-pad" }} />
          <Field label="AADHAR CARD (12 digits)" k="aadhar" icon="credit-card" opts={{ placeholder: "1234 5678 9012", keyboardType: "number-pad", maxLength: 12 }} />
          <Field label="PASSWORD" k="password" icon="lock" opts={{ placeholder: "••••••••", secureTextEntry: true }} />

          {!!err && (
            <View testID="register-error" style={{ padding: 12, borderWidth: 1, borderColor: t.error, marginBottom: 16 }}>
              <NRText style={{ color: t.error }}>{err}</NRText>
            </View>
          )}

          <NeonButton testID="register-submit-button" title={loading ? "ENROLLING..." : "ENROLL & ENTER →"} onPress={submit} disabled={loading} />

          <Pressable testID="goto-login" onPress={() => router.back()} style={{ marginTop: 24, alignItems: "center" }}>
            <NRText mute>Have an account? <NRText style={{ color: t.brand }}>Login</NRText></NRText>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
