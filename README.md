# PermaScribe Mobile

A self-hosted Android app that records meetings, transcribes them using Whisper, generates AI-powered summaries with action items, and emails the results automatically. Everything runs on your own hardware. No subscriptions, no cloud lock-in, no bots joining your meetings.


## How It Works

1. You tap the record button on your phone.
2. When you stop recording, the audio is sent to a server running on your computer.
3. The server transcribes the audio using faster-whisper (with optional speaker identification).
4. The transcript is sent to an LLM (DeepSeek, Ollama, or any OpenAI-compatible API) which generates a subject line, executive summary, detailed breakdown, and action items.
5. The result is emailed to you (and optionally others) via Gmail SMTP.
6. The meeting is saved locally on your phone and indexed for search.
7. You can ask natural language questions about any past meeting.


## Features

### Recording
- One-tap recording with visual audio level meter
- Pause and resume without losing audio
- Mark key moments during recording with timestamps
- Screen stays awake during recording and processing
- Recordings saved to a "PermaScribe" album on your phone's storage

### Transcription
- Self-hosted faster-whisper on your own GPU (or CPU)
- Large-v3 model for high accuracy
- Word-level timestamps for every segment
- Optional speaker diarization via pyannote-audio (identifies who said what)

### Summarization
- Seven built-in meeting templates: General, Standup, Sales Call, Interview, 1-on-1, Brainstorm, Board Meeting
- Each template uses a specialized prompt for that meeting type
- Optional meeting context input (title, participants, agenda) for better results
- Extracts action items with assignees and deadlines as a separate section
- Works with any OpenAI-compatible LLM API

### Email
- Sends a professional HTML email with sections for summary, action items, detailed breakdown, and full transcript
- Also includes a plain text version for compatibility
- Supports multiple recipients (comma-separated)
- Uses Gmail SMTP with an app password (no OAuth setup required)

### Meeting History
- All meetings stored locally in SQLite on your phone
- Searchable by keyword across subjects, summaries, and transcripts
- Full meeting detail view with audio playback
- Tap any transcript segment to jump to that point in the audio
- Speaker labels shown when diarization is enabled
- Long-press to delete meetings
- Tags for categorizing meetings

### Transcript Editing
- After transcription, you can review and edit the transcript before summarization
- Audio player with segment-by-segment playback for verification
- Skip editing to go straight to summarization if the transcript looks good

### PDF Export
- Generate a formatted PDF of any meeting's notes
- Includes summary, action items, detailed breakdown, and transcript
- Share via any app on your phone

### Ask Your Meetings
- Chat interface to ask natural language questions across all past meetings
- Powered by ChromaDB vector search on the server
- Retrieves relevant transcript chunks and feeds them to the LLM
- Shows which meetings the answer came from

### Offline Support
- Recording always works regardless of connectivity
- If the server is unreachable when processing starts, the recording is queued
- Queued recordings are shown on the home screen with a "Process Now" button
- Process the queue whenever your server becomes available

### Google Calendar Integration
- Optional. When configured, the meeting setup screen auto-fills the title, participants, and agenda from your current Google Calendar event.
- Requires a Google Cloud OAuth client ID (free)


## Architecture

```
Phone (Android)                    Your Computer
+-----------------+                +---------------------------+
|                 |   HTTP/ngrok   |                           |
|  PermaScribe    | <----------->  |  Flask Server (port 8787) |
|  Mobile App     |                |                           |
|                 |                |  - faster-whisper (GPU)   |
|  - Record audio |                |  - pyannote (optional)    |
|  - SQLite DB    |                |  - ChromaDB (RAG)         |
|  - Settings     |                |  - SMTP relay             |
|  - Meeting UI   |                |  - PDF generation         |
+-----------------+                +---------------------------+
                                              |
                                              v
                                   +-------------------+
                                   | LLM API           |
                                   | (Ollama Cloud,    |
                                   |  DeepSeek, or any |
                                   |  OpenAI-compat.)  |
                                   +-------------------+
```


## Prerequisites

### On your computer (server)

- Python 3.10 or newer
- An NVIDIA GPU with CUDA support (for fast transcription). CPU mode works but is slower.
- CUDA Toolkit 12.x runtime libraries (installed via pip, see below)
- ngrok (for exposing the server to your phone over the internet)

### On your phone

- Android device
- The PermaScribe APK installed


## Setup

### 1. Clone the repository

```
git clone https://github.com/your-username/permascribe-mobile.git
cd permascribe-mobile
```

### 2. Install server dependencies

```
cd server
pip install -r requirements.txt
```

For GPU support, also install the CUDA runtime libraries:

```
pip install nvidia-cublas-cu12 nvidia-cudnn-cu12
```

Find where they were installed:

```
python -c "import nvidia.cublas; print(nvidia.cublas.__path__[0])"
python -c "import nvidia.cudnn; print(nvidia.cudnn.__path__[0])"
```

Add the `bin` subdirectories of both paths to your system PATH, or set them in the start script.

### 3. Install ngrok

Download from https://ngrok.com/download or install via a package manager:

```
# Windows (Chocolatey)
choco install ngrok

# macOS (Homebrew)
brew install ngrok
```

Sign up for a free account at https://ngrok.com and run:

```
ngrok config add-authtoken YOUR_TOKEN
```

### 4. Start the server

On Windows, edit `start-permascribe.bat` with your CUDA paths and run it. It starts both the Flask server and ngrok.

Or start manually:

Terminal 1 (server):
```
set PATH=%PATH%;path\to\nvidia\cublas\bin;path\to\nvidia\cudnn\bin
cd server
python server.py
```

Terminal 2 (ngrok):
```
ngrok http 8787
```

Wait for "Model loaded." in the server terminal. Copy the ngrok URL (looks like `https://xxxx.ngrok-free.app`).

### 5. Configure the app

Open PermaScribe on your phone, go to Settings, and fill in:

- **Server URL**: The ngrok URL from step 4
- **LLM Endpoint**: Your LLM API base URL (e.g., `https://ollama.com/v1`)
- **LLM Model**: The model name (e.g., `deepseek-v3.1:671b-cloud`)
- **LLM API Key**: Your API key for the LLM service
- **Gmail Address**: The Gmail account to send from
- **Gmail App Password**: A 16-character app password (not your regular password)

### 6. Gmail App Password

Gmail requires a special app password for SMTP access:

1. Go to https://myaccount.google.com/security
2. Enable 2-Step Verification if not already enabled
3. Go to https://myaccount.google.com/apppasswords
4. Generate an app password for "Mail"
5. Copy the 16-character password into the app settings

### 7. Optional: Speaker Diarization

To enable speaker identification (who said what), you need a Hugging Face account:

1. Sign up at https://huggingface.co
2. Accept the pyannote model terms at https://huggingface.co/pyannote/speaker-diarization-3.1
3. Create a token at https://huggingface.co/settings/tokens
4. Set the `HF_TOKEN` environment variable before starting the server:

```
set HF_TOKEN=your_token_here
python server/server.py
```

### 8. Optional: Ask Your Meetings (RAG)

This feature works automatically once ChromaDB is installed (`pip install chromadb`). Every completed meeting is indexed. The first time ChromaDB runs, it downloads an embedding model (~79 MB). After that, it works offline.

### 9. Optional: Google Calendar

To auto-fill meeting details from your calendar:

1. Create a project in Google Cloud Console
2. Enable the Google Calendar API
3. Create an OAuth client ID
4. Enter the client ID in the app settings
5. Tap "Connect Calendar" and sign in


## Building the APK

### Using EAS Build (recommended)

```
npm install -g eas-cli
eas login
eas init
eas build -p android --profile preview
```

This builds the APK on Expo's servers and gives you a download link.

### EAS configuration

The `eas.json` file defines two build profiles:

- `preview`: Builds an APK for direct installation (sideloading)
- `production`: Builds an AAB for Google Play Store submission


## Project Structure

```
permascribe-mobile/
  App.tsx                          Main app with all screens
  index.ts                         Entry point
  app.json                         Expo configuration
  eas.json                         EAS Build configuration
  package.json                     Dependencies
  tsconfig.json                    TypeScript configuration

  components/
    RecordButton.tsx               Animated record button with level meter
    PipelineStatus.tsx             Step-by-step processing indicator
    MeetingDetail.tsx              Full meeting view with audio player
    MeetingSetup.tsx               Pre-recording context and template picker
    TranscriptEditor.tsx           Post-transcription editing with playback
    AskMeetings.tsx                Chat interface for querying past meetings

  lib/
    audioRecorder.ts               Recording with pause/resume and metering
    transcribe.ts                  Whisper server client
    summarize.ts                   LLM client with template support
    email.ts                       Server email relay client
    pipeline.ts                    Orchestrator for the full processing flow
    settings.ts                    Persistent settings (AsyncStorage + SecureStore)
    database.ts                    SQLite meeting storage
    templates.ts                   Seven built-in summary templates
    calendar.ts                    Google Calendar OAuth and event fetching
    offlineQueue.ts                Queue manager for offline recordings

  server/
    server.py                      Flask server with all endpoints
    requirements.txt               Python dependencies

  assets/                          App icons and splash screen
  start-permascribe.bat            Windows startup script
  stop-permascribe.bat             Windows shutdown script
```


## Server API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Server status, model info, feature availability |
| `/transcribe` | POST | Transcribe audio file, returns timestamped segments with optional speaker labels |
| `/send-email` | POST | Send email via Gmail SMTP, supports multiple recipients |
| `/generate-pdf` | POST | Generate PDF of meeting notes |
| `/rag/index` | POST | Index a meeting transcript into ChromaDB |
| `/rag/query` | POST | Query past meetings using natural language |
| `/rag/stats` | GET | Number of indexed chunks in ChromaDB |


## Environment Variables (Server)

| Variable | Default | Description |
|----------|---------|-------------|
| `WHISPER_MODEL` | `large-v3` | Whisper model size. Options: `tiny`, `base`, `small`, `medium`, `large-v3` |
| `WHISPER_DEVICE` | `cuda` | Device for inference. Options: `cuda`, `cpu` |
| `WHISPER_COMPUTE` | `float16` | Compute type. Use `float16` for GPU, `int8` for CPU |
| `DIARIZE` | `true` | Enable speaker diarization. Set to `false` to disable |
| `HF_TOKEN` | (empty) | Hugging Face token for pyannote speaker diarization |


## Troubleshooting

### "cublas64_12.dll not found"

The CUDA runtime libraries are not on your PATH. Either:
- Install them: `pip install nvidia-cublas-cu12 nvidia-cudnn-cu12`
- Add their `bin` directories to your PATH (see Setup step 2)

### "Transcription failed (404)"

The ngrok free tier shows a browser warning page that intercepts requests. The app includes a `ngrok-skip-browser-warning` header to bypass this, but if the ngrok URL changed, update it in the app settings.

### "NativeDatabase.prepareAsync rejected"

This happens in Expo Go because expo-sqlite requires native modules. Build an APK with `eas build` instead. The production build includes the native SQLite module.

### Server takes a long time on first transcription

The first transcription after server startup takes longer because the Whisper model needs to warm up. Subsequent transcriptions are faster.

### "Failed to query meetings" in Ask Your Meetings

Make sure ChromaDB is installed on the server (`pip install chromadb`). The first time it runs, it downloads an embedding model (~79 MB). Also, you need at least one completed meeting recording for there to be anything to query.

### ngrok URL keeps changing

The free ngrok tier assigns a random URL each time you restart it. To get a permanent URL for free, go to https://dashboard.ngrok.com/domains and claim a static domain. Then start ngrok with:
```
ngrok http 8787 --domain=your-name.ngrok-free.app
```


## Tech Stack

- **App**: React Native (Expo SDK 54), TypeScript
- **Server**: Python, Flask
- **Transcription**: faster-whisper
- **Speaker Diarization**: pyannote-audio (optional)
- **Vector Search**: ChromaDB (optional)
- **PDF Generation**: ReportLab
- **Database**: expo-sqlite (on device)
- **Storage**: AsyncStorage, SecureStore, MediaLibrary


## License

MIT
