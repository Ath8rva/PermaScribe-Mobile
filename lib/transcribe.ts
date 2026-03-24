export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

export interface TranscriptionResult {
  transcript: string;
  segments: TranscriptSegment[];
  language: string;
  duration: number;
  transcription_time: number;
}

export async function transcribe(
  audioUri: string,
  serverUrl: string
): Promise<TranscriptionResult> {
  const formData = new FormData();
  formData.append("audio", {
    uri: audioUri,
    type: "audio/m4a",
    name: "recording.m4a",
  } as any);

  const response = await fetch(`${serverUrl}/transcribe`, {
    method: "POST",
    headers: { "ngrok-skip-browser-warning": "true" },
    body: formData,
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      err.error || `Transcription failed (${response.status})`
    );
  }

  const data = await response.json();
  return {
    transcript: data.transcript,
    segments: data.segments || [],
    language: data.language,
    duration: data.duration,
    transcription_time: data.transcription_time,
  };
}
