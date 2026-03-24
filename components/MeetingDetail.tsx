import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Share,
  Alert,
} from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/next";
import { Meeting } from "../lib/database";
import { TranscriptSegment } from "../lib/transcribe";
import { loadSettings } from "../lib/settings";

const C = {
  bg: "#060A10",
  surface: "#0C1322",
  border: "#1C2840",
  blue: "#1A6FE8",
  blueDim: "#0D2B5E",
  green: "#22C55E",
  text: "#FFFFFF",
  textSecondary: "#6B7FA3",
  textMuted: "#3D4F6F",
};

interface Props {
  meeting: Meeting;
  onBack: () => void;
}

function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export default function MeetingDetail({ meeting, onBack }: Props) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);
  const segments: TranscriptSegment[] = (() => {
    try { return JSON.parse(meeting.segments_json || "[]"); }
    catch { return []; }
  })();

  useEffect(() => {
    return () => {
      if (soundRef.current) soundRef.current.unloadAsync();
    };
  }, []);

  const togglePlayback = async () => {
    if (!meeting.audio_uri) return;

    if (isPlaying && soundRef.current) {
      await soundRef.current.pauseAsync();
      setIsPlaying(false);
      return;
    }
    if (soundRef.current) {
      await soundRef.current.playAsync();
      setIsPlaying(true);
      return;
    }
    const { sound } = await Audio.Sound.createAsync(
      { uri: meeting.audio_uri },
      { shouldPlay: true },
      (status) => {
        if (status.isLoaded) {
          setPosition(status.positionMillis / 1000);
          setDuration((status.durationMillis || 0) / 1000);
          if (status.didJustFinish) setIsPlaying(false);
        }
      }
    );
    soundRef.current = sound;
    setIsPlaying(true);
  };

  const seekTo = async (seconds: number) => {
    if (soundRef.current) {
      await soundRef.current.setPositionAsync(seconds * 1000);
    }
  };

  const [exporting, setExporting] = useState(false);

  const handleShare = async () => {
    try {
      await Share.share({
        title: meeting.subject,
        message: `${meeting.subject}\n\n${meeting.summary}\n\n${meeting.detailed_summary}`,
      });
    } catch {}
  };

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const settings = await loadSettings();
      const res = await fetch(`${settings.serverUrl}/generate-pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({
          subject: meeting.subject,
          summary: meeting.summary,
          detailed_summary: meeting.detailed_summary,
          action_items: meeting.action_items,
          transcript: meeting.transcript,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any).error || `PDF generation failed`);
      }
      // Share the PDF via system share sheet
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = (reader.result as string).split(",")[1];
        const tempPath = `${FileSystem.Paths.cache}/permascribe-${Date.now()}.pdf`;
        const file = new FileSystem.File(tempPath);
        file.write(base64);
        await Share.share({ url: `file://${tempPath}`, title: meeting.subject });
      };
      reader.readAsDataURL(blob);
    } catch (e) {
      Alert.alert("PDF Export Failed", e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  };

  const activeSegIdx = segments.findIndex(
    (s) => position >= s.start && position <= s.end
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => {
          if (soundRef.current) soundRef.current.unloadAsync();
          onBack();
        }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.backButton}>{"\u2190"} Back</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: "row", gap: 16 }}>
          <TouchableOpacity onPress={handleExportPDF} disabled={exporting}>
            <Text style={[styles.shareButton, exporting && { opacity: 0.5 }]}>
              {exporting ? "..." : "PDF"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleShare}>
            <Text style={styles.shareButton}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.subject}>{meeting.subject}</Text>
        <Text style={styles.date}>{meeting.date}</Text>

        {/* Audio Player */}
        {meeting.audio_uri ? (
          <View style={styles.playerCard}>
            <TouchableOpacity style={styles.playButton} onPress={togglePlayback}>
              <Text style={styles.playIcon}>{isPlaying ? "\u23F8" : "\u25B6"}</Text>
            </TouchableOpacity>
            <View style={styles.playerInfo}>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, {
                  width: duration > 0 ? `${(position / duration) * 100}%` : "0%",
                }]} />
              </View>
              <View style={styles.timeRow}>
                <Text style={styles.timeText}>{formatTimestamp(position)}</Text>
                <Text style={styles.timeText}>{formatTimestamp(duration)}</Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* Summary */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Summary</Text>
          <Text style={styles.bodyText}>{meeting.summary}</Text>
        </View>

        {/* Action Items */}
        {meeting.action_items && meeting.action_items !== "No action items identified." && (
          <View style={styles.actionCard}>
            <Text style={styles.actionLabel}>Action Items</Text>
            <Text style={styles.bodyText}>{meeting.action_items}</Text>
          </View>
        )}

        {/* Detailed Breakdown */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Detailed Breakdown</Text>
          <Text style={styles.bodyText}>{meeting.detailed_summary}</Text>
        </View>

        {/* Transcript with timestamps */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Full Transcript</Text>
          {segments.length > 0 ? (
            segments.map((seg, i) => (
              <TouchableOpacity
                key={i}
                style={[styles.segRow, i === activeSegIdx && styles.segActive]}
                onPress={() => seekTo(seg.start)}
                activeOpacity={0.7}
              >
                <Text style={styles.segTime}>{formatTimestamp(seg.start)}</Text>
                <View style={{ flex: 1 }}>
                  {seg.speaker ? (
                    <Text style={styles.speakerLabel}>{seg.speaker}</Text>
                  ) : null}
                  <Text style={[styles.segText, i === activeSegIdx && styles.segTextActive]}>
                    {seg.text}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.transcriptText}>{meeting.transcript}</Text>
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backButton: { fontSize: 15, color: C.blue, fontWeight: "600" },
  shareButton: { fontSize: 14, color: C.blue, fontWeight: "600" },
  scrollView: { flex: 1 },
  scrollContent: { padding: 24 },
  subject: { fontSize: 20, fontWeight: "700", color: C.text, marginBottom: 4 },
  date: { fontSize: 13, color: C.textMuted, marginBottom: 20 },
  playerCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    gap: 12,
    marginBottom: 16,
  },
  playButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  playIcon: { fontSize: 18, color: "#FFF" },
  playerInfo: { flex: 1 },
  progressBar: {
    height: 4,
    backgroundColor: C.border,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: C.blue,
    borderRadius: 2,
  },
  timeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  timeText: { fontSize: 11, color: C.textMuted, fontVariant: ["tabular-nums"] },
  card: {
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  actionCard: {
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: C.green + "30",
    borderLeftWidth: 3,
    borderLeftColor: C.green,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: C.blue,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: C.green,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  bodyText: { fontSize: 14, color: C.textSecondary, lineHeight: 22 },
  transcriptText: { fontSize: 13, color: C.textMuted, lineHeight: 20 },
  segRow: {
    flexDirection: "row",
    paddingVertical: 6,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  segActive: { backgroundColor: C.blueDim + "40", borderRadius: 6, paddingHorizontal: 4 },
  segTime: {
    fontSize: 11,
    color: C.blue,
    fontVariant: ["tabular-nums"],
    width: 40,
    paddingTop: 2,
  },
  speakerLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: C.blue,
    letterSpacing: 0.5,
    marginBottom: 2,
    textTransform: "uppercase",
  },
  segText: { fontSize: 13, color: C.textSecondary, lineHeight: 18 },
  segTextActive: { color: C.text, fontWeight: "500" },
});
