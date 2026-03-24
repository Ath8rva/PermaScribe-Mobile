import { saveMeeting, updateMeeting, getMeetings, Meeting } from "./database";
import { loadSettings } from "./settings";
import { runPipeline, PipelineCallback } from "./pipeline";

// Check if the server is reachable
async function isServerReachable(serverUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${serverUrl}/health`, {
      headers: {
        "ngrok-skip-browser-warning": "true",
        "Accept": "application/json",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    // Verify it's actually our server (not ngrok's warning page)
    const data = await res.json();
    return data.status === "ok";
  } catch {
    return false;
  }
}

// Queue a recording for later processing
export async function queueRecording(audioUri: string): Promise<number> {
  const today = new Date().toISOString().split("T")[0];
  return saveMeeting({
    date: today,
    subject: "Queued - awaiting processing",
    summary: "",
    detailed_summary: "",
    action_items: "",
    transcript: "",
    segments_json: "[]",
    audio_uri: audioUri,
    tags: "",
    key_moments_json: "[]",
    template: "general",
    status: "pending",
  });
}

// Get all pending meetings that need processing
export async function getPendingMeetings(): Promise<Meeting[]> {
  const all = await getMeetings(undefined, 100);
  return all.filter((m) => m.status === "pending" && m.audio_uri && !m.transcript);
}

// Process all pending meetings in the queue
export async function processQueue(
  onUpdate?: PipelineCallback
): Promise<{ processed: number; failed: number }> {
  const settings = await loadSettings();
  if (!settings.serverUrl) return { processed: 0, failed: 0 };

  const reachable = await isServerReachable(settings.serverUrl);
  if (!reachable) return { processed: 0, failed: 0 };

  const pending = await getPendingMeetings();
  let processed = 0;
  let failed = 0;

  for (const meeting of pending) {
    try {
      await runPipeline(settings, onUpdate || (() => {}), {
        step: "idle",
        audioUri: meeting.audio_uri,
        meetingId: meeting.id,
      });
      processed++;
    } catch {
      failed++;
    }
  }

  return { processed, failed };
}

export { isServerReachable };
