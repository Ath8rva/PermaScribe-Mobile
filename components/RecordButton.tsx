import React, { useEffect, useRef } from "react";
import {
  TouchableOpacity,
  View,
  Text,
  Animated,
  StyleSheet,
} from "react-native";

interface Props {
  isRecording: boolean;
  isPaused: boolean;
  duration: number;
  disabled: boolean;
  audioLevel: number; // 0-1
  onPress: () => void;
  onPause: () => void;
  onMarkMoment?: () => void;
  momentCount?: number;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export default function RecordButton({
  isRecording,
  isPaused,
  duration,
  disabled,
  audioLevel,
  onPress,
  onPause,
  onMarkMoment,
  momentCount = 0,
}: Props) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    if (isRecording && !isPaused) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.12,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      );
      const glow = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 0.8,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0.3,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      glow.start();
      return () => {
        pulse.stop();
        glow.stop();
      };
    } else {
      pulseAnim.setValue(1);
      glowAnim.setValue(0.3);
    }
  }, [isRecording, isPaused]);

  // Audio level bars
  const levelBars = isRecording && !isPaused ? (
    <View style={styles.levelContainer}>
      {[0.3, 0.5, 0.7, 0.9, 0.7, 0.5, 0.3].map((threshold, i) => (
        <View
          key={i}
          style={[
            styles.levelBar,
            {
              height: 6 + (audioLevel > threshold ? (audioLevel - threshold) * 30 : 0),
              backgroundColor: audioLevel > threshold ? "#1A6FE8" : "#1C2840",
            },
          ]}
        />
      ))}
    </View>
  ) : null;

  return (
    <View style={styles.container}>
      <View style={styles.ringWrapper}>
        <Animated.View
          style={[
            styles.glowRing,
            isRecording && !isPaused && {
              opacity: glowAnim,
              borderColor: "#1A6FE8",
            },
          ]}
        />
        <Animated.View
          style={[
            styles.outerRing,
            isRecording && !isPaused && styles.outerRingActive,
            isPaused && styles.outerRingPaused,
            { transform: [{ scale: pulseAnim }] },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.button,
              isRecording && !isPaused && styles.buttonRecording,
              isPaused && styles.buttonPaused,
              disabled && styles.buttonDisabled,
            ]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.7}
          >
            {isRecording ? (
              <View style={styles.stopIcon} />
            ) : (
              <View style={styles.micIconWrap}>
                <View style={styles.micBar} />
                <View style={styles.micArc} />
                <View style={styles.micBase} />
              </View>
            )}
          </TouchableOpacity>
        </Animated.View>
      </View>

      {levelBars}

      <Text style={[styles.timerText, isRecording && styles.timerTextActive]}>
        {isRecording ? formatTime(duration) : "Tap to record"}
      </Text>

      {isRecording && (
        <View style={styles.controlsRow}>
          <TouchableOpacity style={styles.pauseButton} onPress={onPause}>
            <Text style={styles.pauseText}>
              {isPaused ? "Resume" : "Pause"}
            </Text>
          </TouchableOpacity>
          {onMarkMoment && (
            <TouchableOpacity style={styles.momentButton} onPress={onMarkMoment}>
              <Text style={styles.momentText}>
                {"\u2605"} {momentCount > 0 ? momentCount : "Mark"}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.stopButton}
            onPress={onPress}
          >
            <Text style={styles.stopText}>Stop</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isRecording && !disabled && (
        <Text style={styles.hint}>Tap to record</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
  ringWrapper: {
    alignItems: "center",
    justifyContent: "center",
    width: 184,
    height: 184,
  },
  glowRing: {
    position: "absolute",
    width: 184,
    height: 184,
    borderRadius: 92,
    borderWidth: 1.5,
    borderColor: "transparent",
    opacity: 0,
  },
  outerRing: {
    width: 152,
    height: 152,
    borderRadius: 76,
    backgroundColor: "transparent",
    borderWidth: 2,
    borderColor: "#1C2840",
    alignItems: "center",
    justifyContent: "center",
  },
  outerRingActive: {
    borderColor: "#E8341A",
  },
  outerRingPaused: {
    borderColor: "#F59E0B",
  },
  button: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#1A6FE8",
    alignItems: "center",
    justifyContent: "center",
    elevation: 12,
    shadowColor: "#1A6FE8",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
  },
  buttonRecording: {
    backgroundColor: "#E8341A",
    shadowColor: "#E8341A",
  },
  buttonPaused: {
    backgroundColor: "#F59E0B",
    shadowColor: "#F59E0B",
  },
  buttonDisabled: {
    backgroundColor: "#1C2840",
    shadowOpacity: 0,
  },
  stopIcon: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "#FFFFFF",
  },
  micIconWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  micBar: {
    width: 16,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
  micArc: {
    width: 28,
    height: 14,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    borderWidth: 2.5,
    borderTopWidth: 0,
    borderColor: "#FFFFFF",
    marginTop: 2,
  },
  micBase: {
    width: 2.5,
    height: 6,
    backgroundColor: "#FFFFFF",
    marginTop: 1,
  },
  levelContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    height: 24,
    gap: 3,
    marginTop: 12,
  },
  levelBar: {
    width: 4,
    borderRadius: 2,
    minHeight: 6,
  },
  timerText: {
    marginTop: 16,
    fontSize: 16,
    color: "#6B7FA3",
    fontWeight: "500",
    letterSpacing: 0.5,
  },
  timerTextActive: {
    fontSize: 24,
    fontWeight: "600",
    color: "#FFFFFF",
    letterSpacing: 1,
    fontVariant: ["tabular-nums"],
  },
  controlsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  pauseButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "#1C2840",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#F59E0B40",
  },
  pauseText: {
    color: "#F59E0B",
    fontSize: 14,
    fontWeight: "600",
  },
  momentButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#1C2840",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#F59E0B40",
  },
  momentText: {
    color: "#F59E0B",
    fontSize: 14,
    fontWeight: "600",
  },
  stopButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "#1C2840",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E8341A40",
  },
  stopText: {
    color: "#E8341A",
    fontSize: 14,
    fontWeight: "600",
  },
  hint: {
    marginTop: 8,
    fontSize: 12,
    color: "#3D4F6F",
    letterSpacing: 0.3,
  },
});
