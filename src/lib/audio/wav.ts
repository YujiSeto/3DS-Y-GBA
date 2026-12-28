/**
 * Pure 16-bit PCM WAV Banner Jingle Synthesizer & Validator.
 *
 * Nintendo 3DS HOME Menu banners (`bannertool makebanner -a audio.wav`) expect
 * short uncompressed PCM WAV clips (<= 3.0 seconds recommended).
 */

export type BannerJinglePreset =
  | "gba-chime"
  | "3ds-sparkle"
  | "retro-arpeggio"
  | "silent";

export interface WavMetadata {
  valid: boolean;
  error?: string;
  warning?: string;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationSeconds: number;
  byteLength: number;
}

const DEFAULT_SAMPLE_RATE = 32000;

/**
 * Writes an uncompressed STEREO 16-bit PCM RIFF/WAVE binary buffer.
 * Real Nintendo 3DS HOME Menu CWAV banners require stereo PCM16 (mono fast-beeps on hardware).
 */
function encodePcm16StereoWav(
  samples: Int16Array,
  sampleRate: number
): Uint8Array {
  const channels = 2;
  const dataBytes = samples.length * channels * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // RIFF header
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  view.setUint32(4, 36 + dataBytes, true);
  bytes.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"

  // fmt chunk
  bytes.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Format = 1 (PCM)
  view.setUint16(22, channels, true); // Channels = 2 (Stereo)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true); // ByteRate
  view.setUint16(32, channels * 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample

  // data chunk
  bytes.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] ?? 0;
    const off = 44 + i * 4;
    view.setInt16(off, s, true);
    view.setInt16(off + 2, s, true);
  }

  return bytes;
}

/**
 * Synthesizes a calm, stereo 32kHz 16-bit PCM WAV jingle safe for 3DS HOME Menu banners.
 */
export function synthesizeBannerWav(preset: BannerJinglePreset): Uint8Array {
  const sampleRate = DEFAULT_SAMPLE_RATE;

  if (preset === "silent") {
    const silentSamples = Math.floor(sampleRate * 0.25) & ~15;
    return encodePcm16StereoWav(new Int16Array(silentSamples), sampleRate);
  }

  // Exact 1.6s whole 16-sample blocks matching hardware-verified 3DS HOME Menu CWAV chimes
  const durationSec = 1.6;
  const totalSamples = Math.floor(sampleRate * durationSec) & ~15;
  const mix = new Float32Array(totalSamples);

  const addTone = (
    freqHz: number,
    startSec: number,
    lenSec: number,
    gain: number,
    wave: "sine" | "triangle" | "bell"
  ) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const lenIdx = Math.floor(lenSec * sampleRate);
    const endIdx = Math.min(totalSamples, startIdx + lenIdx);

    for (let i = startIdx; i < endIdx; i++) {
      const localT = (i - startIdx) / sampleRate;
      const norm = localT / Math.max(0.001, lenSec);
      const attack = Math.min(1, localT / 0.012);
      const decay = Math.exp(-norm * 3.8);
      const env = attack * decay;

      const phase = 2 * Math.PI * freqHz * localT;
      let val = 0;
      if (wave === "sine") {
        val = Math.sin(phase);
      } else if (wave === "triangle") {
        val = (2 / Math.PI) * Math.asin(Math.sin(phase));
      } else {
        // Bell harmonic blend
        val =
          Math.sin(phase) * 0.68 +
          Math.sin(phase * 2) * 0.22 * Math.exp(-norm * 6) +
          Math.sin(phase * 3) * 0.1 * Math.exp(-norm * 9);
      }
      mix[i] = (mix[i] ?? 0) + val * env * gain;
    }
  };

  if (preset === "gba-chime") {
    // Warm handheld two-step crystalline chime (D5 -> A5 + shimmer D6)
    addTone(587.33, 0.04, 0.7, 0.42, "bell");
    addTone(880.0, 0.22, 1.15, 0.46, "bell");
    addTone(1174.66, 0.23, 1.0, 0.22, "sine");
    addTone(1760.0, 0.25, 0.8, 0.12, "sine");
  } else if (preset === "3ds-sparkle") {
    // Airy major-9th chord bloom reminiscent of a handheld HOME menu banner
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((hz, idx) => {
      addTone(hz, 0.03 + idx * 0.075, 1.1, 0.25, "bell");
    });
  } else {
    // Classic 16-bit handheld upward arpeggio (C5 - E5 - G5 - C6)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, idx) => {
      addTone(hz, 0.03 + idx * 0.11, 0.65, 0.34, "triangle");
      addTone(hz * 2, 0.03 + idx * 0.11, 0.4, 0.12, "sine");
    });
  }

  // Soft limiter + convert to Int16
  const pcm = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const sample = Math.tanh(mix[i] ?? 0);
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(sample * 29000)));
  }

  return encodePcm16StereoWav(pcm, sampleRate);
}

/**
 * Validates a user-provided `.wav` buffer for compatibility with `bannertool makebanner`.
 */
export function inspectWavBuffer(bytes: Uint8Array): WavMetadata {
  if (bytes.length < 44) {
    return {
      valid: false,
      error: "File is too small to be a valid RIFF/WAVE audio file.",
      sampleRate: 0,
      channels: 0,
      bitsPerSample: 0,
      durationSeconds: 0,
      byteLength: bytes.length,
    };
  }

  const riff = String.fromCharCode(
    bytes[0] ?? 0,
    bytes[1] ?? 0,
    bytes[2] ?? 0,
    bytes[3] ?? 0
  );
  const wave = String.fromCharCode(
    bytes[8] ?? 0,
    bytes[9] ?? 0,
    bytes[10] ?? 0,
    bytes[11] ?? 0
  );

  if (riff !== "RIFF" || wave !== "WAVE") {
    return {
      valid: false,
      error: 'Invalid WAV header: expected "RIFF" and "WAVE" identifiers.',
      sampleRate: 0,
      channels: 0,
      bitsPerSample: 0,
      durationSeconds: 0,
      byteLength: bytes.length,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataSize = 0;

  while (offset + 8 <= bytes.length) {
    const chunkId = String.fromCharCode(
      bytes[offset] ?? 0,
      bytes[offset + 1] ?? 0,
      bytes[offset + 2] ?? 0,
      bytes[offset + 3] ?? 0
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;

    if (chunkId === "fmt " && dataStart + 16 <= bytes.length) {
      audioFormat = view.getUint16(dataStart, true);
      channels = view.getUint16(dataStart + 2, true);
      sampleRate = view.getUint32(dataStart + 4, true);
      bitsPerSample = view.getUint16(dataStart + 14, true);
    } else if (chunkId === "data") {
      dataSize = chunkSize;
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  if (audioFormat !== 1) {
    return {
      valid: false,
      error: `Unsupported WAV format (${audioFormat}). bannertool requires uncompressed PCM (format 1).`,
      sampleRate,
      channels,
      bitsPerSample,
      durationSeconds: 0,
      byteLength: bytes.length,
    };
  }

  if (bitsPerSample !== 16 && bitsPerSample !== 8) {
    return {
      valid: false,
      error: `Unsupported WAV bit depth (${bitsPerSample}-bit). Use 16-bit PCM WAV.`,
      sampleRate,
      channels,
      bitsPerSample,
      durationSeconds: 0,
      byteLength: bytes.length,
    };
  }

  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
  const durationSeconds = bytesPerSecond > 0 ? dataSize / bytesPerSecond : 0;

  return {
    valid: true,
    warning:
      durationSeconds > 3.0
        ? `Clip is ${durationSeconds.toFixed(2)}s long. Nintendo 3DS HOME Menu jingles work best at <= 3.0s.`
        : undefined,
    sampleRate,
    channels,
    bitsPerSample,
    durationSeconds,
    byteLength: bytes.length,
  };
}
