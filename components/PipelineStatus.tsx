import React from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { PipelineStep } from "../lib/pipeline";

interface Props {
  currentStep: PipelineStep;
  error?: string;
}

const STEPS: { key: PipelineStep; label: string; icon: string }[] = [
  { key: "transcribing", label: "Transcribing audio", icon: "1" },
  { key: "editing", label: "Review transcript", icon: "2" },
  { key: "summarizing", label: "Generating summary", icon: "3" },
  { key: "emailing", label: "Sending email", icon: "4" },
];

export default function PipelineStatus({ currentStep, error }: Props) {
  if (currentStep === "idle") return null;

  const stepOrder = STEPS.map((s) => s.key);
  const currentIndex = stepOrder.indexOf(currentStep);

  return (
    <View style={styles.container}>
      <View style={styles.stepsCard}>
        {STEPS.map((step, index) => {
          const isDone =
            currentStep === "done" ||
            (currentIndex > index && currentStep !== "error");
          const isActive = step.key === currentStep;
          const isPending = !isDone && !isActive;
          const isLast = index === STEPS.length - 1;

          return (
            <View key={step.key}>
              <View style={styles.stepRow}>
                <View
                  style={[
                    styles.indicator,
                    isDone && styles.indicatorDone,
                    isActive && styles.indicatorActive,
                  ]}
                >
                  {isDone ? (
                    <Text style={styles.checkmark}>{"\u2713"}</Text>
                  ) : isActive ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.stepNumber}>{step.icon}</Text>
                  )}
                </View>
                <View style={styles.labelWrap}>
                  <Text
                    style={[
                      styles.stepLabel,
                      isDone && styles.stepDone,
                      isActive && styles.stepActive,
                      isPending && styles.stepPending,
                    ]}
                  >
                    {step.label}
                  </Text>
                </View>
              </View>
              {!isLast && (
                <View style={styles.connectorWrap}>
                  <View
                    style={[
                      styles.connector,
                      isDone && styles.connectorDone,
                    ]}
                  />
                </View>
              )}
            </View>
          );
        })}
      </View>

      {currentStep === "done" && (
        <View style={styles.doneBox}>
          <Text style={styles.doneIcon}>{"\u2713"}</Text>
          <Text style={styles.doneText}>Email sent successfully</Text>
        </View>
      )}

      {currentStep === "error" && error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    width: "100%",
  },
  stepsCard: {
    backgroundColor: "#0C1322",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1C2840",
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  connectorWrap: {
    paddingLeft: 15,
    height: 16,
    justifyContent: "center",
  },
  connector: {
    width: 2,
    height: 16,
    backgroundColor: "#1C2840",
    borderRadius: 1,
  },
  connectorDone: {
    backgroundColor: "#22C55E40",
  },
  indicator: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#0F1520",
    borderWidth: 1.5,
    borderColor: "#1C2840",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  indicatorDone: {
    backgroundColor: "#0D3B1E",
    borderColor: "#22C55E",
  },
  indicatorActive: {
    backgroundColor: "#0D2B5E",
    borderColor: "#1A6FE8",
  },
  checkmark: {
    fontSize: 14,
    color: "#22C55E",
    fontWeight: "700",
  },
  stepNumber: {
    fontSize: 13,
    color: "#3D4F6F",
    fontWeight: "600",
  },
  labelWrap: {
    flex: 1,
  },
  stepLabel: {
    fontSize: 14,
    color: "#6B7FA3",
    fontWeight: "500",
  },
  stepDone: {
    color: "#22C55E",
  },
  stepActive: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  stepPending: {
    color: "#3D4F6F",
  },
  doneBox: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#0D3B1E",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#22C55E20",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  doneIcon: {
    fontSize: 14,
    color: "#22C55E",
    fontWeight: "700",
  },
  doneText: {
    color: "#22C55E",
    fontSize: 14,
    fontWeight: "600",
  },
  errorBox: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#3B0D0D",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EF444420",
  },
  errorText: {
    color: "#F87171",
    fontSize: 13,
    lineHeight: 18,
  },
});
