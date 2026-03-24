import { getTemplate } from "./templates";

export interface SummaryResult {
  subject: string;
  summary: string;
  detailed_summary: string;
  action_items: string;
}

function extractJSON(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "");
  cleaned = cleaned.replace(/\s*```\s*$/, "");
  return cleaned.trim();
}

export interface SummarizeOptions {
  templateId?: string;
  meetingTitle?: string;
  participants?: string;
  agenda?: string;
}

export async function summarize(
  transcript: string,
  endpoint: string,
  apiKey: string,
  model: string,
  options?: SummarizeOptions
): Promise<SummaryResult> {
  const today = new Date().toISOString().split("T")[0];
  const template = getTemplate(options?.templateId || "general");

  // Build context block
  let contextBlock = "";
  if (options?.meetingTitle || options?.participants || options?.agenda) {
    const parts: string[] = [];
    if (options.meetingTitle) parts.push(`Meeting Title: ${options.meetingTitle}`);
    if (options.participants) parts.push(`Participants: ${options.participants}`);
    if (options.agenda) parts.push(`Agenda/Notes: ${options.agenda}`);
    contextBlock = `\n\nMeeting Context:\n${parts.join("\n")}`;
  }

  const systemPrompt = `You are a professional meeting summarizer. You will receive a meeting transcript${contextBlock ? " with context" : ""} and must analyze it carefully.

${template.prompt}

Return a JSON object with exactly these four string fields:

1. "subject" - Format: "${today} \u2014 " followed by a concise 5-10 word description of the meeting's core topic${options?.meetingTitle ? ` (the meeting was titled "${options.meetingTitle}")` : ""}
2. "summary" - A clear 2-3 sentence executive overview of what was discussed
3. "detailed_summary" - The thorough breakdown as described above, as plain text with numbered points
4. "action_items" - A list of action items, each on a new line:
   - [Assignee] Task description (Deadline if mentioned)
   If no action items found, return "No action items identified."

CRITICAL RULES:
- Return ONLY the JSON object
- NO markdown fences, NO code blocks
- All four values must be plain text strings, not nested objects`;

  const userMessage = contextBlock
    ? `${contextBlock}\n\nMeeting Transcript:\n\n${transcript}`
    : `Meeting Transcript:\n\n${transcript}`;

  const response = await fetch(`${endpoint}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`LLM request failed (${response.status}): ${err}`);
  }

  const data = await response.json();
  const content = data.choices[0].message.content;
  const cleaned = extractJSON(content);

  try {
    const parsed = JSON.parse(cleaned);
    return {
      subject: String(parsed.subject || `${today} \u2014 Meeting Summary`),
      summary: String(parsed.summary || ""),
      detailed_summary: String(parsed.detailed_summary || ""),
      action_items: String(parsed.action_items || "No action items identified."),
    };
  } catch {
    return {
      subject: `${today} \u2014 Meeting Summary`,
      summary: content.slice(0, 300),
      detailed_summary: content,
      action_items: "No action items identified.",
    };
  }
}
