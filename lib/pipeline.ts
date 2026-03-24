import { AppSettings } from "./settings";
import { transcribe, TranscriptSegment } from "./transcribe";
import { summarize, SummaryResult, SummarizeOptions } from "./summarize";
import { sendEmail } from "./email";
import { saveMeeting, updateMeeting } from "./database";

export type PipelineStep =
  | "idle"
  | "transcribing"
  | "editing"
  | "summarizing"
  | "emailing"
  | "done"
  | "error";

export interface PipelineState {
  step: PipelineStep;
  error?: string;
  audioUri?: string;
  transcript?: string;
  segments?: TranscriptSegment[];
  summaryResult?: SummaryResult;
  meetingId?: number;
  summarizeOptions?: SummarizeOptions;
}

export type PipelineCallback = (state: PipelineState) => void;

function buildPlainTextBody(
  summary: string,
  detailedSummary: string,
  actionItems: string,
  transcript: string
): string {
  return [
    "SUMMARY",
    "\u2500".repeat(40),
    "",
    summary,
    "",
    "",
    "ACTION ITEMS",
    "\u2500".repeat(40),
    "",
    actionItems,
    "",
    "",
    "DETAILED BREAKDOWN",
    "\u2500".repeat(40),
    "",
    detailedSummary,
    "",
    "",
    "FULL TRANSCRIPT",
    "\u2500".repeat(40),
    "",
    transcript,
  ].join("\n");
}

export async function runPipeline(
  settings: AppSettings,
  onUpdate: PipelineCallback,
  resumeFrom?: PipelineState
): Promise<void> {
  const state: PipelineState = resumeFrom
    ? { ...resumeFrom }
    : { step: "idle" };

  try {
    // Create meeting record in DB if not resuming
    if (!state.meetingId) {
      const today = new Date().toISOString().split("T")[0];
      state.meetingId = await saveMeeting({
        date: today,
        subject: "",
        summary: "",
        detailed_summary: "",
        action_items: "",
        transcript: "",
        segments_json: "[]",
        audio_uri: state.audioUri || "",
        tags: "",
        key_moments_json: "[]",
        template: state.summarizeOptions?.templateId || "general",
        status: "pending",
      });
    }

    // Step 1: Transcribe
    if (!state.transcript) {
      state.step = "transcribing";
      onUpdate({ ...state });
      const result = await transcribe(state.audioUri!, settings.serverUrl);
      state.transcript = result.transcript;
      state.segments = result.segments;
      await updateMeeting(state.meetingId, {
        transcript: state.transcript,
        segments_json: JSON.stringify(result.segments),
      });
      onUpdate({ ...state });
    }

    // Step 1.5: Editing — pause pipeline and wait for user to continue
    // The app will call continuePipeline() after editing
    if (state.step === "editing") {
      // Still in editing mode — don't proceed
      return;
    }

    // If we just finished transcribing, enter editing mode
    if (state.step === "transcribing" && state.transcript) {
      state.step = "editing";
      onUpdate({ ...state });
      return; // Pause here — user will edit and call continuePipeline
    }

    // Step 2: Summarize
    if (!state.summaryResult) {
      state.step = "summarizing";
      onUpdate({ ...state });
      try {
        state.summaryResult = await summarize(
          state.transcript,
          settings.llmEndpoint,
          settings.llmApiKey,
          settings.llmModel,
          state.summarizeOptions
        );
      } catch (e) {
        if (settings.useFallbackOllama) {
          state.summaryResult = await summarize(
            state.transcript,
            settings.ollamaUrl,
            "",
            settings.ollamaModel,
            state.summarizeOptions
          );
        } else {
          throw e;
        }
      }
      await updateMeeting(state.meetingId, {
        subject: state.summaryResult.subject,
        summary: state.summaryResult.summary,
        detailed_summary: state.summaryResult.detailed_summary,
        action_items: state.summaryResult.action_items,
      });
      onUpdate({ ...state });
    }

    // Step 3: Email
    state.step = "emailing";
    onUpdate({ ...state });
    const plainBody = buildPlainTextBody(
      state.summaryResult.summary,
      state.summaryResult.detailed_summary,
      state.summaryResult.action_items,
      state.transcript
    );
    const recipient = settings.recipientEmail || settings.gmailAddress;
    await sendEmail(
      settings.serverUrl,
      recipient,
      state.summaryResult.subject,
      plainBody,
      settings.gmailAddress,
      settings.gmailAppPassword,
      state.summaryResult.summary,
      state.summaryResult.detailed_summary,
      state.summaryResult.action_items,
      state.transcript
    );

    await updateMeeting(state.meetingId, { status: "completed" });

    // Index into RAG (non-fatal)
    try {
      await fetch(`${settings.serverUrl}/rag/index`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({
          meeting_id: state.meetingId,
          subject: state.summaryResult.subject,
          transcript: state.transcript,
          summary: state.summaryResult.summary,
        }),
      });
    } catch {}

    state.step = "done";
    onUpdate({ ...state });
  } catch (error) {
    if (state.meetingId) {
      await updateMeeting(state.meetingId, { status: "failed" }).catch(() => {});
    }
    state.step = "error";
    state.error = error instanceof Error ? error.message : String(error);
    onUpdate({ ...state });
  }
}

// Resume pipeline after transcript editing
export async function continuePipeline(
  settings: AppSettings,
  onUpdate: PipelineCallback,
  state: PipelineState
): Promise<void> {
  // Update transcript in DB if user edited it
  if (state.meetingId && state.transcript) {
    await updateMeeting(state.meetingId, { transcript: state.transcript });
  }
  // Clear the editing step and summaryResult so it re-summarizes with edited text
  const resumed: PipelineState = {
    ...state,
    step: "summarizing",
    summaryResult: undefined,
  };
  await runPipeline(settings, onUpdate, resumed);
}
