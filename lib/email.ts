export async function sendEmail(
  serverUrl: string,
  to: string,
  subject: string,
  body: string,
  smtpUser: string,
  smtpPass: string,
  summary?: string,
  detailedSummary?: string,
  actionItems?: string,
  transcript?: string
): Promise<void> {
  const response = await fetch(`${serverUrl}/send-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "ngrok-skip-browser-warning": "true",
    },
    body: JSON.stringify({
      to,
      subject,
      body,
      smtp_user: smtpUser,
      smtp_pass: smtpPass,
      summary: summary || "",
      detailed_summary: detailedSummary || "",
      action_items: actionItems || "",
      transcript: transcript || "",
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      err.error || `Email send failed (${response.status})`
    );
  }
}
