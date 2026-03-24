import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import * as SecureStore from "expo-secure-store";

WebBrowser.maybeCompleteAuthSession();

// Google OAuth config — user must set their own client ID in settings
const SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
];

const SECURE_KEY_GCAL_TOKEN = "gcal_access_token";
const SECURE_KEY_GCAL_REFRESH = "gcal_refresh_token";

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  start: string;
  end: string;
  attendees: string[];
}

export async function getStoredToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SECURE_KEY_GCAL_TOKEN);
}

export async function signInWithGoogle(clientId: string): Promise<string | null> {
  const redirectUri = AuthSession.makeRedirectUri({ scheme: "permascribe" });

  const discovery = {
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
  };

  const request = new AuthSession.AuthRequest({
    clientId,
    scopes: SCOPES,
    redirectUri,
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
  });

  const result = await request.promptAsync(discovery);

  if (result.type === "success" && result.params.code) {
    // Exchange code for tokens
    const tokenResult = await AuthSession.exchangeCodeAsync(
      {
        clientId,
        code: result.params.code,
        redirectUri,
        extraParams: {
          code_verifier: request.codeVerifier || "",
        },
      },
      discovery
    );

    if (tokenResult.accessToken) {
      await SecureStore.setItemAsync(SECURE_KEY_GCAL_TOKEN, tokenResult.accessToken);
      if (tokenResult.refreshToken) {
        await SecureStore.setItemAsync(SECURE_KEY_GCAL_REFRESH, tokenResult.refreshToken);
      }
      return tokenResult.accessToken;
    }
  }

  return null;
}

export async function getCurrentEvent(accessToken: string): Promise<CalendarEvent | null> {
  const now = new Date();
  const timeMin = new Date(now.getTime() - 15 * 60 * 1000).toISOString(); // 15 min ago
  const timeMax = new Date(now.getTime() + 15 * 60 * 1000).toISOString(); // 15 min from now

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?` +
        `timeMin=${encodeURIComponent(timeMin)}&` +
        `timeMax=${encodeURIComponent(timeMax)}&` +
        `singleEvents=true&orderBy=startTime&maxResults=1`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!res.ok) return null;

    const data = await res.json();
    const events = data.items || [];

    if (events.length === 0) return null;

    const event = events[0];
    return {
      id: event.id,
      title: event.summary || "",
      description: event.description || "",
      start: event.start?.dateTime || event.start?.date || "",
      end: event.end?.dateTime || event.end?.date || "",
      attendees: (event.attendees || [])
        .map((a: any) => a.displayName || a.email)
        .filter(Boolean),
    };
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  await SecureStore.deleteItemAsync(SECURE_KEY_GCAL_TOKEN);
  await SecureStore.deleteItemAsync(SECURE_KEY_GCAL_REFRESH);
}
