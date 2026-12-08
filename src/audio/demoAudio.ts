export interface NoteEvent {
  freq: number;
  startSec: number;
  durationSec: number;
  gain?: number;
}

const SAMPLE_RATE = 22050;

export function encodeWavFromFloat32(samples: Float32Array, sampleRate = SAMPLE_RATE): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function extractPeaksFromSamples(samples: Float32Array, barCount = 88): number[] {
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(samples.length / barCount));
  for (let i = 0; i < barCount; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks.push(Math.min(1, Math.max(0.06, maxVal)));
  }
  return peaks;
}

export function extractPeaksFromAudioBuffer(buffer: AudioBuffer, barCount = 88): number[] {
  const channelData = buffer.getChannelData(0);
  return extractPeaksFromSamples(channelData, barCount);
}

function synthesizeChoirPart(notes: NoteEvent[], totalDurationSec: number): {
  blob: Blob;
  peaks: number[];
  duration: number;
} {
  const totalSamples = Math.floor(totalDurationSec * SAMPLE_RATE);
  const samples = new Float32Array(totalSamples);

  for (const note of notes) {
    const startIdx = Math.floor(note.startSec * SAMPLE_RATE);
    const lenSamples = Math.floor(note.durationSec * SAMPLE_RATE);
    const noteGain = note.gain ?? 0.28;

    for (let i = 0; i < lenSamples; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SAMPLE_RATE;
      const rel = i / lenSamples;

      // Smooth vocal ADSR envelope
      const attack = Math.min(1, t / 0.08);
      const release = Math.min(1, (note.durationSec - t) / 0.14);
      const env = Math.max(0, Math.min(attack, release));

      // Gentle vibrato after onset
      const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t / 0.25);
      const f = note.freq * vib;

      // Warm vowel-like harmonic blend (fundamental + 2nd + 3rd + soft 4th)
      const wave =
        0.58 * Math.sin(2 * Math.PI * f * t) +
        0.26 * Math.sin(2 * Math.PI * f * 2 * t) +
        0.11 * Math.sin(2 * Math.PI * f * 3 * t) +
        0.05 * Math.sin(2 * Math.PI * f * 4 * t);

      // Slight breath swell in middle of sustained notes
      const swell = 0.9 + 0.1 * Math.sin(Math.PI * rel);
      samples[idx] += wave * env * swell * noteGain;
    }
  }

  // Soft limiter
  for (let i = 0; i < totalSamples; i++) {
    samples[i] = Math.tanh(samples[i]);
  }

  return {
    blob: encodeWavFromFloat32(samples, SAMPLE_RATE),
    peaks: extractPeaksFromSamples(samples, 88),
    duration: totalDurationSec,
  };
}

// Note frequencies (Hz)
const F4 = 349.23;
const G4 = 392.0;
const A4 = 440.0;
const Bb4 = 466.16;
const C5 = 523.25;
const D5 = 587.33;
const F5 = 698.46;

const C4 = 261.63;
const D4 = 293.66;
const E4 = 329.63;
const A3 = 220.0;
const Bb3 = 233.08;
const G3 = 196.0;
const F3 = 174.61;
const C3 = 130.81;
const D3 = 146.83;
const Bb2 = 116.54;
const F2 = 87.31;

export function createAmazingGraceDemoAudio() {
  // 16 seconds at 120 BPM (8 bars of 4/4, 2.0s per bar)
  const duration = 16.0;

  const sopranoNotes: NoteEvent[] = [
    { freq: C4, startSec: 0.25, durationSec: 0.7 },
    { freq: F4, startSec: 1.0, durationSec: 1.9 },
    { freq: A4, startSec: 3.0, durationSec: 0.45 },
    { freq: F4, startSec: 3.5, durationSec: 0.45 },
    { freq: A4, startSec: 4.0, durationSec: 1.9 },
    { freq: G4, startSec: 6.0, durationSec: 0.9 },
    { freq: F4, startSec: 7.0, durationSec: 1.9 },
    { freq: D4, startSec: 9.0, durationSec: 0.9 },
    { freq: C4, startSec: 10.0, durationSec: 1.9 },
    { freq: C4, startSec: 12.0, durationSec: 0.9 },
    { freq: F4, startSec: 13.0, durationSec: 2.7 },
  ];

  const altoNotes: NoteEvent[] = [
    { freq: A3, startSec: 0.25, durationSec: 0.7 },
    { freq: C4, startSec: 1.0, durationSec: 1.9 },
    { freq: F4, startSec: 3.0, durationSec: 0.9 },
    { freq: F4, startSec: 4.0, durationSec: 1.9 },
    { freq: E4, startSec: 6.0, durationSec: 0.9 },
    { freq: D4, startSec: 7.0, durationSec: 1.9 },
    { freq: Bb3, startSec: 9.0, durationSec: 0.9 },
    { freq: A3, startSec: 10.0, durationSec: 1.9 },
    { freq: Bb3, startSec: 12.0, durationSec: 0.9 },
    { freq: C4, startSec: 13.0, durationSec: 2.7 },
  ];

  return {
    soprano: synthesizeChoirPart(sopranoNotes, duration),
    alto: synthesizeChoirPart(altoNotes, duration),
  };
}

export function createWorshipIntroDemoAudio() {
  const duration = 12.6; // ~4 bars at 76 BPM
  return {
    soprano: synthesizeChoirPart(
      [
        { freq: F5, startSec: 0.2, durationSec: 2.8 },
        { freq: D5, startSec: 3.2, durationSec: 2.8 },
        { freq: C5, startSec: 6.3, durationSec: 2.8 },
        { freq: A4, startSec: 9.4, durationSec: 2.9 },
      ],
      duration,
    ),
    alto: synthesizeChoirPart(
      [
        { freq: C5, startSec: 0.2, durationSec: 2.8 },
        { freq: Bb4, startSec: 3.2, durationSec: 2.8 },
        { freq: A4, startSec: 6.3, durationSec: 2.8 },
        { freq: F4, startSec: 9.4, durationSec: 2.9 },
      ],
      duration,
    ),
    tenor: synthesizeChoirPart(
      [
        { freq: A4, startSec: 0.2, durationSec: 2.8 },
        { freq: F4, startSec: 3.2, durationSec: 2.8 },
        { freq: E4, startSec: 6.3, durationSec: 2.8 },
        { freq: C4, startSec: 9.4, durationSec: 2.9 },
      ],
      duration,
    ),
    bass: synthesizeChoirPart(
      [
        { freq: F3, startSec: 0.2, durationSec: 2.8 },
        { freq: Bb2, startSec: 3.2, durationSec: 2.8 },
        { freq: C3, startSec: 6.3, durationSec: 2.8 },
        { freq: F2, startSec: 9.4, durationSec: 2.9 },
      ],
      duration,
    ),
  };
}

export function createOceansDemoAudio() {
  const duration = 11.0;
  return {
    lead: synthesizeChoirPart(
      [
        { freq: D4, startSec: 0.2, durationSec: 2.4 },
        { freq: F4, startSec: 2.8, durationSec: 2.4 },
        { freq: G4, startSec: 5.5, durationSec: 2.4 },
        { freq: A4, startSec: 8.1, durationSec: 2.6 },
      ],
      duration,
    ),
    harmony1: synthesizeChoirPart(
      [
        { freq: F4, startSec: 0.2, durationSec: 2.4 },
        { freq: A4, startSec: 2.8, durationSec: 2.4 },
        { freq: Bb4, startSec: 5.5, durationSec: 2.4 },
        { freq: C5, startSec: 8.1, durationSec: 2.6 },
      ],
      duration,
    ),
    harmony2: synthesizeChoirPart(
      [
        { freq: A3, startSec: 0.2, durationSec: 2.4 },
        { freq: D4, startSec: 2.8, durationSec: 2.4 },
        { freq: E4, startSec: 5.5, durationSec: 2.4 },
        { freq: F4, startSec: 8.1, durationSec: 2.6 },
      ],
      duration,
    ),
  };
}

// Keep unused reference suppressed cleanly
export { D3, G3 };
