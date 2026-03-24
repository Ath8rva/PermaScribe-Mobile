import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { BUILT_IN_TEMPLATES, SummaryTemplate } from "../lib/templates";
import { getStoredToken, getCurrentEvent } from "../lib/calendar";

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
};

export interface MeetingContext {
  title: string;
  participants: string;
  agenda: string;
  templateId: string;
}

interface Props {
  onStart: (context: MeetingContext) => void;
  onSkip: () => void;
}

export default function MeetingSetup({ onStart, onSkip }: Props) {
  const [title, setTitle] = useState("");
  const [participants, setParticipants] = useState("");
  const [agenda, setAgenda] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState("general");
  const [loadingCalendar, setLoadingCalendar] = useState(false);

  // Auto-fill from Google Calendar if signed in
  useEffect(() => {
    (async () => {
      const token = await getStoredToken();
      if (!token) return;
      setLoadingCalendar(true);
      try {
        const event = await getCurrentEvent(token);
        if (event) {
          if (event.title) setTitle(event.title);
          if (event.attendees.length > 0) setParticipants(event.attendees.join(", "));
          if (event.description) setAgenda(event.description);
        }
      } catch {}
      setLoadingCalendar(false);
    })();
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Meeting Setup</Text>
        <Text style={styles.headerSub}>Optional — helps generate better summaries</Text>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Template Selection */}
        <Text style={styles.sectionTitle}>Meeting Type</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.templateScroll}
          contentContainerStyle={styles.templateScrollContent}
        >
          {BUILT_IN_TEMPLATES.map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[
                styles.templateChip,
                selectedTemplate === t.id && styles.templateChipActive,
              ]}
              onPress={() => setSelectedTemplate(t.id)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.templateChipText,
                  selectedTemplate === t.id && styles.templateChipTextActive,
                ]}
              >
                {t.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <Text style={styles.templateDesc}>
          {BUILT_IN_TEMPLATES.find((t) => t.id === selectedTemplate)?.description}
        </Text>

        {/* Meeting Details */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={styles.sectionTitle}>Details</Text>
          {loadingCalendar && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 16 }}>
              <ActivityIndicator size="small" color={C.blue} />
              <Text style={{ fontSize: 11, color: C.textMuted }}>Loading from calendar...</Text>
            </View>
          )}
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Meeting Title</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g., Q1 Planning Session"
            placeholderTextColor={C.textMuted}
            autoCapitalize="words"
          />

          <Text style={styles.label}>Participants</Text>
          <TextInput
            style={styles.input}
            value={participants}
            onChangeText={setParticipants}
            placeholder="e.g., John, Sarah, Mike"
            placeholderTextColor={C.textMuted}
            autoCapitalize="words"
          />

          <Text style={styles.label}>Agenda / Notes</Text>
          <TextInput
            style={[styles.input, styles.inputMultiline]}
            value={agenda}
            onChangeText={setAgenda}
            placeholder="Topics to discuss, context..."
            placeholderTextColor={C.textMuted}
            multiline
            textAlignVertical="top"
            numberOfLines={4}
          />
        </View>

        {/* Actions */}
        <View style={styles.actions}>
          <TouchableOpacity style={styles.skipButton} onPress={onSkip}>
            <Text style={styles.skipText}>Skip & Record</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.startButton}
            onPress={() =>
              onStart({
                title,
                participants,
                agenda,
                templateId: selectedTemplate,
              })
            }
          >
            <Text style={styles.startText}>Start Recording</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg, paddingTop: 48 },
  header: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: { fontSize: 20, fontWeight: "700", color: C.text },
  headerSub: { fontSize: 13, color: C.textMuted, marginTop: 4 },
  scrollView: { flex: 1 },
  scrollContent: { padding: 24 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: C.blue,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginTop: 20,
    marginBottom: 12,
  },
  templateScroll: { marginHorizontal: -24 },
  templateScrollContent: { paddingHorizontal: 24, gap: 8 },
  templateChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: C.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
  },
  templateChipActive: {
    backgroundColor: C.blueDim,
    borderColor: C.blue,
  },
  templateChipText: {
    fontSize: 13,
    color: C.textSecondary,
    fontWeight: "500",
  },
  templateChipTextActive: {
    color: C.blue,
    fontWeight: "600",
  },
  templateDesc: {
    fontSize: 12,
    color: C.textMuted,
    marginTop: 8,
    lineHeight: 17,
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  label: {
    fontSize: 13,
    fontWeight: "500",
    color: C.textSecondary,
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
    color: C.text,
  },
  inputMultiline: {
    minHeight: 80,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 24,
  },
  skipButton: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: C.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
  },
  skipText: { color: C.textSecondary, fontSize: 14, fontWeight: "600" },
  startButton: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: C.blue,
    borderRadius: 10,
    alignItems: "center",
  },
  startText: { color: "#FFF", fontSize: 14, fontWeight: "700" },
});
