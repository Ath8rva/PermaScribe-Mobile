import React, { useState, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { loadSettings } from "../lib/settings";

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

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
}

interface Props {
  onBack: () => void;
}

export default function AskMeetings({ onBack }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const handleSend = async () => {
    const question = input.trim();
    if (!question || loading) return;

    setInput("");
    const userMsg: Message = { role: "user", content: question };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const settings = await loadSettings();

      // Step 1: Query ChromaDB for relevant context
      const ragRes = await fetch(`${settings.serverUrl}/rag/query`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({ question, n_results: 5 }),
      });

      if (!ragRes.ok) {
        const errData = await ragRes.json().catch(() => ({}));
        throw new Error((errData as any).error || "Failed to query meetings. Make sure chromadb is installed on the server: pip install chromadb");
      }
      const ragData = await ragRes.json();

      // Step 2: Build context from RAG results
      const contextParts = (ragData.contexts || []).map(
        (c: any) => `[From: ${c.subject}]\n${c.text}`
      );
      const context = contextParts.join("\n\n---\n\n");
      const sources = ragData.meetings_referenced || [];

      // Step 3: Ask LLM with context
      const systemPrompt = `You are an AI assistant that answers questions about past meetings. You have access to meeting transcripts and summaries. Answer based ONLY on the provided context. If the context doesn't contain the answer, say so.

Be concise and specific. Reference which meeting the information comes from when relevant.`;

      const llmRes = await fetch(`${settings.llmEndpoint}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(settings.llmApiKey
            ? { Authorization: `Bearer ${settings.llmApiKey}` }
            : {}),
        },
        body: JSON.stringify({
          model: settings.llmModel,
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content: `Context from past meetings:\n\n${context}\n\nQuestion: ${question}`,
            },
          ],
          temperature: 0.3,
        }),
      });

      if (!llmRes.ok) throw new Error("LLM request failed");
      const llmData = await llmRes.json();
      const answer = llmData.choices[0].message.content;

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: answer, sources },
      ]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Error: ${e instanceof Error ? e.message : String(e)}`,
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.backButton}>{"\u2190"} Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ask Your Meetings</Text>
        <View style={{ width: 50 }} />
      </View>

      {/* Messages */}
      <ScrollView
        ref={scrollRef}
        style={styles.messagesList}
        contentContainerStyle={styles.messagesContent}
      >
        {messages.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>?</Text>
            <Text style={styles.emptyTitle}>Ask anything about your meetings</Text>
            <Text style={styles.emptyHint}>
              "What did we decide about pricing?"{"\n"}
              "Who was assigned the marketing task?"{"\n"}
              "Summarize last week's standups"
            </Text>
          </View>
        )}

        {messages.map((msg, i) => (
          <View
            key={i}
            style={[
              styles.messageBubble,
              msg.role === "user" ? styles.userBubble : styles.assistantBubble,
            ]}
          >
            <Text
              style={[
                styles.messageText,
                msg.role === "user" && styles.userText,
              ]}
            >
              {msg.content}
            </Text>
            {msg.sources && msg.sources.length > 0 && (
              <View style={styles.sourcesRow}>
                <Text style={styles.sourcesLabel}>Sources: </Text>
                <Text style={styles.sourcesText}>
                  {msg.sources.join(", ")}
                </Text>
              </View>
            )}
          </View>
        ))}

        {loading && (
          <View style={[styles.messageBubble, styles.assistantBubble]}>
            <ActivityIndicator size="small" color={C.blue} />
          </View>
        )}
      </ScrollView>

      {/* Input */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask about your meetings..."
          placeholderTextColor={C.textMuted}
          returnKeyType="send"
          onSubmitEditing={handleSend}
          editable={!loading}
        />
        <TouchableOpacity
          style={[styles.sendButton, (!input.trim() || loading) && styles.sendDisabled]}
          onPress={handleSend}
          disabled={!input.trim() || loading}
        >
          <Text style={styles.sendText}>{"\u2191"}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backButton: { fontSize: 15, color: C.blue, fontWeight: "600" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: C.text },
  messagesList: { flex: 1 },
  messagesContent: { padding: 16, paddingBottom: 8 },
  emptyState: {
    alignItems: "center",
    paddingTop: 80,
    paddingHorizontal: 32,
  },
  emptyIcon: {
    fontSize: 32,
    color: C.blue,
    fontWeight: "700",
    backgroundColor: C.blueDim,
    width: 56,
    height: 56,
    borderRadius: 28,
    textAlign: "center",
    lineHeight: 56,
    overflow: "hidden",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: C.text,
    textAlign: "center",
    marginBottom: 12,
  },
  emptyHint: {
    fontSize: 13,
    color: C.textMuted,
    textAlign: "center",
    lineHeight: 22,
  },
  messageBubble: {
    maxWidth: "85%",
    padding: 12,
    borderRadius: 16,
    marginBottom: 8,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: C.blue,
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    alignSelf: "flex-start",
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 14,
    color: C.textSecondary,
    lineHeight: 20,
  },
  userText: {
    color: "#FFFFFF",
  },
  sourcesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  sourcesLabel: {
    fontSize: 11,
    color: C.textMuted,
    fontWeight: "600",
  },
  sourcesText: {
    fontSize: 11,
    color: C.blue,
    flex: 1,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: C.border,
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    color: C.text,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: {
    backgroundColor: C.border,
  },
  sendText: {
    fontSize: 18,
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
