import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { api } from "./api";

export async function registerForPush(user_id: string): Promise<void> {
  if (Platform.OS === "web") return;
  if (!Device.isDevice) return; // simulators rarely receive push
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== "granted") return;
    const tokenResp = await Notifications.getDevicePushTokenAsync();
    await api("/register-push", {
      method: "POST",
      auth: false,
      body: { user_id, platform: Platform.OS, device_token: tokenResp.data },
    });
  } catch (e) {
    // never crash the app on push failure
    console.warn("[push] register failed", e);
  }
}
