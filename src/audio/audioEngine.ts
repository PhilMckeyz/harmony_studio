import { TimeSignature, Track } from '../types/studio';
import { getTrackBlob } from '../db/studioDb';
import {
  encodeWavFromFloat32,
  extractPeaksFromSamples,
} from './demoAudio';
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

export interface RecordingSessionConfig {
  tracks: Track[];
  excludedTrackId: string;
  masterVolume: number;
  bpm: number;
  timeSignature: TimeSignature;
  metronomeEnabled: boolean;
  countInBars: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  manualSyncOffsetMs: number;
}

const WORKLET_PROCESSOR_CODE = `
class HarmonyPcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const copy = new Float32Array(input[0]);
      this.port.postMessage({ samples: copy, blockStartTime: currentTime }, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('harmony-pcm-capture', HarmonyPcmCaptureProcessor);
`;

class HarmonyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private workletLoaded = false;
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

  // Sample-accurate recording state
  private mediaStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private captureNode: AudioNode | null = null;
  private silentSinkGain: GainNode | null = null;
  private scheduledCountInOscs: OscillatorNode[] = [];

  private recordingStartCtxTime = 0;
  private captureFromCtxTime = 0;
  private capturedChunks: Float32Array[] = [];
  private capturedSampleCount = 0;
  private hasStartedCapturing = false;
  private lastDetectedLatencyMs = 45;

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
      this.workletLoaded = false;
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public getLastDetectedLatencyMs(): number {
    if (this.ctx) {
      const ctxOut = (this.ctx as unknown as { outputLatency?: number }).outputLatency;
      const outSec =
        typeof ctxOut === 'number' && ctxOut > 0
          ? ctxOut
          : Math.max(0.025, this.ctx.baseLatency || 0.025);
      return Math.round((outSec + 0.02) * 1000);
    }
    return this.lastDetectedLatencyMs;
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

  private async preloadPlayableBuffers(
    tracks: Track[],
    excludedTrackId?: string,
  ): Promise<{ track: Track; buffer: AudioBuffer | null }[]> {
    const playableTracks = tracks.filter((t) => t.hasAudio && t.id !== excludedTrackId);
    return Promise.all(
      playableTracks.map(async (t) => ({
        track: t,
        buffer: await this.loadTrackBuffer(t),
      })),
    );
  }

  private scheduleLoadedPlaybackAt(
    ctx: AudioContext,
    loadedBuffers: { track: Track; buffer: AudioBuffer | null }[],
    tracks: Track[],
    startTime: number,
    offsetSec: number,
    masterVolume: number,
    metronome: MetronomeOptions,
    excludedTrackId?: string,
  ): number {
    this.stopPlaybackSourcesOnly();
    this.stopMetronome();

    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        Math.max(0, Math.min(1, masterVolume / 100)),
        ctx.currentTime,
      );
    }

    const anySolo = tracks.some((t) => t.solo && t.id !== excludedTrackId);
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

  public async startPlayback(
    tracks: Track[],
    offsetSec: number,
    masterVolume: number,
    metronome: MetronomeOptions,
    excludedTrackId?: string,
  ): Promise<number> {
    const ctx = await this.ensureContext();
    const loadedBuffers = await this.preloadPlayableBuffers(tracks, excludedTrackId);
    const startTime = ctx.currentTime + 0.04;
    return this.scheduleLoadedPlaybackAt(
      ctx,
      loadedBuffers,
      tracks,
      startTime,
      offsetSec,
      masterVolume,
      metronome,
      excludedTrackId,
    );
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
      this.startMetronomeFrom(Math.max(this.playbackStartCtxTime, this.ctx.currentTime + 0.02), elapsed);
    } else if (!metronome.enabled && wasEnabled) {
      this.stopMetronome();
    }
  }

  private scheduleClick(
    time: number,
    isAccent: boolean,
    isSecondaryAccent = false,
    trackOsc?: OscillatorNode[],
  ): void {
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
    if (trackOsc) {
      trackOsc.push(osc);
    }
  }

  private startMetronomeFrom(startCtxTime: number, offsetSec: number): void {
    this.stopMetronome();
    const beatDur = 60 / Math.max(30, Math.min(240, this.metronomeOpts.bpm || 120));
    const beatsPassed = Math.floor(offsetSec / beatDur);
    const remainder = offsetSec - beatsPassed * beatDur;

    this.currentBeatIndex = remainder > 0.005 ? beatsPassed + 1 : beatsPassed;
    this.nextClickCtxTime =
      remainder > 0.005 ? startCtxTime + (beatDur - remainder) : startCtxTime;

    const tickScheduler = () => {
      if (!this.ctx || !this.metronomeOpts.enabled) return;
      const beatsPerBar = getBeatsPerBar(this.metronomeOpts.timeSignature);
      const curBeatDur = 60 / Math.max(30, Math.min(240, this.metronomeOpts.bpm || 120));

      while (this.nextClickCtxTime < this.ctx.currentTime + 0.15) {
        if (this.nextClickCtxTime >= this.ctx.currentTime - 0.01) {
          const beatInBar = this.currentBeatIndex % beatsPerBar;
          const isAccent = beatInBar === 0;
          const isSecondary = this.metronomeOpts.timeSignature === '6/8' && beatInBar === 3;
          this.scheduleClick(this.nextClickCtxTime, isAccent, isSecondary);
        }
        this.nextClickCtxTime += curBeatDur;
        this.currentBeatIndex += 1;
      }
    };

    tickScheduler();
    this.metronomeTimer = window.setInterval(tickScheduler, 25);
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

  private async requestMicrophone(
    echoCancellation: boolean,
    noiseSuppression: boolean,
  ): Promise<MediaStream> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone recording is not supported in this browser.');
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
        throw new Error(
          'Microphone permission was denied. Please allow microphone access in your browser settings and try again.',
        );
      }
      if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        throw new Error('No microphone was found on this device. Connect a microphone and try again.');
      }
      throw new Error(domErr?.message || 'Unable to access microphone.');
    }
  }

  private async attachCapturePipeline(ctx: AudioContext, stream: MediaStream): Promise<void> {
    this.capturedChunks = [];
    this.capturedSampleCount = 0;
    this.hasStartedCapturing = false;

    this.micSource = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.micSource.connect(this.analyser);

    // Silent sink keeps AudioWorkletNode / ScriptProcessorNode pulling audio frames without feedback
    this.silentSinkGain = ctx.createGain();
    this.silentSinkGain.gain.value = 0;
    this.silentSinkGain.connect(ctx.destination);

    const handleBlock = (samples: Float32Array, blockStartTime: number) => {
      const sampleRate = ctx.sampleRate;
      const blockDuration = samples.length / sampleRate;
      const blockEndTime = blockStartTime + blockDuration;

      if (blockEndTime <= this.captureFromCtxTime) {
        return;
      }

      if (!this.hasStartedCapturing) {
        this.hasStartedCapturing = true;
        if (blockStartTime < this.captureFromCtxTime) {
          const skipSamples = Math.min(
            samples.length,
            Math.max(0, Math.round((this.captureFromCtxTime - blockStartTime) * sampleRate)),
          );
          const sliced = samples.slice(skipSamples);
          if (sliced.length > 0) {
            this.capturedChunks.push(sliced);
            this.capturedSampleCount += sliced.length;
          }
          return;
        }
        // If first kept block starts slightly after captureFromCtxTime, pad exact zero offset
        const gapSamples = Math.round((blockStartTime - this.captureFromCtxTime) * sampleRate);
        if (gapSamples > 0 && gapSamples < sampleRate) {
          const pad = new Float32Array(gapSamples);
          this.capturedChunks.push(pad);
          this.capturedSampleCount += pad.length;
        }
      }

      this.capturedChunks.push(samples);
      this.capturedSampleCount += samples.length;
    };

    if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
      try {
        if (!this.workletLoaded) {
          const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);
          try {
            await ctx.audioWorklet.addModule(blobUrl);
            this.workletLoaded = true;
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
        const workletNode = new AudioWorkletNode(ctx, 'harmony-pcm-capture', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
        });
        workletNode.port.onmessage = (ev: MessageEvent<{ samples: Float32Array; blockStartTime: number }>) => {
          if (ev.data?.samples) {
            handleBlock(ev.data.samples, ev.data.blockStartTime);
          }
        };
        this.micSource.connect(workletNode);
        workletNode.connect(this.silentSinkGain);
        this.captureNode = workletNode;
        return;
      } catch {
        // Fall through to ScriptProcessorNode fallback
      }
    }

    // Fallback for browsers without AudioWorklet support
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (ev: AudioProcessingEvent) => {
      const ch0 = ev.inputBuffer.getChannelData(0);
      const copy = new Float32Array(ch0);
      const blockStartTime = ctx.currentTime - copy.length / ctx.sampleRate;
      handleBlock(copy, blockStartTime);
    };
    this.micSource.connect(processor);
    processor.connect(this.silentSinkGain);
    this.captureNode = processor;
  }

  public async startSynchronizedRecording(config: RecordingSessionConfig): Promise<{
    countInStartCtxTime: number;
    recordingStartCtxTime: number;
    totalCountInBeats: number;
    beatDurationSec: number;
  }> {
    const ctx = await this.ensureContext();
    const stream = await this.requestMicrophone(config.echoCancellation, config.noiseSuppression);

    // Preload & decode all backing buffers BEFORE scheduling the clock so there is zero async jitter
    const loadedBuffers = await this.preloadPlayableBuffers(config.tracks, config.excludedTrackId);

    // Compute exact hardware round-trip latency compensation
    const ctxOut = (ctx as unknown as { outputLatency?: number }).outputLatency;
    const outputLatencySec =
      typeof ctxOut === 'number' && ctxOut > 0
        ? ctxOut
        : Math.max(0.025, ctx.baseLatency || 0.025);

    const trackSettings = stream.getAudioTracks()[0]?.getSettings?.() as
      | { latency?: number }
      | undefined;
    const inputLatencySec =
      typeof trackSettings?.latency === 'number' && trackSettings.latency > 0
        ? trackSettings.latency
        : 0.02;

    const autoRoundTripSec = outputLatencySec + inputLatencySec;
    this.lastDetectedLatencyMs = Math.round(autoRoundTripSec * 1000);
    const totalLatencyCompensationSec = Math.max(
      0,
      autoRoundTripSec + config.manualSyncOffsetMs / 1000,
    );

    const beatsPerBar = getBeatsPerBar(config.timeSignature);
    const beatDurationSec = 60 / Math.max(30, Math.min(240, config.bpm || 120));
    const totalCountInBeats = Math.max(0, config.countInBars) * beatsPerBar;

    const countInStartCtxTime = ctx.currentTime + 0.08;
    const recordingStartCtxTime =
      totalCountInBeats > 0
        ? countInStartCtxTime + totalCountInBeats * beatDurationSec
        : ctx.currentTime + 0.12;

    this.recordingStartCtxTime = recordingStartCtxTime;
    this.captureFromCtxTime = recordingStartCtxTime + totalLatencyCompensationSec;

    // Attach mic capture node before recordingStartCtxTime arrives
    await this.attachCapturePipeline(ctx, stream);

    // Schedule count-in clicks on the exact same Web Audio clock
    this.scheduledCountInOscs = [];
    for (let i = 0; i < totalCountInBeats; i++) {
      const clickTime = countInStartCtxTime + i * beatDurationSec;
      const beatInBar = i % beatsPerBar;
      const isAccent = beatInBar === 0;
      const isSecondary = config.timeSignature === '6/8' && beatInBar === 3;
      this.scheduleClick(clickTime, isAccent, isSecondary, this.scheduledCountInOscs);
    }

    // Schedule backing tracks and playback metronome at the EXACT downbeat (recordingStartCtxTime)
    this.scheduleLoadedPlaybackAt(
      ctx,
      loadedBuffers,
      config.tracks,
      recordingStartCtxTime,
      0,
      config.masterVolume,
      {
        enabled: config.metronomeEnabled,
        bpm: config.bpm,
        timeSignature: config.timeSignature,
      },
      config.excludedTrackId,
    );

    return {
      countInStartCtxTime,
      recordingStartCtxTime,
      totalCountInBeats,
      beatDurationSec,
    };
  }

  public getContextCurrentTime(): number {
    return this.ctx?.currentTime ?? 0;
  }

  public getRecordingElapsedSec(): number {
    if (!this.ctx) return 0;
    return Math.max(0, this.ctx.currentTime - this.recordingStartCtxTime);
  }

  public cancelRecordingSession(): void {
    for (const osc of this.scheduledCountInOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    this.scheduledCountInOscs = [];
    this.stopPlayback(true);
    this.cleanupMic();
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
    const ctx = await this.ensureContext();
    const stopCtxTime = ctx.currentTime;
    this.stopPlayback(true);

    // Wait briefly for the final 128-sample AudioWorklet quantum message to flush
    await new Promise((resolve) => window.setTimeout(resolve, 45));

    const sampleRate = ctx.sampleRate;
    const totalSamples = this.capturedSampleCount;
    const chunks = this.capturedChunks;
    const expectedSamples = Math.max(
      Math.round(0.1 * sampleRate),
      Math.round((stopCtxTime - this.recordingStartCtxTime) * sampleRate),
    );

    this.cleanupMic();

    const finalLength =
      totalSamples > 0 ? Math.min(totalSamples, expectedSamples) : Math.round(0.1 * sampleRate);
    const merged = new Float32Array(finalLength);

    let writeOffset = 0;
    for (const chunk of chunks) {
      if (writeOffset >= finalLength) break;
      const take = Math.min(chunk.length, finalLength - writeOffset);
      merged.set(chunk.subarray(0, take), writeOffset);
      writeOffset += take;
    }

    const blob = encodeWavFromFloat32(merged, sampleRate);
    const peaks = extractPeaksFromSamples(merged, 88);

    return {
      blob,
      duration: merged.length / sampleRate,
      waveformPeaks: peaks,
    };
  }

  public cleanupMic(): void {
    try {
      this.micSource?.disconnect();
      this.analyser?.disconnect();
      this.captureNode?.disconnect();
      this.silentSinkGain?.disconnect();
    } catch {
      // ignore
    }
    if (this.captureNode && 'port' in this.captureNode) {
      (this.captureNode as AudioWorkletNode).port.onmessage = null;
    }
    if (this.captureNode && 'onaudioprocess' in this.captureNode) {
      (this.captureNode as ScriptProcessorNode).onaudioprocess = null;
    }
    this.micSource = null;
    this.analyser = null;
    this.captureNode = null;
    this.silentSinkGain = null;
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    this.capturedChunks = [];
    this.capturedSampleCount = 0;
    this.hasStartedCapturing = false;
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
