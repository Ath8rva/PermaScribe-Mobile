import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from "react-native";
import { Audio } from "expo-av";
import { TranscriptSegment } from "../lib/transcribe";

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
  transcript: string;
  segments: TranscriptSegment[];
  audioUri: string;
  onContinue: (editedTranscript: string) => void;
  onSkip: () => void;
}

function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

export default function TranscriptEditor({
  transcript,
  segments,
  audioUri,
  onContinue,
  onSkip,
}: Props) {
  const [editedText, setEditedText] = useState(transcript);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackPosition, setPlaybackPosition] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    return () => {
      // Cleanup sound on unmount
      if (soundRef.current) {
        soundRef.current.unloadAsync();
      }
    };
  }, []);

  const togglePlayback = async () => {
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

    // Load and play
    const { sound } = await Audio.Sound.createAsync(
      { uri: audioUri },
      { shouldPlay: true },
      (status) => {
        if (status.isLoaded) {
          setPlaybackPosition(status.positionMillis / 1000);
          setPlaybackDuration((status.durationMillis || 0) / 1000);
          if (status.didJustFinish) {
            setIsPlaying(false);
          }
        }
      }
    );
    soundRef.current = sound;
    setIsPlaying(true);
  };

  const seekTo = async (seconds: number) => {
    if (soundRef.current) {
      await soundRef.current.setPositionAsync(seconds * 1000);
    } else {
      // Load first, then seek
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUri },
        { positionMillis: seconds * 1000 },
        (status) => {
          if (status.isLoaded) {
            setPlaybackPosition(status.positionMillis / 1000);
            setPlaybackDuration((status.durationMillis || 0) / 1000);
          }
        }
      );
      soundRef.current = sound;
    }
  };

  // Find which segment is currently playing
  const activeSegmentIndex = segments.findIndex(
    (s) => playbackPosition >= s.start && playbackPosition <= s.end
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Edit Transcript</Text>
        <Text style={styles.subtitle}>
          Review and edit before generating summary
        </Text>
      </View>

      {/* Audio Player */}
      <View style={styles.playerCard}>
        <TouchableOpacity style={styles.playButton} onPress={togglePlayback}>
          <Text style={styles.playIcon}>{isPlaying ? "\u23F8" : "\u25B6"}</Text>
        </TouchableOpacity>
        <View style={styles.playerInfo}>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressFill,
                {
                  width:
                    playbackDuration > 0
                      ? `${(playbackPosition / playbackDuration) * 100}%`
                      : "0%",
                },
              ]}
            />
          </View>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>
              {formatTimestamp(playbackPosition)}
            </Text>
            <Text style={styles.timeText}>
              {formatTimestamp(playbackDuration)}
            </Text>
          </View>
        </View>
      </View>

      {/* Segments with timestamps (tap to seek) */}
      {segments.length > 0 && (
        <ScrollView style={styles.segmentsList} nestedScrollEnabled>
          {segments.map((seg, i) => (
            <TouchableOpacity
              key={i}
              style={[
                styles.segmentRow,
                i === activeSegmentIndex && styles.segmentActive,
              ]}
              onPress={() => seekTo(seg.start)}
              activeOpacity={0.7}
            >
              <Text style={styles.segmentTime}>
                {formatTimestamp(seg.start)}
              </Text>
              <View style={{ flex: 1 }}>
                {seg.speaker ? (
                  <Text style={styles.speakerLabel}>{seg.speaker}</Text>
                ) : null}
                <Text
                  style={[
                    styles.segmentText,
                    i === activeSegmentIndex && styles.segmentTextActive,
                  ]}
                >
                  {seg.text}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Editable transcript */}
      <View style={styles.editorCard}>
        <Text style={styles.editorLabel}>Full Transcript (editable)</Text>
        <TextInput
          style={styles.editorInput}
          value={editedText}
          onChangeText={setEditedText}
          multiline
          textAlignVertical="top"
          autoCorrect={false}
        />
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.skipButton}
          onPress={() => onSkip()}
        >
          <Text style={styles.skipText}>Skip Editing</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.continueButton}
          onPress={() => {
            if (soundRef.current) {
              soundRef.current.unloadAsync();
              soundRef.current = null;
            }
            onContinue(editedText);
          }}
        >
          <Text style={styles.continueText}>Continue</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
    paddingTop: 48,
  },
  header: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: C.text,
  },
  subtitle: {
    fontSize: 13,
    color: C.textMuted,
    marginTop: 4,
  },
  playerCard: {
    flexDirection: "row",
    alignItems: "center",
    margin: 16,
    padding: 12,
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    gap: 12,
  },
  playButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  playIcon: {
    fontSize: 18,
    color: "#FFF",
  },
  playerInfo: {
    flex: 1,
  },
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
  timeText: {
    fontSize: 11,
    color: C.textMuted,
    fontVariant: ["tabular-nums"],
  },
  segmentsList: {
    maxHeight: 160,
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  segmentRow: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    gap: 10,
  },
  segmentActive: {
    backgroundColor: C.blueDim + "40",
  },
  segmentTime: {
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
  segmentText: {
    fontSize: 13,
    color: C.textSecondary,
    lineHeight: 18,
  },
  segmentTextActive: {
    color: C.text,
    fontWeight: "500",
  },
  editorCard: {
    flex: 1,
    margin: 16,
    marginTop: 8,
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
  },
  editorLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: C.blue,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  editorInput: {
    flex: 1,
    fontSize: 14,
    color: C.text,
    lineHeight: 22,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    padding: 16,
    paddingBottom: 32,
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
  skipText: {
    color: C.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  continueButton: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: C.blue,
    borderRadius: 10,
    alignItems: "center",
  },
  continueText: {
    color: "#FFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
