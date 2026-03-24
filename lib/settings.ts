import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

export interface AppSettings {
  serverUrl: string;
  llmEndpoint: string;
  llmModel: string;
  llmApiKey: string;
  gmailAddress: string;
  gmailAppPassword: string;
  recipientEmail: string;
  useFallbackOllama: boolean;
  ollamaUrl: string;
  ollamaModel: string;
  googleClientId: string;
}

const DEFAULTS: AppSettings = {
  serverUrl: "",
  llmEndpoint: "https://ollama.com/v1",
  llmModel: "deepseek-v3.1:671b-cloud",
  llmApiKey: "",
  gmailAddress: "",
  gmailAppPassword: "",
  recipientEmail: "",
  useFallbackOllama: false,
  ollamaUrl: "http://localhost:11434/v1",
  ollamaModel: "llama3",
  googleClientId: "",
};

const SECURE_KEYS = new Set(["llmApiKey", "gmailAppPassword"]);

export async function loadSettings(): Promise<AppSettings> {
  const settings = { ...DEFAULTS };

  for (const key of Object.keys(DEFAULTS) as (keyof AppSettings)[]) {
    try {
      let value: string | null = null;
      if (SECURE_KEYS.has(key)) {
        value = await SecureStore.getItemAsync(key);
      } else {
        value = await AsyncStorage.getItem(key);
      }
      if (value !== null) {
        if (typeof DEFAULTS[key] === "boolean") {
          (settings as any)[key] = value === "true";
        } else {
          (settings as any)[key] = value;
        }
      }
    } catch {
      // Use default
    }
  }

  // Default recipient to Gmail address if not set
  if (!settings.recipientEmail && settings.gmailAddress) {
    settings.recipientEmail = settings.gmailAddress;
  }

  return settings;
}

export async function saveSettings(
  partial: Partial<AppSettings>
): Promise<void> {
  for (const [key, value] of Object.entries(partial)) {
    const strValue = String(value);
    try {
      if (SECURE_KEYS.has(key)) {
        await SecureStore.setItemAsync(key, strValue);
      } else {
        await AsyncStorage.setItem(key, strValue);
      }
    } catch (e) {
      console.warn(`Failed to save setting ${key}:`, e);
    }
  }
}
