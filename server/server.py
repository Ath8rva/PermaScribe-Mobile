from flask import Flask, request, jsonify
from faster_whisper import WhisperModel
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import tempfile
import os
import time
import html as html_lib

app = Flask(__name__)

MODEL_SIZE = os.environ.get("WHISPER_MODEL", "large-v3")
DEVICE = os.environ.get("WHISPER_DEVICE", "cuda")
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE", "float16")
DIARIZE_ENABLED = os.environ.get("DIARIZE", "true").lower() == "true"
HF_TOKEN = os.environ.get("HF_TOKEN", "")  # Hugging Face token for pyannote

print(f"Loading faster-whisper model: {MODEL_SIZE} on {DEVICE} ({COMPUTE_TYPE})...")
model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
print("Model loaded.")

# Load pyannote diarization pipeline if enabled
diarize_pipeline = None
if DIARIZE_ENABLED and HF_TOKEN:
    try:
        from pyannote.audio import Pipeline as PyannotePipeline
        print("Loading pyannote speaker diarization model...")
        diarize_pipeline = PyannotePipeline.from_pretrained(
            "pyannote/speaker-diarization-3.1",
            use_auth_token=HF_TOKEN
        )
        import torch
        if torch.cuda.is_available():
            diarize_pipeline.to(torch.device("cuda"))
        print("Diarization model loaded.")
    except Exception as e:
        print(f"Warning: Could not load diarization model: {e}")
        print("Diarization disabled. Set HF_TOKEN and install pyannote.audio to enable.")
elif DIARIZE_ENABLED:
    print("Diarization enabled but HF_TOKEN not set. Set HF_TOKEN env var to enable.")


@app.route("/transcribe", methods=["POST"])
def transcribe():
    if "audio" not in request.files:
        return jsonify({"error": "No audio file provided"}), 400

    audio_file = request.files["audio"]

    with tempfile.NamedTemporaryFile(delete=False, suffix=".m4a") as tmp:
        audio_file.save(tmp.name)
        tmp_path = tmp.name

    try:
        start = time.time()
        use_diarize = request.form.get("diarize", "true").lower() == "true"

        # Step 1: Transcribe with Whisper
        segments, info = model.transcribe(tmp_path, beam_size=5, word_timestamps=True)

        whisper_segments = []
        for seg in segments:
            whisper_segments.append({
                "start": seg.start,
                "end": seg.end,
                "text": seg.text.strip(),
            })

        # Step 2: Diarize if enabled
        speakers_map = {}  # Maps (start, end) -> speaker label
        if use_diarize and diarize_pipeline is not None:
            try:
                diarization = diarize_pipeline(tmp_path)
                # Build speaker timeline
                speaker_timeline = []
                for turn, _, speaker in diarization.itertracks(yield_label=True):
                    speaker_timeline.append({
                        "start": turn.start,
                        "end": turn.end,
                        "speaker": speaker,
                    })

                # Assign speaker to each whisper segment by overlap
                def get_speaker(seg_start, seg_end):
                    best_speaker = None
                    best_overlap = 0
                    for st in speaker_timeline:
                        overlap_start = max(seg_start, st["start"])
                        overlap_end = min(seg_end, st["end"])
                        overlap = max(0, overlap_end - overlap_start)
                        if overlap > best_overlap:
                            best_overlap = overlap
                            best_speaker = st["speaker"]
                    return best_speaker or "Unknown"

                for seg in whisper_segments:
                    seg["speaker"] = get_speaker(seg["start"], seg["end"])
            except Exception as e:
                print(f"Diarization failed (non-fatal): {e}")
                # Continue without diarization

        # Build output
        timed_segments = []
        full_text_parts = []
        for seg in whisper_segments:
            speaker = seg.get("speaker", "")
            timed_segments.append({
                "start": round(seg["start"], 2),
                "end": round(seg["end"], 2),
                "text": seg["text"],
                "speaker": speaker,
            })
            if speaker:
                full_text_parts.append(f"[{speaker}] {seg['text']}")
            else:
                full_text_parts.append(seg["text"])

        transcript = " ".join(full_text_parts)
        elapsed = time.time() - start

        return jsonify({
            "transcript": transcript.strip(),
            "segments": timed_segments,
            "language": info.language,
            "duration": round(info.duration, 2),
            "transcription_time": round(elapsed, 2),
            "diarized": bool(whisper_segments and whisper_segments[0].get("speaker")),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        os.unlink(tmp_path)


def build_html_email(subject, summary, detailed_summary, transcript, action_items=""):
    """Build a professional HTML email."""
    safe = html_lib.escape

    import re
    detail_lines = ""
    for line in detailed_summary.split("\n"):
        line = line.strip()
        if not line:
            continue
        # Strip leading number prefixes like "1." "2." "1)" etc.
        line = re.sub(r'^\d+[\.\)]\s*', '', line)
        if not line:
            continue
        detail_lines += f"<li style='margin-bottom:8px;color:#E0E0E0;line-height:1.6;'>{safe(line)}</li>"

    import re as re2
    action_lines = ""
    if action_items and action_items.strip() and action_items.strip() != "No action items identified.":
        for line in action_items.split("\n"):
            line = line.strip()
            if not line:
                continue
            line = re2.sub(r'^[-•]\s*', '', line)
            if not line:
                continue
            action_lines += f"<li style='margin-bottom:8px;color:#E0E0E0;line-height:1.6;'>{safe(line)}</li>"

    transcript_paragraphs = ""
    for para in transcript.split("\n"):
        para = para.strip()
        if para:
            transcript_paragraphs += f"<p style='margin:0 0 8px 0;color:#B0B0B0;line-height:1.7;'>{safe(para)}</p>"

    return f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#0A0A0A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0A0A0A;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:640px;background-color:#0A0A0A;">

        <!-- Header -->
        <tr><td style="padding:0 0 24px 0;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding:20px 0;border-bottom:2px solid #1A6FE8;">
                <span style="font-size:13px;font-weight:600;letter-spacing:2px;color:#1A6FE8;text-transform:uppercase;">PermaScribe</span>
              </td>
            </tr>
          </table>
        </td></tr>

        <!-- Subject -->
        <tr><td style="padding:0 0 32px 0;">
          <h1 style="margin:0;font-size:22px;font-weight:700;color:#FFFFFF;line-height:1.3;">{safe(subject)}</h1>
        </td></tr>

        <!-- Summary Card -->
        <tr><td style="padding:0 0 28px 0;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#111827;border-radius:8px;border-left:3px solid #1A6FE8;">
            <tr><td style="padding:20px 24px;">
              <p style="margin:0 0 6px 0;font-size:11px;font-weight:600;letter-spacing:1.5px;color:#1A6FE8;text-transform:uppercase;">Summary</p>
              <p style="margin:0;font-size:15px;color:#D1D5DB;line-height:1.7;">{safe(summary)}</p>
            </td></tr>
          </table>
        </td></tr>

        <!-- Action Items -->
        {"" if not action_lines else f'''<tr><td style="padding:0 0 28px 0;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#111827;border-radius:8px;border-left:3px solid #22C55E;">
            <tr><td style="padding:20px 24px;">
              <p style="margin:0 0 12px 0;font-size:11px;font-weight:600;letter-spacing:1.5px;color:#22C55E;text-transform:uppercase;">Action Items</p>
              <ul style="margin:0;padding-left:18px;font-size:14px;list-style-type:disc;">
                {action_lines}
              </ul>
            </td></tr>
          </table>
        </td></tr>'''}

        <!-- Detailed Breakdown -->
        <tr><td style="padding:0 0 28px 0;">
          <p style="margin:0 0 14px 0;font-size:11px;font-weight:600;letter-spacing:1.5px;color:#6B7280;text-transform:uppercase;">Detailed Breakdown</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0F1117;border-radius:8px;">
            <tr><td style="padding:20px 24px;">
              <ol style="margin:0;padding-left:20px;font-size:14px;">
                {detail_lines}
              </ol>
            </td></tr>
          </table>
        </td></tr>

        <!-- Transcript -->
        <tr><td style="padding:0 0 28px 0;">
          <details style="cursor:pointer;">
            <summary style="font-size:11px;font-weight:600;letter-spacing:1.5px;color:#6B7280;text-transform:uppercase;margin-bottom:14px;list-style:none;">
              Full Transcript &#9662;
            </summary>
            <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0F1117;border-radius:8px;">
              <tr><td style="padding:20px 24px;font-size:13px;">
                {transcript_paragraphs}
              </td></tr>
            </table>
          </details>
        </td></tr>

        <!-- Footer -->
        <tr><td style="padding:24px 0 0 0;border-top:1px solid #1F2937;">
          <p style="margin:0;font-size:11px;color:#4B5563;text-align:center;">
            Generated by PermaScribe &middot; AI-powered meeting transcription
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>"""


@app.route("/send-email", methods=["POST"])
def send_email():
    data = request.get_json()
    required = ["to", "subject", "body", "smtp_user", "smtp_pass"]
    missing = [f for f in required if f not in data]
    if missing:
        return jsonify({"error": f"Missing fields: {', '.join(missing)}"}), 400

    try:
        msg = MIMEMultipart("alternative")
        msg["From"] = data["smtp_user"]
        msg["Subject"] = data["subject"]

        # Plain text version
        msg.attach(MIMEText(data["body"], "plain", "utf-8"))

        # Professional HTML version
        html = build_html_email(
            data["subject"],
            data.get("summary", ""),
            data.get("detailed_summary", ""),
            data.get("transcript", ""),
            data.get("action_items", ""),
        )
        msg.attach(MIMEText(html, "html", "utf-8"))

        # Support multiple recipients (comma-separated)
        recipients = [r.strip() for r in data["to"].split(",") if r.strip()]
        msg["To"] = ", ".join(recipients)

        with smtplib.SMTP("smtp.gmail.com", 587) as server:
            server.starttls()
            server.login(data["smtp_user"], data["smtp_pass"])
            server.sendmail(data["smtp_user"], recipients, msg.as_string())

        return jsonify({"status": "sent"})
    except smtplib.SMTPAuthenticationError:
        return jsonify({"error": "Gmail authentication failed. Check your app password."}), 401
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/generate-pdf", methods=["POST"])
def generate_pdf():
    data = request.get_json()
    subject = data.get("subject", "Meeting Notes")
    summary = data.get("summary", "")
    detailed_summary = data.get("detailed_summary", "")
    action_items = data.get("action_items", "")
    transcript = data.get("transcript", "")

    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.colors import HexColor
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
        from reportlab.lib.units import mm
        import io

        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4,
                                leftMargin=25*mm, rightMargin=25*mm,
                                topMargin=20*mm, bottomMargin=20*mm)

        styles = getSampleStyleSheet()
        blue = HexColor("#1A6FE8")
        green = HexColor("#22C55E")
        dark = HexColor("#1A1A2E")

        title_style = ParagraphStyle("Title", parent=styles["Title"],
                                     fontSize=18, textColor=dark, spaceAfter=6)
        heading_style = ParagraphStyle("Heading", parent=styles["Heading2"],
                                       fontSize=13, textColor=blue, spaceBefore=18, spaceAfter=8)
        action_heading = ParagraphStyle("ActionHeading", parent=styles["Heading2"],
                                        fontSize=13, textColor=green, spaceBefore=18, spaceAfter=8)
        body_style = ParagraphStyle("Body", parent=styles["Normal"],
                                    fontSize=10, leading=16, textColor=HexColor("#333333"))
        transcript_style = ParagraphStyle("Transcript", parent=styles["Normal"],
                                          fontSize=9, leading=14, textColor=HexColor("#666666"))
        brand_style = ParagraphStyle("Brand", parent=styles["Normal"],
                                     fontSize=8, textColor=HexColor("#999999"), spaceBefore=24)

        elements = []
        elements.append(Paragraph(subject, title_style))
        elements.append(Spacer(1, 8))

        if summary:
            elements.append(Paragraph("SUMMARY", heading_style))
            elements.append(Paragraph(summary.replace("\n", "<br/>"), body_style))

        if action_items and action_items.strip() != "No action items identified.":
            elements.append(Paragraph("ACTION ITEMS", action_heading))
            elements.append(Paragraph(action_items.replace("\n", "<br/>"), body_style))

        if detailed_summary:
            elements.append(Paragraph("DETAILED BREAKDOWN", heading_style))
            elements.append(Paragraph(detailed_summary.replace("\n", "<br/>"), body_style))

        if transcript:
            elements.append(Paragraph("FULL TRANSCRIPT", heading_style))
            elements.append(Paragraph(transcript.replace("\n", "<br/>"), transcript_style))

        elements.append(Paragraph("Generated by PermaScribe", brand_style))
        doc.build(elements)

        buf.seek(0)
        from flask import send_file
        return send_file(buf, mimetype="application/pdf",
                        as_attachment=True,
                        download_name=f"{subject}.pdf")

    except ImportError:
        return jsonify({"error": "reportlab not installed. Run: pip install reportlab"}), 500
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── RAG: Ask Your Meetings ──────────────────────────────────────

chroma_collection = None

def get_chroma():
    global chroma_collection
    if chroma_collection is not None:
        return chroma_collection
    try:
        import chromadb
        client = chromadb.PersistentClient(path="./chroma_db")
        chroma_collection = client.get_or_create_collection(
            name="meetings",
            metadata={"hnsw:space": "cosine"},
        )
        return chroma_collection
    except ImportError:
        return None


@app.route("/rag/index", methods=["POST"])
def rag_index():
    """Index a meeting transcript into ChromaDB for later querying."""
    data = request.get_json()
    meeting_id = str(data.get("meeting_id", ""))
    subject = data.get("subject", "")
    transcript = data.get("transcript", "")
    summary = data.get("summary", "")

    if not transcript:
        return jsonify({"error": "No transcript provided"}), 400

    col = get_chroma()
    if col is None:
        return jsonify({"error": "ChromaDB not installed. Run: pip install chromadb"}), 500

    # Split transcript into chunks (~500 chars each)
    chunks = []
    words = transcript.split()
    current_chunk = []
    current_len = 0
    for word in words:
        current_chunk.append(word)
        current_len += len(word) + 1
        if current_len >= 500:
            chunks.append(" ".join(current_chunk))
            current_chunk = []
            current_len = 0
    if current_chunk:
        chunks.append(" ".join(current_chunk))

    # Also index the summary as a chunk
    if summary:
        chunks.insert(0, f"Meeting summary for '{subject}': {summary}")

    # Add to ChromaDB
    ids = [f"{meeting_id}_chunk_{i}" for i in range(len(chunks))]
    metadatas = [{"meeting_id": meeting_id, "subject": subject, "chunk_index": i}
                 for i in range(len(chunks))]

    # Upsert (replace if meeting already indexed)
    col.upsert(ids=ids, documents=chunks, metadatas=metadatas)

    return jsonify({"status": "indexed", "chunks": len(chunks)})


@app.route("/rag/query", methods=["POST"])
def rag_query():
    """Query past meetings using natural language."""
    data = request.get_json()
    question = data.get("question", "")
    n_results = data.get("n_results", 5)

    if not question:
        return jsonify({"error": "No question provided"}), 400

    col = get_chroma()
    if col is None:
        return jsonify({"error": "ChromaDB not installed"}), 500

    try:
        results = col.query(query_texts=[question], n_results=n_results)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    # Format context from results
    contexts = []
    seen_meetings = set()
    if results and results["documents"]:
        for i, doc in enumerate(results["documents"][0]):
            meta = results["metadatas"][0][i] if results["metadatas"] else {}
            subject = meta.get("subject", "Unknown meeting")
            meeting_id = meta.get("meeting_id", "")
            contexts.append({
                "text": doc,
                "subject": subject,
                "meeting_id": meeting_id,
                "distance": results["distances"][0][i] if results["distances"] else 0,
            })
            seen_meetings.add(subject)

    return jsonify({
        "contexts": contexts,
        "meetings_referenced": list(seen_meetings),
    })


@app.route("/rag/stats", methods=["GET"])
def rag_stats():
    col = get_chroma()
    if col is None:
        return jsonify({"error": "ChromaDB not available"}), 500
    return jsonify({"total_chunks": col.count()})


@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "model": MODEL_SIZE,
        "device": DEVICE,
        "diarization": diarize_pipeline is not None,
        "rag": get_chroma() is not None,
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8787, debug=True)
