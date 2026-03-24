import { Audio } from "expo-av";
import * as MediaLibrary from "expo-media-library";

let recording: Audio.Recording | null = null;
let isPaused = false;
let meteringCallback: ((level: number) => void) | null = null;

export async function requestPermissions(): Promise<boolean> {
  const { granted } = await Audio.requestPermissionsAsync();
  return granted;
}

export function setMeteringCallback(cb: ((level: number) => void) | null) {
  meteringCallback = cb;
}

export async function startRecording(): Promise<void> {
  const granted = await requestPermissions();
  if (!granted) throw new Error("Microphone permission denied");

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });

  recording = new Audio.Recording();
  await recording.prepareToRecordAsync({
    ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });

  recording.setOnRecordingStatusUpdate((status) => {
    if (status.isRecording && status.metering !== undefined && meteringCallback) {
      // metering is in dB, typically -160 to 0. Normalize to 0-1.
      const normalized = Math.max(0, Math.min(1, (status.metering + 60) / 60));
      meteringCallback(normalized);
    }
  });
  recording.setProgressUpdateInterval(100);

  await recording.startAsync();
  isPaused = false;
}

export async function pauseRecording(): Promise<void> {
  if (!recording || isPaused) return;
  await recording.pauseAsync();
  isPaused = true;
}

export async function resumeRecording(): Promise<void> {
  if (!recording || !isPaused) return;
  await recording.startAsync();
  isPaused = false;
}

export function getIsPaused(): boolean {
  return isPaused;
}

export async function stopRecording(): Promise<string> {
  if (!recording) throw new Error("No active recording");
  await recording.stopAndUnloadAsync();
  const uri = recording.getURI();
  recording = null;
  isPaused = false;
  meteringCallback = null;
  if (!uri) throw new Error("Recording failed — no file produced");

  // Try to save to shared storage (non-fatal if it fails in Expo Go)
  try {
    const { granted } = await MediaLibrary.requestPermissionsAsync();
    if (granted) {
      const asset = await MediaLibrary.createAssetAsync(uri);
      const album = await MediaLibrary.getAlbumAsync("PermaScribe");
      if (album) {
        await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
      } else {
        await MediaLibrary.createAlbumAsync("PermaScribe", asset, false);
      }
    }
  } catch (e) {
    console.warn("Could not save to shared storage:", e);
  }

  return uri;
}

export function isRecording(): boolean {
  return recording !== null;
}
