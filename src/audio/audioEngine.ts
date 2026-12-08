import { TimeSignature, Track } from '../types/studio';
import { getTrackBlob } from '../db/studioDb';
import { encodeWavFromFloat32, extractPeaksFromAudioBuffer } from './demoAudio';
import { getBeatsPerBar } from '../utils/format';

interface CachedBuffer {
  version: number;
  buffer: AudioBuffer;
}

interface ActiveTrackNode {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  trackId: string;
}

export interface MetronomeOptions {
  enabled: boolean;
  bpm: number;
  timeSignature: TimeSignature;
}

export interface RecordedTakeResult {
  blob: Blob;
  duration: number;
  waveformPeaks: number[];
}

class HarmonyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bufferCache = new Map<string, CachedBuffer>();
  private activeNodes: ActiveTrackNode[] = [];

  private playbackStartCtxTime = 0;
  private playbackOffsetSec = 0;
  private isPlayingState = false;

  // Metronome scheduler state
  private metronomeTimer: number | null = null;
  private nextClickCtxTime = 0;
  private currentBeatIndex = 0;
  private metronomeOpts: MetronomeOptions = {
    enabled: false,
    bpm: 120,
    timeSignature: '4/4',
  };

  // Recording state
  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private countInTimer: number | null = null;

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public invalidateTrackCache(trackId: string): void {
    this.bufferCache.delete(trackId);
  }

  public async loadTrackBuffer(track: Track): Promise<AudioBuffer | null> {
    if (!track.hasAudio) return null;
    const cached = this.bufferCache.get(track.id);
    if (cached && cached.version === track.audioVersion) {
      return cached.buffer;
    }

    const blob = await getTrackBlob(track.id);
    if (!blob) return null;

    const ctx = await this.ensureContext();
    const arrayBuf = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
    this.bufferCache.set(track.id, { version: track.audioVersion, buffer: audioBuffer });
    return audioBuffer;
  }

  private computeTrackGain(track: Track, anySolo: boolean, excludedTrackId?: string): number {
    if (excludedTrackId && track.id === excludedTrackId) return 0;
    const audible = anySolo ? track.solo && !track.muted : !track.muted;
    if (!audible) return 0;
    return Math.max(0, Math.min(1, track.volume / 100));
  }

  public async startPlayback(
    tracks: Track[],
    offsetSec: number,
    masterVolume: number,
    metronome: MetronomeOptions,
    excludedTrackId?: string,
  ): Promise<number> {
    const ctx = await this.ensureContext();
    this.stopPlaybackSourcesOnly();
    this.stopMetronome();

    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(Math.max(0, Math.min(1, masterVolume / 100)), ctx.currentTime);
    }

    const playableTracks = tracks.filter((t) => t.hasAudio && t.id !== excludedTrackId);
    const loadedBuffers = await Promise.all(
      playableTracks.map(async (t) => ({
        track: t,
        buffer: await this.loadTrackBuffer(t),
      })),
    );

    const anySolo = tracks.some((t) => t.solo && t.id !== excludedTrackId);
    const startTime = ctx.currentTime + 0.04;
    const clampedOffset = Math.max(0, offsetSec);

    let maxDuration = 0;
    for (const item of loadedBuffers) {
      if (!item.buffer) continue;
      maxDuration = Math.max(maxDuration, item.buffer.duration);
      if (clampedOffset >= item.buffer.duration) continue;

      const source = ctx.createBufferSource();
      source.buffer = item.buffer;
      const gainNode = ctx.createGain();
      gainNode.gain.value = this.computeTrackGain(item.track, anySolo, excludedTrackId);

      source.connect(gainNode);
      gainNode.connect(this.masterGain!);
      source.start(startTime, clampedOffset);

      this.activeNodes.push({ source, gainNode, trackId: item.track.id });
    }

    this.playbackStartCtxTime = startTime;
    this.playbackOffsetSec = clampedOffset;
    this.isPlayingState = true;

    this.metronomeOpts = { ...metronome };
    if (metronome.enabled) {
      this.startMetronomeFrom(startTime, clampedOffset);
    }

    return maxDuration;
  }

  public updateMix(tracks: Track[], masterVolume: number, excludedTrackId?: string): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, masterVolume / 100)), now, 0.015);

    const anySolo = tracks.some((t) => t.solo && t.id !== excludedTrackId);
    for (const node of this.activeNodes) {
      const track = tracks.find((t) => t.id === node.trackId);
      if (!track) continue;
      const g = this.computeTrackGain(track, anySolo, excludedTrackId);
      node.gainNode.gain.setTargetAtTime(g, now, 0.015);
    }
  }

  public updateMetronome(metronome: MetronomeOptions): void {
    const wasEnabled = this.metronomeOpts.enabled;
    this.metronomeOpts = { ...metronome };
    if (!this.isPlayingState) return;

    if (metronome.enabled && !wasEnabled && this.ctx) {
      const elapsed = Math.max(0, this.getCurrentPositionSec());
      this.startMetronomeFrom(this.ctx.currentTime + 0.02, elapsed);
    } else if (!metronome.enabled && wasEnabled) {
      this.stopMetronome();
    }
  }

  private scheduleClick(time: number, isAccent: boolean, isSecondaryAccent = false): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1100 : isSecondaryAccent ? 900 : 760, time);

    const peakGain = isAccent ? 0.28 : isSecondaryAccent ? 0.2 : 0.14;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peakGain, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + 0.055);
  }

  private startMetronomeFrom(startCtxTime: number, offsetSec: number): void {
    this.stopMetronome();
    const beatDur = 60 / Math.max(30, Math.min(240, this.metronomeOpts.bpm || 120));
    const beatsPassed = Math.floor(offsetSec / beatDur);
    const remainder = offsetSec - beatsPassed * beatDur;

    this.currentBeatIndex = remainder > 0.005 ? beatsPassed + 1 : beatsPassed;
    this.nextClickCtxTime =
      remainder > 0.005 ? startCtxTime + (beatDur - remainder) : startCtxTime;

    this.metronomeTimer = window.setInterval(() => {
      if (!this.ctx || !this.metronomeOpts.enabled) return;
      const beatsPerBar = getBeatsPerBar(this.metronomeOpts.timeSignature);
      const curBeatDur = 60 / Math.max(30, Math.min(240, this.metronomeOpts.bpm || 120));

      while (this.nextClickCtxTime < this.ctx.currentTime + 0.12) {
        const beatInBar = this.currentBeatIndex % beatsPerBar;
        const isAccent = beatInBar === 0;
        const isSecondary = this.metronomeOpts.timeSignature === '6/8' && beatInBar === 3;
        this.scheduleClick(this.nextClickCtxTime, isAccent, isSecondary);
        this.nextClickCtxTime += curBeatDur;
        this.currentBeatIndex += 1;
      }
    }, 25);
  }

  private stopMetronome(): void {
    if (this.metronomeTimer !== null) {
      window.clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }

  public getCurrentPositionSec(): number {
    if (!this.ctx || !this.isPlayingState) {
      return this.playbackOffsetSec;
    }
    return Math.max(0, this.playbackOffsetSec + (this.ctx.currentTime - this.playbackStartCtxTime));
  }

  private stopPlaybackSourcesOnly(): void {
    for (const node of this.activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gainNode.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
  }

  public stopPlayback(resetOffsetToZero = false): void {
    if (resetOffsetToZero) {
      this.playbackOffsetSec = 0;
    } else if (this.isPlayingState && this.ctx) {
      this.playbackOffsetSec = this.getCurrentPositionSec();
    }
    this.isPlayingState = false;
    this.stopPlaybackSourcesOnly();
    this.stopMetronome();
  }

  public setOffset(offsetSec: number): void {
    this.playbackOffsetSec = Math.max(0, offsetSec);
  }

  public async requestMicrophone(echoCancellation = true, noiseSuppression = true): Promise<MediaStream> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone recording is not supported in this browser.');
    }
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder API is not supported in this browser.');
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation,
          noiseSuppression,
          autoGainControl: true,
        },
      });
      this.mediaStream = stream;
      return stream;
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        throw new Error('Microphone permission was denied. Please allow microphone access in your browser settings and try again.');
      }
      if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        throw new Error('No microphone was found on this device. Connect a microphone and try again.');
      }
      throw new Error(domErr?.message || 'Unable to access microphone.');
    }
  }

  public async runCountIn(
    bars: number,
    bpm: number,
    timeSignature: TimeSignature,
    onBeat: (beatNumber: number, totalBeats: number) => void,
  ): Promise<boolean> {
    if (bars <= 0) return true;
    const ctx = await this.ensureContext();
    const beatsPerBar = getBeatsPerBar(timeSignature);
    const totalBeats = bars * beatsPerBar;
    const beatMs = (60 / Math.max(30, Math.min(240, bpm || 120))) * 1000;

    return new Promise<boolean>((resolve) => {
      let beat = 0;
      const tick = () => {
        if (beat >= totalBeats) {
          this.countInTimer = null;
          resolve(true);
          return;
        }
        const beatInBar = beat % beatsPerBar;
        const isAccent = beatInBar === 0;
        const isSecondary = timeSignature === '6/8' && beatInBar === 3;
        this.scheduleClick(ctx.currentTime + 0.01, isAccent, isSecondary);
        onBeat(beat + 1, totalBeats);
        beat += 1;
        this.countInTimer = window.setTimeout(tick, beatMs);
      };
      tick();
    });
  }

  public cancelCountIn(): void {
    if (this.countInTimer !== null) {
      window.clearTimeout(this.countInTimer);
      this.countInTimer = null;
    }
    this.cleanupMic();
  }

  private pickSupportedMimeType(): string {
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4;codecs=mp4a.40.2',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  public async startRecordingCapture(stream: MediaStream): Promise<void> {
    const ctx = await this.ensureContext();
    this.recordedChunks = [];

    this.micSource = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.micSource.connect(this.analyser);

    const mimeType = this.pickSupportedMimeType();
    this.mediaRecorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.recordedChunks.push(ev.data);
      }
    };

    this.mediaRecorder.start(100);
  }

  public sampleMicLevel(): number {
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(data);
    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const centered = (data[i] - 128) / 128;
      sumSq += centered * centered;
    }
    const rms = Math.sqrt(sumSq / data.length);
    return Math.min(1, rms * 3.5);
  }

  public async stopRecordingCapture(): Promise<RecordedTakeResult> {
    const recorder = this.mediaRecorder;
    if (!recorder || recorder.state === 'inactive') {
      this.cleanupMic();
      throw new Error('No active recording session.');
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const finalBlob = new Blob(this.recordedChunks, { type: mime });
        resolve(finalBlob);
      };
      recorder.onerror = () => {
        reject(new Error('Recording failed during capture.'));
      };
      recorder.stop();
    });

    this.cleanupMic();

    const ctx = await this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const peaks = extractPeaksFromAudioBuffer(decoded, 88);

    return {
      blob,
      duration: decoded.duration,
      waveformPeaks: peaks,
    };
  }

  public cleanupMic(): void {
    try {
      this.micSource?.disconnect();
      this.analyser?.disconnect();
    } catch {
      // ignore
    }
    this.micSource = null;
    this.analyser = null;
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    this.mediaRecorder = null;
    this.recordedChunks = [];
  }

  public async exportProjectMixWav(tracks: Track[], masterVolume: number): Promise<Blob> {
    const recordedTracks = tracks.filter((t) => t.hasAudio);
    if (recordedTracks.length === 0) {
      throw new Error('No recorded tracks available to export.');
    }

    const buffers = await Promise.all(
      recordedTracks.map(async (t) => ({
        track: t,
        buffer: await this.loadTrackBuffer(t),
      })),
    );

    let maxDuration = 0;
    for (const b of buffers) {
      if (b.buffer) maxDuration = Math.max(maxDuration, b.buffer.duration);
    }
    if (maxDuration <= 0) {
      throw new Error('Recorded audio buffers are empty.');
    }

    const sampleRate = 44100;
    const offline = new OfflineAudioContext(1, Math.ceil(maxDuration * sampleRate), sampleRate);
    const offlineMaster = offline.createGain();
    offlineMaster.gain.value = Math.max(0, Math.min(1, masterVolume / 100));
    offlineMaster.connect(offline.destination);

    const anySolo = tracks.some((t) => t.solo);
    for (const item of buffers) {
      if (!item.buffer) continue;
      const gVal = this.computeTrackGain(item.track, anySolo);
      if (gVal <= 0) continue;
      const src = offline.createBufferSource();
      src.buffer = item.buffer;
      const gain = offline.createGain();
      gain.gain.value = gVal;
      src.connect(gain);
      gain.connect(offlineMaster);
      src.start(0);
    }

    const rendered = await offline.startRendering();
    return encodeWavFromFloat32(rendered.getChannelData(0), sampleRate);
  }
}

export const audioEngine = new HarmonyAudioEngine();
