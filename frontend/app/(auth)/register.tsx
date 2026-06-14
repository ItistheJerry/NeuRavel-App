import React, { useState } from "react";
import { View, TextInput, KeyboardAvoidingView, Platform, ScrollView, Pressable, TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme, ThemePalette } from "@/src/theme";
import { useAuth } from "@/src/ctx";
import { NeonButton, NRText, NeonCard } from "@/src/ui";

type FormKey = "full_name" | "email" | "phone" | "aadhar" | "password";

interface FieldRowProps {
  label: string;
  icon: any;
  testID: string;
  value: string;
  onChangeText: (v: string) => void;
  t: ThemePalette;
  inputProps?: TextInputProps;
}

// Defined OUTSIDE component so it doesn't remount on every keystroke (which
// was eating characters in the Aadhar 12-digit field).
const FieldRow = React.memo(function FieldRow({ label, icon, testID, value, onChangeText, t, inputProps }: FieldRowProps) {
  return (
    <NeonCard glow="brand" style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <Feather name={icon} size={12} color={t.textMute} />
        <NRText size="sm" mute style={{ letterSpacing: 1 }}>{label}</NRText>
      </View>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={t.textMute}
        style={{ color: t.text, fontFamily: t.fontFamily, fontSize: 16, borderBottomWidth: 1, borderBottomColor: t.divider, paddingVertical: 8 }}
        {...inputProps}
      />
    </NeonCard>
  );
});

export default function Register() {
  const { t } = useTheme();
  const { signUp } = useAuth();
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", aadhar: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const set = (k: FormKey, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    setErr("");
    if (!form.full_name || !form.email || !form.phone || !form.aadhar || !form.password) {
      return setErr("All fields required");
    }
    if (form.aadhar.length !== 12 || !/^\d+$/.test(form.aadhar)) {
      return setErr(`Aadhar must be 12 digits (you entered ${form.aadhar.length})`);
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled">
          <NRText size="sm" mute>NEURAVEL · ENROLLMENT</NRText>
          <NRText size="3xl" bold style={{ marginTop: 4, letterSpacing: -1 }}>Secure Node Login</NRText>
          <NRText size="sm" mute style={{ marginTop: 6, marginBottom: 24 }}>
            Verify your identity to access the terminal
          </NRText>

          <FieldRow
            label="FULL NAME" icon="user" testID="register-full_name-input"
            value={form.full_name} onChangeText={(v) => set("full_name", v)} t={t}
            inputProps={{ placeholder: "Aarav Sharma", autoCapitalize: "words" }}
          />
          <FieldRow
            label="EMAIL ADDRESS" icon="at-sign" testID="register-email-input"
            value={form.email} onChangeText={(v) => set("email", v)} t={t}
            inputProps={{ placeholder: "you@mail.com", autoCapitalize: "none", keyboardType: "email-address" }}
          />
          <FieldRow
            label="PHONE" icon="phone" testID="register-phone-input"
            value={form.phone} onChangeText={(v) => set("phone", v.replace(/[^\d+]/g, ""))} t={t}
            inputProps={{ placeholder: "9876543210", keyboardType: "phone-pad", maxLength: 15 }}
          />
          <FieldRow
            label={`AADHAR CARD (12 digits — ${form.aadhar.length}/12)`} icon="credit-card" testID="register-aadhar-input"
            value={form.aadhar}
            onChangeText={(v) => set("aadhar", v.replace(/\D/g, "").slice(0, 12))}
            t={t}
            inputProps={{ placeholder: "123456789012", keyboardType: "number-pad", maxLength: 12 }}
          />
          <FieldRow
            label="PASSWORD" icon="lock" testID="register-password-input"
            value={form.password} onChangeText={(v) => set("password", v)} t={t}
            inputProps={{ placeholder: "••••••••", secureTextEntry: true }}
          />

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
