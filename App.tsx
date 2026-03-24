import React, { useState, useEffect, useRef, useCallback } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Switch,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import RecordButton from "./components/RecordButton";
import PipelineStatus from "./components/PipelineStatus";
import MeetingDetail from "./components/MeetingDetail";
import TranscriptEditor from "./components/TranscriptEditor";
import MeetingSetup, { MeetingContext } from "./components/MeetingSetup";
import AskMeetings from "./components/AskMeetings";
import { continuePipeline } from "./lib/pipeline";
import { SummarizeOptions } from "./lib/summarize";
import { isServerReachable, queueRecording, getPendingMeetings, processQueue } from "./lib/offlineQueue";
import {
  startRecording,
  stopRecording,
  pauseRecording,
  resumeRecording,
  getIsPaused,
  setMeteringCallback,
} from "./lib/audioRecorder";
import { runPipeline, PipelineState, PipelineStep } from "./lib/pipeline";
import { loadSettings, saveSettings, AppSettings } from "./lib/settings";
import { getMeetings, deleteMeeting, Meeting } from "./lib/database";

type Screen = "home" | "settings" | "meeting-detail" | "meeting-setup" | "ask-meetings";

// ─── Theme ───────────────────────────────────────────────────────
const C = {
  bg: "#060A10",
  surface: "#0C1322",
  surfaceLight: "#111B2E",
  border: "#1C2840",
  blue: "#1A6FE8",
  blueDim: "#0D2B5E",
  text: "#FFFFFF",
  textSecondary: "#6B7FA3",
  textMuted: "#3D4F6F",
  green: "#22C55E",
  red: "#EF4444",
};

// ─── Spacing (8px grid) ─────────────────────────────────────────
const S = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
  xxxl: 48,
};

export default function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>("idle");
  const [pipelineError, setPipelineError] = useState<string>();
  const [lastPipelineState, setLastPipelineState] = useState<PipelineState | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [meetingContext, setMeetingContext] = useState<SummarizeOptions | null>(null);
  const [keyMoments, setKeyMoments] = useState<number[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    loadSettings().then(setSettings);
    refreshMeetings();
    // Check for pending queue items
    getPendingMeetings().then((p) => setPendingCount(p.length));
  }, []);

  const refreshMeetings = useCallback(async () => {
    const m = await getMeetings(searchQuery);
    setMeetings(m);
  }, [searchQuery]);

  useEffect(() => {
    refreshMeetings();
  }, [searchQuery, pipelineStep]);

  const startTimer = useCallback(() => {
    setDuration(0);
    timerRef.current = setInterval(() => {
      setDuration((d) => d + 1);
    }, 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const validateSettings = useCallback((): string | null => {
    if (!settings) return "Settings not loaded";
    if (!settings.serverUrl) return "Server URL not configured";
    if (!settings.llmEndpoint && !settings.useFallbackOllama)
      return "LLM endpoint not configured";
    if (!settings.llmApiKey && !settings.useFallbackOllama)
      return "LLM API key not configured";
    if (!settings.gmailAddress) return "Gmail address not configured";
    if (!settings.gmailAppPassword) return "Gmail app password not configured";
    return null;
  }, [settings]);

  const pipelineCallback = useCallback((state: PipelineState) => {
    setPipelineStep(state.step);
    setLastPipelineState(state);
    if (state.error) setPipelineError(state.error);
  }, []);

  const handleProcessQueue = useCallback(async () => {
    if (!settings) return;
    setPipelineStep("transcribing");
    const result = await processQueue(pipelineCallback);
    setPipelineStep("idle");
    refreshMeetings();
    getPendingMeetings().then((p) => setPendingCount(p.length));
    if (result.processed > 0) {
      Alert.alert("Queue Processed", `${result.processed} meeting(s) processed successfully.`);
    }
  }, [settings, pipelineCallback, refreshMeetings]);

  const handleRecord = useCallback(async () => {
    if (recording) {
      // Stop recording → run pipeline directly (queue on failure)
      setRecording(false);
      setPaused(false);
      stopTimer();
      setMeteringCallback(null);
      setAudioLevel(0);
      try {
        const audioUri = await stopRecording();
        if (!settings) return;

        await runPipeline(settings, pipelineCallback, {
          step: "idle",
          audioUri,
          summarizeOptions: meetingContext || undefined,
        });
      } catch (e) {
        setPipelineStep("error");
        setPipelineError(e instanceof Error ? e.message : "Recording failed");
      }
    } else {
      const error = validateSettings();
      if (error) {
        Alert.alert("Settings Required", `${error}. Go to Settings to configure.`, [
          { text: "Cancel", style: "cancel" },
          { text: "Settings", onPress: () => setScreen("settings") },
        ]);
        return;
      }
      // Go to meeting setup screen
      setScreen("meeting-setup");
    }
  }, [recording, settings, validateSettings, stopTimer, startTimer, pipelineCallback]);

  const handleMarkMoment = useCallback(() => {
    setKeyMoments((prev) => [...prev, duration]);
  }, [duration]);

  const beginRecording = useCallback(async (context?: MeetingContext) => {
    setScreen("home");
    setPipelineStep("idle");
    setPipelineError(undefined);
    setLastPipelineState(null);
    setKeyMoments([]);
    if (context) {
      setMeetingContext({
        templateId: context.templateId,
        meetingTitle: context.title || undefined,
        participants: context.participants || undefined,
        agenda: context.agenda || undefined,
      });
    } else {
      setMeetingContext(null);
    }
    try {
      await activateKeepAwakeAsync("recording");
      setMeteringCallback(setAudioLevel);
      await startRecording();
      setRecording(true);
      setPaused(false);
      startTimer();
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Failed to start recording");
    }
  }, [startTimer]);

  const handlePause = useCallback(async () => {
    if (getIsPaused()) {
      await resumeRecording();
      setPaused(false);
      startTimer();
    } else {
      await pauseRecording();
      setPaused(true);
      stopTimer();
    }
  }, [startTimer, stopTimer]);

  const handleRetry = useCallback(async () => {
    if (!settings || !lastPipelineState) return;
    setPipelineError(undefined);
    await runPipeline(settings, pipelineCallback, lastPipelineState);
  }, [settings, lastPipelineState, pipelineCallback]);

  const handleReset = useCallback(() => {
    setPipelineStep("idle");
    setPipelineError(undefined);
    setLastPipelineState(null);
    setDuration(0);
    deactivateKeepAwake("recording");
    refreshMeetings();
  }, [refreshMeetings]);

  const pipelineActive =
    pipelineStep !== "idle" && pipelineStep !== "done" && pipelineStep !== "error";

  const handleDeleteMeeting = useCallback(async (id: number) => {
    Alert.alert("Delete Meeting", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteMeeting(id);
          refreshMeetings();
        },
      },
    ]);
  }, [refreshMeetings]);

  if (screen === "settings") {
    return (
      <SettingsScreen
        onBack={() => {
          loadSettings().then(setSettings);
          setScreen("home");
        }}
      />
    );
  }

  // Ask Meetings screen
  if (screen === "ask-meetings") {
    return <AskMeetings onBack={() => setScreen("home")} />;
  }

  // Meeting setup screen
  if (screen === "meeting-setup") {
    return (
      <MeetingSetup
        onStart={(context) => beginRecording(context)}
        onSkip={() => beginRecording()}
      />
    );
  }

  // Transcript editing screen
  if (pipelineStep === "editing" && lastPipelineState?.transcript) {
    return (
      <TranscriptEditor
        transcript={lastPipelineState.transcript}
        segments={lastPipelineState.segments || []}
        audioUri={lastPipelineState.audioUri || ""}
        onContinue={async (editedTranscript) => {
          if (!settings || !lastPipelineState) return;
          const updated = { ...lastPipelineState, transcript: editedTranscript };
          setLastPipelineState(updated);
          await continuePipeline(settings, pipelineCallback, updated);
        }}
        onSkip={async () => {
          if (!settings || !lastPipelineState) return;
          await continuePipeline(settings, pipelineCallback, lastPipelineState);
        }}
      />
    );
  }

  if (screen === "meeting-detail" && selectedMeeting) {
    return (
      <MeetingDetail
        meeting={selectedMeeting}
        onBack={() => {
          setSelectedMeeting(null);
          setScreen("home");
          refreshMeetings();
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>PermaScribe</Text>
          <Text style={styles.headerSub}>Meeting recorder</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => setScreen("ask-meetings")}
          >
            <Text style={styles.settingsIcon}>?</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => setScreen("settings")}
          >
            <Text style={styles.settingsIcon}>{"\u2699"}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        {/* Record Area */}
        <View style={styles.recordArea}>
          <RecordButton
            isRecording={recording}
            isPaused={paused}
            duration={duration}
            disabled={pipelineActive}
            audioLevel={audioLevel}
            onPress={handleRecord}
            onPause={handlePause}
            onMarkMoment={handleMarkMoment}
            momentCount={keyMoments.length}
          />
        </View>

        {/* Status Area */}
        <View style={styles.statusArea}>
          <PipelineStatus currentStep={pipelineStep} error={pipelineError} />
          {pipelineStep === "error" && (
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dismissButton} onPress={handleReset}>
                <Text style={styles.dismissText}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          )}
          {pipelineStep === "done" && (
            <TouchableOpacity style={styles.newRecButton} onPress={handleReset}>
              <Text style={styles.newRecText}>New Recording</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Offline Queue Banner */}
        {pendingCount > 0 && pipelineStep === "idle" && (
          <View style={styles.queueBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.queueText}>
                {pendingCount} recording{pendingCount > 1 ? "s" : ""} waiting to process
              </Text>
              <Text style={styles.queueHint}>Recorded while offline</Text>
            </View>
            <TouchableOpacity style={styles.queueButton} onPress={handleProcessQueue}>
              <Text style={styles.queueButtonText}>Process Now</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Meeting History */}
        {pipelineStep === "idle" && meetings.length > 0 && (
          <View style={styles.historySection}>
            <View style={styles.historyHeader}>
              <Text style={styles.historySectionTitle}>Recent Meetings</Text>
              <Text style={styles.historyCount}>{meetings.length}</Text>
            </View>

            {/* Search */}
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search meetings..."
              placeholderTextColor={C.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {meetings.map((m) => (
              <TouchableOpacity
                key={m.id}
                style={styles.meetingCard}
                onPress={() => {
                  setSelectedMeeting(m);
                  setScreen("meeting-detail");
                }}
                onLongPress={() => handleDeleteMeeting(m.id)}
                activeOpacity={0.7}
              >
                <View style={styles.meetingCardHeader}>
                  <Text style={styles.meetingSubject} numberOfLines={1}>
                    {m.subject || "Untitled Meeting"}
                  </Text>
                  <View style={[
                    styles.statusBadge,
                    m.status === "completed" && styles.statusCompleted,
                    m.status === "failed" && styles.statusFailed,
                    m.status === "pending" && styles.statusPending,
                  ]}>
                    <Text style={styles.statusText}>{m.status}</Text>
                  </View>
                </View>
                <Text style={styles.meetingSummary} numberOfLines={2}>
                  {m.summary || "Processing..."}
                </Text>
                {m.tags ? (
                  <View style={styles.tagRow}>
                    {m.tags.split(",").filter(Boolean).map((tag, i) => (
                      <View key={i} style={styles.tagChip}>
                        <Text style={styles.tagText}>{tag.trim()}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={styles.meetingDate}>{m.date}</Text>
              </TouchableOpacity>
            ))}

            <Text style={styles.historyHint}>Long press to delete</Text>
          </View>
        )}

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Info Box Component ─────────────────────────────────────────
function InfoBox({ text }: { text: string }) {
  return (
    <View style={styles.infoBox}>
      <Text style={styles.infoIcon}>i</Text>
      <Text style={styles.infoText}>{text}</Text>
    </View>
  );
}

// ─── Expandable Tip Component ───────────────────────────────────
function ExpandableTip({
  title,
  children,
}: {
  title: string;
  children: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <TouchableOpacity
      style={styles.tipContainer}
      onPress={() => setExpanded(!expanded)}
      activeOpacity={0.7}
    >
      <View style={styles.tipHeader}>
        <Text style={styles.tipIcon}>?</Text>
        <Text style={styles.tipTitle}>{title}</Text>
        <Text style={styles.tipChevron}>{expanded ? "\u25B4" : "\u25BE"}</Text>
      </View>
      {expanded && <Text style={styles.tipBody}>{children}</Text>}
    </TouchableOpacity>
  );
}

// ─── Settings Screen ─────────────────────────────────────────────

function SettingsScreen({ onBack }: { onBack: () => void }) {
  const [form, setForm] = useState<AppSettings>({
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
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSettings().then((s) => {
      setForm(s);
      setLoading(false);
    });
  }, []);

  const handleSave = async () => {
    if (!form.serverUrl) return Alert.alert("Error", "Server URL is required");
    if (!form.gmailAddress) return Alert.alert("Error", "Gmail address is required");
    if (!form.gmailAppPassword)
      return Alert.alert("Error", "Gmail app password is required");
    await saveSettings(form);
    Alert.alert("Saved", "Settings saved successfully", [
      { text: "OK", onPress: onBack },
    ]);
  };

  const testConnection = async () => {
    try {
      const res = await fetch(`${form.serverUrl}/health`, {
        headers: { "ngrok-skip-browser-warning": "true" },
      });
      const data = await res.json();
      Alert.alert("Connected!", `Model: ${data.model}\nDevice: ${data.device}`);
    } catch (e) {
      Alert.alert(
        "Connection Failed",
        `Could not reach server\n\n${e instanceof Error ? e.message : String(e)}`
      );
    }
  };

  const update = (key: keyof AppSettings, value: string | boolean) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loadingText}>Loading...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.settingsHeader}>
        <TouchableOpacity
          style={styles.backTouchable}
          onPress={onBack}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.backButton}>{"\u2190"} Back</Text>
        </TouchableOpacity>
        <Text style={styles.settingsHeaderTitle}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* How It Works - Top-level info */}
          <ExpandableTip title="How does PermaScribe work?">
            {
              "PermaScribe records your meeting audio, sends it to a Whisper server for transcription, then uses an AI model to generate a clean summary, and finally emails the notes to you.\n\nPipeline: Record \u2192 Transcribe (Whisper) \u2192 Summarize (AI) \u2192 Email\n\nRecordings are saved to the \"PermaScribe\" album in your phone's media storage."
            }
          </ExpandableTip>

          {/* Server Section */}
          <Text style={styles.sectionTitle}>Server</Text>
          <View style={styles.card}>
            <Text style={styles.label}>Whisper Server URL</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={[styles.input, styles.inputFlex]}
                value={form.serverUrl}
                onChangeText={(v) => update("serverUrl", v)}
                placeholder="https://abc123.ngrok-free.app"
                placeholderTextColor={C.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.testButton} onPress={testConnection}>
                <Text style={styles.testButtonText}>Test</Text>
              </TouchableOpacity>
            </View>
            <InfoBox text="The URL of your Whisper transcription server. If using ngrok, it looks like https://abc123.ngrok-free.app. Run the server first, then paste the URL here." />
          </View>

          {/* LLM Section */}
          <Text style={styles.sectionTitle}>AI Summarization</Text>
          <View style={styles.card}>
            <Text style={styles.label}>API Endpoint</Text>
            <TextInput
              style={styles.input}
              value={form.llmEndpoint}
              onChangeText={(v) => update("llmEndpoint", v)}
              placeholder="https://ollama.com/v1"
              placeholderTextColor={C.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>Model</Text>
            <TextInput
              style={styles.input}
              value={form.llmModel}
              onChangeText={(v) => update("llmModel", v)}
              placeholder="deepseek-v3.1:671b-cloud"
              placeholderTextColor={C.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>API Key</Text>
            <TextInput
              style={styles.input}
              value={form.llmApiKey}
              onChangeText={(v) => update("llmApiKey", v)}
              placeholder="Enter API key"
              placeholderTextColor={C.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.divider} />

            <View style={styles.switchRow}>
              <View style={styles.switchLabelWrap}>
                <Text style={styles.switchLabel}>Ollama fallback</Text>
                <Text style={styles.switchHint}>
                  Use a local Ollama instance if the primary LLM fails
                </Text>
              </View>
              <Switch
                value={form.useFallbackOllama}
                onValueChange={(v) => update("useFallbackOllama", v)}
                trackColor={{ false: C.border, true: C.blue }}
                thumbColor="#FFF"
              />
            </View>

            {form.useFallbackOllama && (
              <View style={styles.fallbackFields}>
                <Text style={styles.label}>Ollama URL</Text>
                <TextInput
                  style={styles.input}
                  value={form.ollamaUrl}
                  onChangeText={(v) => update("ollamaUrl", v)}
                  placeholder="http://localhost:11434/v1"
                  placeholderTextColor={C.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={styles.label}>Ollama Model</Text>
                <TextInput
                  style={styles.input}
                  value={form.ollamaModel}
                  onChangeText={(v) => update("ollamaModel", v)}
                  placeholder="llama3"
                  placeholderTextColor={C.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            )}
          </View>

          {/* Calendar Section */}
          <Text style={styles.sectionTitle}>Google Calendar</Text>
          <View style={styles.card}>
            <Text style={styles.label}>Google OAuth Client ID</Text>
            <TextInput
              style={styles.input}
              value={form.googleClientId}
              onChangeText={(v) => update("googleClientId", v)}
              placeholder="xxxx.apps.googleusercontent.com"
              placeholderTextColor={C.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <InfoBox text="Optional. When configured, the meeting setup screen will auto-fill title, participants, and agenda from your current Google Calendar event. Create an OAuth client ID at console.cloud.google.com." />
            {form.googleClientId ? (
              <TouchableOpacity
                style={[styles.saveButton, { marginTop: 12, backgroundColor: C.blueDim }]}
                onPress={async () => {
                  const { signInWithGoogle } = await import("./lib/calendar");
                  const token = await signInWithGoogle(form.googleClientId);
                  if (token) {
                    Alert.alert("Connected", "Google Calendar connected successfully.");
                  } else {
                    Alert.alert("Failed", "Could not connect to Google Calendar.");
                  }
                }}
              >
                <Text style={[styles.saveButtonText, { color: C.blue }]}>
                  Connect Calendar
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Email Section */}
          <Text style={styles.sectionTitle}>Email Delivery</Text>
          <View style={styles.card}>
            <Text style={styles.label}>Gmail Address</Text>
            <TextInput
              style={styles.input}
              value={form.gmailAddress}
              onChangeText={(v) => update("gmailAddress", v)}
              placeholder="you@gmail.com"
              placeholderTextColor={C.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>App Password</Text>
            <TextInput
              style={styles.input}
              value={form.gmailAppPassword}
              onChangeText={(v) => update("gmailAppPassword", v)}
              placeholder="xxxx xxxx xxxx xxxx"
              placeholderTextColor={C.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />

            <ExpandableTip title="What is an App Password?">
              {
                "An App Password is a 16-character code that lets PermaScribe send emails through your Gmail account. It is NOT your regular Google password.\n\nTo create one:\n1. Go to myaccount.google.com\n2. Security \u2192 2-Step Verification (must be enabled)\n3. At the bottom, tap \"App passwords\"\n4. Select \"Mail\" and your device\n5. Copy the generated 16-character code\n\nFormat: xxxx xxxx xxxx xxxx"
              }
            </ExpandableTip>

            <View style={styles.fieldSpacer} />
            <Text style={styles.label}>Recipient (optional)</Text>
            <TextInput
              style={styles.input}
              value={form.recipientEmail}
              onChangeText={(v) => update("recipientEmail", v)}
              placeholder="Defaults to your Gmail"
              placeholderTextColor={C.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.hint}>
              Leave blank to send meeting notes to yourself
            </Text>
          </View>

          {/* Save */}
          <TouchableOpacity style={styles.saveButton} onPress={handleSave}>
            <Text style={styles.saveButtonText}>Save Settings</Text>
          </TouchableOpacity>

          {/* Bottom safe area */}
          <View style={styles.scrollBottom} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────

const styles = StyleSheet.create({
  // ── Layout ─────────────────────────────────
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  keyboardView: {
    flex: 1,
  },

  // ── Home Header ────────────────────────────
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: S.lg,
    paddingTop: Platform.OS === "android" ? S.xxxl : S.base,
    paddingBottom: S.base,
    backgroundColor: C.bg,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: C.text,
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    color: C.textMuted,
    marginTop: S.xs,
    letterSpacing: 0.5,
  },
  settingsButton: {
    width: S.xxl,
    height: S.xxl,
    borderRadius: 20,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  settingsIcon: {
    fontSize: 18,
    color: C.textSecondary,
  },

  // ── Settings Header ────────────────────────
  settingsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: S.lg,
    paddingTop: Platform.OS === "android" ? S.xxxl : S.base,
    paddingBottom: S.base,
    backgroundColor: C.bg,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  settingsHeaderTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: C.text,
    letterSpacing: -0.3,
  },
  headerSpacer: {
    width: 56,
  },
  backTouchable: {
    paddingVertical: S.xs,
    paddingRight: S.sm,
  },
  backButton: {
    fontSize: 15,
    color: C.blue,
    fontWeight: "600",
  },

  // ── Home Content ───────────────────────────
  recordArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  statusArea: {
    paddingBottom: S.xxl,
    alignItems: "center",
  },
  actionRow: {
    flexDirection: "row",
    gap: S.md,
    marginTop: S.sm,
  },
  retryButton: {
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    backgroundColor: C.blue,
    borderRadius: S.md,
  },
  retryText: {
    color: "#FFF",
    fontSize: 14,
    fontWeight: "600",
  },
  dismissButton: {
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    backgroundColor: C.surface,
    borderRadius: S.md,
    borderWidth: 1,
    borderColor: C.border,
  },
  dismissText: {
    color: C.textSecondary,
    fontSize: 14,
    fontWeight: "500",
  },
  newRecButton: {
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    backgroundColor: C.surface,
    borderRadius: S.md,
    borderWidth: 1,
    borderColor: C.blue,
    marginTop: S.sm,
  },
  newRecText: {
    color: C.blue,
    fontSize: 14,
    fontWeight: "600",
  },

  // ── Meeting History ───────────────────────
  historySection: {
    paddingHorizontal: S.lg,
    paddingTop: S.base,
  },
  historyHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: S.md,
  },
  historySectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: C.blue,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  historyCount: {
    fontSize: 11,
    color: C.textMuted,
    fontWeight: "600",
  },
  searchInput: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.sm,
    paddingHorizontal: S.md,
    paddingVertical: 10,
    fontSize: 14,
    color: C.text,
    marginBottom: S.md,
  },
  meetingCard: {
    backgroundColor: C.surface,
    borderRadius: S.md,
    padding: S.base,
    marginBottom: S.sm,
    borderWidth: 1,
    borderColor: C.border,
  },
  meetingCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: S.xs,
  },
  meetingSubject: {
    fontSize: 14,
    fontWeight: "600",
    color: C.text,
    flex: 1,
    marginRight: S.sm,
  },
  statusBadge: {
    paddingHorizontal: S.sm,
    paddingVertical: 2,
    borderRadius: S.xs,
  },
  statusCompleted: {
    backgroundColor: C.green + "20",
  },
  statusFailed: {
    backgroundColor: C.red + "20",
  },
  statusPending: {
    backgroundColor: C.blue + "20",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "600",
    color: C.textSecondary,
    textTransform: "uppercase",
  },
  meetingSummary: {
    fontSize: 13,
    color: C.textSecondary,
    lineHeight: 18,
    marginBottom: S.xs,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginBottom: S.xs,
  },
  tagChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: C.blueDim + "40",
    borderRadius: 4,
  },
  tagText: {
    fontSize: 10,
    color: C.blue,
    fontWeight: "600",
  },
  meetingDate: {
    fontSize: 11,
    color: C.textMuted,
  },
  historyHint: {
    fontSize: 11,
    color: C.textMuted,
    textAlign: "center",
    marginTop: S.sm,
  },

  // ── Offline Queue ─────────────────────────
  queueBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: S.lg,
    marginTop: S.base,
    padding: S.base,
    backgroundColor: "#2D1B00",
    borderRadius: S.md,
    borderWidth: 1,
    borderColor: "#F59E0B30",
    gap: S.md,
  },
  queueText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#F59E0B",
  },
  queueHint: {
    fontSize: 11,
    color: "#B87708",
    marginTop: 2,
  },
  queueButton: {
    paddingHorizontal: S.base,
    paddingVertical: S.sm,
    backgroundColor: "#F59E0B",
    borderRadius: S.sm,
  },
  queueButtonText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#000",
  },

  // ── Settings Content ───────────────────────
  loadingText: {
    color: C.textMuted,
    fontSize: 15,
    textAlign: "center",
    marginTop: S.xxl,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: S.lg,
    paddingTop: S.sm,
    paddingBottom: S.base,
  },
  scrollBottom: {
    height: S.xxxl,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: C.blue,
    marginTop: S.lg,
    marginBottom: S.sm,
    marginLeft: S.xs,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: S.md,
    padding: S.base,
    borderWidth: 1,
    borderColor: C.border,
  },
  label: {
    fontSize: 13,
    fontWeight: "500",
    color: C.textSecondary,
    marginBottom: S.sm,
    marginTop: S.base,
  },
  input: {
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.sm,
    paddingHorizontal: S.md,
    paddingVertical: S.md,
    fontSize: 14,
    color: C.text,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
  },
  inputFlex: {
    flex: 1,
  },
  testButton: {
    backgroundColor: C.blueDim,
    borderRadius: S.sm,
    paddingHorizontal: S.base,
    paddingVertical: S.md,
    borderWidth: 1,
    borderColor: C.blue + "30",
  },
  testButtonText: {
    color: C.blue,
    fontSize: 13,
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: C.border,
    marginTop: S.base,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: S.base,
    gap: S.base,
  },
  switchLabelWrap: {
    flex: 1,
  },
  switchLabel: {
    fontSize: 14,
    color: C.textSecondary,
    fontWeight: "500",
  },
  switchHint: {
    fontSize: 11,
    color: C.textMuted,
    marginTop: S.xs,
    lineHeight: 15,
  },
  fallbackFields: {
    marginTop: S.xs,
    paddingTop: S.sm,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  fieldSpacer: {
    height: S.sm,
  },
  hint: {
    fontSize: 11,
    color: C.textMuted,
    marginTop: S.sm,
    lineHeight: 15,
  },
  saveButton: {
    marginTop: S.lg,
    backgroundColor: C.blue,
    borderRadius: S.md,
    paddingVertical: S.base,
    alignItems: "center",
  },
  saveButtonText: {
    color: "#FFF",
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },

  // ── Info Box ───────────────────────────────
  infoBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: C.blueDim + "40",
    borderRadius: S.sm,
    padding: S.md,
    marginTop: S.md,
    gap: S.sm,
    borderWidth: 1,
    borderColor: C.blue + "18",
  },
  infoIcon: {
    fontSize: 11,
    fontWeight: "700",
    color: C.blue,
    backgroundColor: C.blue + "25",
    width: 18,
    height: 18,
    borderRadius: 9,
    textAlign: "center",
    lineHeight: 18,
    overflow: "hidden",
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 17,
  },

  // ── Expandable Tip ─────────────────────────
  tipContainer: {
    backgroundColor: C.surfaceLight,
    borderRadius: S.sm,
    padding: S.md,
    marginTop: S.md,
    borderWidth: 1,
    borderColor: C.border,
  },
  tipHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
  },
  tipIcon: {
    fontSize: 11,
    fontWeight: "700",
    color: C.textSecondary,
    backgroundColor: C.textMuted + "30",
    width: 18,
    height: 18,
    borderRadius: 9,
    textAlign: "center",
    lineHeight: 18,
    overflow: "hidden",
  },
  tipTitle: {
    flex: 1,
    fontSize: 13,
    color: C.textSecondary,
    fontWeight: "500",
  },
  tipChevron: {
    fontSize: 12,
    color: C.textMuted,
  },
  tipBody: {
    fontSize: 12,
    color: C.textMuted,
    lineHeight: 18,
    marginTop: S.md,
    paddingTop: S.md,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
});
