import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CountInBars,
  Project,
  StudioSettings,
  TimeSignature,
  Track,
  TrackColorKey,
} from '../types/studio';
import { audioEngine } from '../audio/audioEngine';
import { deleteTrackBlob, saveTrackBlob } from '../db/studioDb';
import { formatTimecode, getBarDurationSeconds } from '../utils/format';
import { TrackRow } from './TrackRow';
import { AddTrackModal } from './AddTrackModal';
import { SettingsModal } from './SettingsModal';

interface StudioViewProps {
  project: Project;
  isSaving: boolean;
  settings: StudioSettings;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onUpdateProject: (updated: Project) => void;
  onUpdateSettings: (next: StudioSettings) => void;
  onOpenLibrary: () => void;
  onTriggerInstall: () => void;
}

type RecordingPhase = 'idle' | 'count-in' | 'recording';

const TIME_SIGNATURES: TimeSignature[] = ['4/4', '3/4', '6/8', '2/4'];
const COUNT_IN_OPTIONS: { value: CountInBars; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 1, label: '1 bar' },
  { value: 2, label: '2 bars' },
];

export const StudioView: React.FC<StudioViewProps> = ({
  project,
  isSaving,
  settings,
  isInstallable,
  isInstalled,
  isIOS,
  onUpdateProject,
  onUpdateSettings,
  onOpenLibrary,
  onTriggerInstall,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [masterVolume, setMasterVolume] = useState(90);

  const [recordingTrackId, setRecordingTrackId] = useState<string | null>(null);
  const [recordingPhase, setRecordingPhase] = useState<RecordingPhase>('idle');
  const [countInInfo, setCountInInfo] = useState<{ beat: number; total: number }>({
    beat: 0,
    total: 0,
  });
  const [recordingElapsedSec, setRecordingElapsedSec] = useState(0);
  const [livePeaks, setLivePeaks] = useState<number[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.title);
  const [bpmDraft, setBpmDraft] = useState(String(project.bpm));
  const [isAddTrackOpen, setIsAddTrackOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const rafRef = useRef<number | null>(null);
  const lastPeakSampleRef = useRef<number>(0);
  const recCancelledRef = useRef<boolean>(false);
  const recSessionRef = useRef<{
    countInStartCtxTime: number;
    recordingStartCtxTime: number;
    totalCountInBeats: number;
    beatDurationSec: number;
  } | null>(null);

  // Sync drafts when switching projects
  useEffect(() => {
    setTitleDraft(project.title);
    setBpmDraft(String(project.bpm));
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setRecordingTrackId(null);
    setRecordingPhase('idle');
    setErrorMessage(null);
    recSessionRef.current = null;
    audioEngine.cancelRecordingSession();
  }, [project.id]);

  // Keep bpmDraft aligned when changed via buttons
  useEffect(() => {
    setBpmDraft(String(project.bpm));
  }, [project.bpm]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioEngine.cancelRecordingSession();
    };
  }, []);

  // Live mix updates while playing or recording overdub
  useEffect(() => {
    if (isPlaying || recordingPhase === 'recording' || recordingPhase === 'count-in') {
      audioEngine.updateMix(
        project.tracks,
        masterVolume,
        recordingTrackId ?? undefined,
      );
    }
  }, [project.tracks, masterVolume, isPlaying, recordingPhase, recordingTrackId]);

  useEffect(() => {
    if (isPlaying || recordingPhase === 'recording' || recordingPhase === 'count-in') {
      audioEngine.updateMetronome({
        enabled: project.metronomeEnabled,
        bpm: project.bpm,
        timeSignature: project.timeSignature,
      });
    }
  }, [project.metronomeEnabled, project.bpm, project.timeSignature, isPlaying, recordingPhase]);

  const maxTrackDuration = useMemo(() => {
    return project.tracks.reduce((max, t) => Math.max(max, t.duration || 0), 0);
  }, [project.tracks]);

  // Timeline duration expands cleanly to fit recorded tracks or recording progress (minimum 16s / 8 bars)
  const timelineDurationSec = useMemo(() => {
    const barSec = getBarDurationSeconds(project.bpm, project.timeSignature);
    const minBarsSec = barSec * 8;
    return Math.max(minBarsSec, maxTrackDuration, recordingElapsedSec + 2);
  }, [project.bpm, project.timeSignature, maxTrackDuration, recordingElapsedSec]);

  const timelineBars = useMemo(() => {
    const barSec = getBarDurationSeconds(project.bpm, project.timeSignature);
    const totalBars = Math.max(16, Math.ceil(timelineDurationSec / barSec));
    const step = totalBars > 28 ? 8 : 4;
    const markers: number[] = [];
    for (let b = 1; b <= totalBars; b += step) {
      markers.push(b);
    }
    return markers;
  }, [project.bpm, project.timeSignature, timelineDurationSec]);

  const activeRecordingTrack = useMemo(
    () => project.tracks.find((t) => t.id === recordingTrackId) ?? null,
    [project.tracks, recordingTrackId],
  );

  const playheadRatio = useMemo(() => {
    const pos = recordingPhase === 'recording' ? recordingElapsedSec : currentTimeSec;
    if (timelineDurationSec <= 0) return 0;
    return Math.max(0, Math.min(1, pos / timelineDurationSec));
  }, [recordingPhase, recordingElapsedSec, currentTimeSec, timelineDurationSec]);

  // Animation loop for playback position
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const pos = audioEngine.getCurrentPositionSec();
      if (maxTrackDuration > 0 && pos >= maxTrackDuration) {
        audioEngine.stopPlayback(true);
        setIsPlaying(false);
        setCurrentTimeSec(0);
        return;
      }
      setCurrentTimeSec(pos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, maxTrackDuration]);

  // Animation loop locked to AudioContext clock for count-in & live recording waveform
  useEffect(() => {
    if (recordingPhase === 'idle') return;

    const tickRec = () => {
      const session = recSessionRef.current;
      if (!session) return;

      const ctxNow = audioEngine.getContextCurrentTime();
      if (ctxNow < session.recordingStartCtxTime) {
        const beatNum = Math.min(
          session.totalCountInBeats,
          Math.max(1, Math.floor((ctxNow - session.countInStartCtxTime) / session.beatDurationSec) + 1),
        );
        setCountInInfo((prev) =>
          prev.beat === beatNum && prev.total === session.totalCountInBeats
            ? prev
            : { beat: beatNum, total: session.totalCountInBeats },
        );
        setMicLevel(audioEngine.sampleMicLevel());
      } else {
        setRecordingPhase((prev) => (prev === 'count-in' ? 'recording' : prev));
        const elapsed = audioEngine.getRecordingElapsedSec();
        setRecordingElapsedSec(elapsed);

        const level = audioEngine.sampleMicLevel();
        setMicLevel(level);

        const perfNow = performance.now();
        if (perfNow - lastPeakSampleRef.current >= 95) {
          lastPeakSampleRef.current = perfNow;
          setLivePeaks((prev) => [...prev.slice(-110), Math.max(0.08, level)]);
        }
      }

      rafRef.current = requestAnimationFrame(tickRec);
    };
    rafRef.current = requestAnimationFrame(tickRec);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [recordingPhase]);

  const handlePlayAll = async () => {
    if (recordingPhase !== 'idle') return;
    setErrorMessage(null);
    const hasAnyAudio = project.tracks.some((t) => t.hasAudio);
    if (!hasAnyAudio && !project.metronomeEnabled) {
      setErrorMessage('Record at least one vocal track or enable the metronome to play.');
      return;
    }

    try {
      const startFrom =
        maxTrackDuration > 0 && currentTimeSec >= maxTrackDuration - 0.05 ? 0 : currentTimeSec;
      await audioEngine.startPlayback(project.tracks, startFrom, masterVolume, {
        enabled: project.metronomeEnabled,
        bpm: project.bpm,
        timeSignature: project.timeSignature,
      });
      setIsPlaying(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start audio playback.');
    }
  };

  const handlePause = () => {
    if (!isPlaying) return;
    audioEngine.stopPlayback(false);
    setCurrentTimeSec(audioEngine.getCurrentPositionSec());
    setIsPlaying(false);
  };

  const handleStop = () => {
    audioEngine.stopPlayback(true);
    setIsPlaying(false);
    setCurrentTimeSec(0);
  };

  const handleReturnToBeginning = async () => {
    audioEngine.setOffset(0);
    setCurrentTimeSec(0);
    if (isPlaying) {
      await audioEngine.startPlayback(project.tracks, 0, masterVolume, {
        enabled: project.metronomeEnabled,
        bpm: project.bpm,
        timeSignature: project.timeSignature,
      });
    }
  };

  const handleSeekRatio = async (ratio: number) => {
    if (recordingPhase !== 'idle') return;
    const targetSec = Math.max(0, Math.min(timelineDurationSec, ratio * timelineDurationSec));
    const clampedToAudio = maxTrackDuration > 0 ? Math.min(maxTrackDuration, targetSec) : targetSec;
    audioEngine.setOffset(clampedToAudio);
    setCurrentTimeSec(clampedToAudio);
    if (isPlaying) {
      await audioEngine.startPlayback(project.tracks, clampedToAudio, masterVolume, {
        enabled: project.metronomeEnabled,
        bpm: project.bpm,
        timeSignature: project.timeSignature,
      });
    }
  };

  const handleStartRecording = async (trackId: string) => {
    if (recordingPhase !== 'idle' || isPlaying) return;
    setErrorMessage(null);
    recCancelledRef.current = false;

    try {
      const session = await audioEngine.startSynchronizedRecording({
        tracks: project.tracks,
        excludedTrackId: trackId,
        masterVolume,
        bpm: project.bpm,
        timeSignature: project.timeSignature,
        metronomeEnabled: project.metronomeEnabled,
        countInBars: project.countInBars,
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        manualSyncOffsetMs: settings.recordingSyncOffsetMs,
      });

      if (recCancelledRef.current) {
        audioEngine.cancelRecordingSession();
        return;
      }

      recSessionRef.current = session;
      lastPeakSampleRef.current = performance.now();
      setRecordingTrackId(trackId);
      setRecordingElapsedSec(0);
      setLivePeaks([]);
      setMicLevel(0);

      if (session.totalCountInBeats > 0) {
        setCountInInfo({ beat: 1, total: session.totalCountInBeats });
        setRecordingPhase('count-in');
      } else {
        setRecordingPhase('recording');
      }
    } catch (err) {
      audioEngine.cancelRecordingSession();
      recSessionRef.current = null;
      setRecordingPhase('idle');
      setRecordingTrackId(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start recording.');
    }
  };

  const handleStopRecording = async () => {
    if (recordingPhase === 'idle' || !recordingTrackId) return;

    if (recordingPhase === 'count-in') {
      recCancelledRef.current = true;
      recSessionRef.current = null;
      audioEngine.cancelRecordingSession();
      setRecordingPhase('idle');
      setRecordingTrackId(null);
      setRecordingElapsedSec(0);
      setLivePeaks([]);
      setMicLevel(0);
      return;
    }

    const targetTrackId = recordingTrackId;
    recSessionRef.current = null;

    try {
      const result = await audioEngine.stopRecordingCapture();
      await saveTrackBlob(targetTrackId, result.blob);
      audioEngine.invalidateTrackCache(targetTrackId);

      const nextTracks = project.tracks.map((t) =>
        t.id === targetTrackId
          ? {
              ...t,
              hasAudio: true,
              duration: result.duration,
              waveformPeaks: result.waveformPeaks,
              audioVersion: t.audioVersion + 1,
            }
          : t,
      );

      onUpdateProject({
        ...project,
        tracks: nextTracks,
        updatedAt: Date.now(),
      });
      setCurrentTimeSec(0);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save recording.');
    } finally {
      setRecordingPhase('idle');
      setRecordingTrackId(null);
      setRecordingElapsedSec(0);
      setLivePeaks([]);
      setMicLevel(0);
    }
  };

  const handleToggleMute = (trackId: string) => {
    const nextTracks = project.tracks.map((t) =>
      t.id === trackId ? { ...t, muted: !t.muted } : t,
    );
    onUpdateProject({ ...project, tracks: nextTracks, updatedAt: Date.now() });
  };

  const handleToggleSolo = (trackId: string) => {
    const nextTracks = project.tracks.map((t) =>
      t.id === trackId ? { ...t, solo: !t.solo } : t,
    );
    onUpdateProject({ ...project, tracks: nextTracks, updatedAt: Date.now() });
  };

  const handleVolumeChange = (trackId: string, volume: number) => {
    const nextTracks = project.tracks.map((t) =>
      t.id === trackId ? { ...t, volume } : t,
    );
    onUpdateProject({ ...project, tracks: nextTracks, updatedAt: Date.now() });
  };

  const handleClearAudio = async (trackId: string) => {
    await deleteTrackBlob(trackId);
    audioEngine.invalidateTrackCache(trackId);
    const nextTracks = project.tracks.map((t) =>
      t.id === trackId
        ? {
            ...t,
            hasAudio: false,
            duration: 0,
            waveformPeaks: [],
            audioVersion: t.audioVersion + 1,
          }
        : t,
    );
    onUpdateProject({ ...project, tracks: nextTracks, updatedAt: Date.now() });
  };

  const handleRenameTrack = (trackId: string, newName: string) => {
    const nextTracks = project.tracks.map((t) =>
      t.id === trackId ? { ...t, name: newName } : t,
    );
    onUpdateProject({ ...project, tracks: nextTracks, updatedAt: Date.now() });
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (project.tracks.length <= 1) return;
    await deleteTrackBlob(trackId);
    audioEngine.invalidateTrackCache(trackId);
    const nextTracks = project.tracks.filter((t) => t.id !== trackId);
    onUpdateProject({ ...project, tracks: nextTracks, updatedAt: Date.now() });
  };

  const handleAddTrack = (name: string, colorKey: TrackColorKey) => {
    const newTrack: Track = {
      id: `track-${crypto.randomUUID()}`,
      name,
      colorKey,
      volume: 82,
      muted: false,
      solo: false,
      hasAudio: false,
      duration: 0,
      waveformPeaks: [],
      audioVersion: 1,
    };
    onUpdateProject({
      ...project,
      tracks: [...project.tracks, newTrack],
      updatedAt: Date.now(),
    });
  };

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== project.title) {
      onUpdateProject({ ...project, title: trimmed, updatedAt: Date.now() });
    } else {
      setTitleDraft(project.title);
    }
    setIsEditingTitle(false);
  };

  const updateBpm = (nextVal: number) => {
    const clamped = Math.max(40, Math.min(220, Math.round(nextVal)));
    setBpmDraft(String(clamped));
    onUpdateProject({ ...project, bpm: clamped, updatedAt: Date.now() });
  };

  const cycleTimeSignature = () => {
    const idx = TIME_SIGNATURES.indexOf(project.timeSignature);
    const next = TIME_SIGNATURES[(idx + 1) % TIME_SIGNATURES.length];
    onUpdateProject({ ...project, timeSignature: next, updatedAt: Date.now() });
  };

  const cycleCountIn = () => {
    const order: CountInBars[] = [0, 1, 2];
    const idx = order.indexOf(project.countInBars);
    const next = order[(idx + 1) % order.length];
    onUpdateProject({ ...project, countInBars: next, updatedAt: Date.now() });
  };

  const handleExportMix = async () => {
    const wavBlob = await audioEngine.exportProjectMixWav(project.tracks, masterVolume);
    const url = URL.createObjectURL(wavBlob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${project.title.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'harmony-mix'}.wav`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const isAnyRecording = recordingPhase !== 'idle';
  const backingTrackNames = project.tracks
    .filter((t) => t.hasAudio && t.id !== recordingTrackId && !t.muted)
    .map((t) => t.name.charAt(0).toUpperCase() + t.name.slice(1).toLowerCase());

  const headphoneBackingText =
    backingTrackNames.length > 0
      ? `Playing ${backingTrackNames.join(' & ')} in ${
          project.metronomeEnabled ? 'headphones' : 'your headphones'
        }`
      : 'Monitoring microphone input';

  // Order tracks so active recording track appears at top on mobile (matching Recording_State__Mobile_.html)
  const orderedTracksForMobile = isAnyRecording
    ? [
        ...project.tracks.filter((t) => t.id === recordingTrackId),
        ...project.tracks.filter((t) => t.id !== recordingTrackId),
      ]
    : project.tracks;

  return (
    <div className="min-h-screen flex flex-col justify-between bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
        {/* Desktop Header */}
        <div className="hidden md:flex max-w-[1360px] mx-auto px-page-margin h-16 items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-md min-w-0">
            <button
              type="button"
              onClick={() => {
                if (!isAnyRecording) onOpenLibrary();
              }}
              disabled={isAnyRecording}
              className="flex items-center gap-gutter-sm text-light-on-surface dark:text-dark-on-surface hover:opacity-80 transition-opacity duration-state-change cursor-pointer disabled:cursor-default shrink-0"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary">
                <span className="material-symbols-outlined text-[20px]">graphic_eq</span>
              </span>
              <span className="font-headline text-headline-md whitespace-nowrap">
                Harmony Studio
              </span>
            </button>

            <span className="text-light-outline-variant dark:text-dark-outline-variant">/</span>

            {isEditingTitle ? (
              <input
                type="text"
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(project.title);
                    setIsEditingTitle(false);
                  }
                }}
                aria-label="Project title"
                className="rounded border border-light-primary bg-light-surface-container-lowest dark:bg-dark-surface-container px-gutter-sm py-gutter-xs font-body text-title-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!isAnyRecording) {
                    setTitleDraft(project.title);
                    setIsEditingTitle(true);
                  }
                }}
                className="flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer min-w-0"
              >
                <span className="font-body text-title-md truncate">{project.title}</span>
                {!isAnyRecording && (
                  <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    edit
                  </span>
                )}
              </button>
            )}

            {isAnyRecording && activeRecordingTrack ? (
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-record-red-container dark:bg-record-red/20 text-light-on-error-container dark:text-dark-error shrink-0">
                <span className="w-2 h-2 rounded-full bg-record-red" />
                <span className="font-body text-label-sm">
                  {recordingPhase === 'count-in'
                    ? `Count-in (${countInInfo.beat}/${countInInfo.total})`
                    : `Recording ${activeRecordingTrack.name}`}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                <span className="material-symbols-outlined text-[14px] text-success">
                  {isSaving ? 'sync' : 'check_circle'}
                </span>
                <span className="font-body text-body-sm">{isSaving ? 'Saving...' : 'Saved'}</span>
              </span>
            )}
          </div>

          <nav className="flex items-center gap-gutter-sm shrink-0" aria-label="Studio navigation">
            <button
              type="button"
              disabled={isAnyRecording}
              onClick={onOpenLibrary}
              className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors duration-state-change cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                folder_open
              </span>
              <span className="font-body text-label-lg whitespace-nowrap">Projects</span>
            </button>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Studio settings"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors duration-state-change cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">settings</span>
            </button>
          </nav>
        </div>

        {/* Mobile Header */}
        <div className="md:hidden px-gutter-lg h-14 flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <button
              type="button"
              disabled={isAnyRecording}
              onClick={onOpenLibrary}
              aria-label="Open Project Library"
              className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">graphic_eq</span>
            </button>
            <div className="flex flex-col min-w-0">
              <span className="font-body text-title-md leading-tight truncate">
                {project.title}
              </span>
              {isAnyRecording && activeRecordingTrack ? (
                <span className="inline-flex items-center gap-1 font-body text-label-sm text-record-red">
                  <span className="w-2 h-2 rounded-full bg-record-red" />
                  {recordingPhase === 'count-in'
                    ? `Count-in ${countInInfo.beat}/${countInInfo.total}`
                    : `Recording ${activeRecordingTrack.name}`}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="material-symbols-outlined text-[12px] text-success">
                    check_circle
                  </span>
                  {isSaving ? 'Saving...' : 'Saved'}
                </span>
              )}
            </div>
          </div>

          {isAnyRecording ? (
            <span className="font-mono text-mono-lg text-record-red tabular-nums shrink-0">
              {formatTimecode(recordingElapsedSec)}
            </span>
          ) : (
            <div className="flex items-center gap-gutter-xs shrink-0">
              <button
                type="button"
                onClick={onOpenLibrary}
                aria-label="Projects"
                className="inline-flex items-center justify-center w-10 h-10 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
              >
                <span className="material-symbols-outlined text-[20px]">folder_open</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                aria-label="Song settings"
                className="inline-flex items-center justify-center w-10 h-10 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
              >
                <span className="material-symbols-outlined text-[20px]">settings</span>
              </button>
            </div>
          )}
        </div>

        {/* Mobile Compact Song Settings Strip */}
        {!isAnyRecording && (
          <div className="md:hidden px-gutter-lg py-gutter-sm bg-light-surface-container-low dark:bg-dark-surface-container border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm overflow-x-auto">
            <div className="flex items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={cycleTimeSignature}
                aria-label="Change time signature"
                className="px-gutter-sm py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm tabular-nums"
              >
                {project.timeSignature}
              </button>
              <div className="inline-flex items-center rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high">
                <button
                  type="button"
                  onClick={() => updateBpm(project.bpm - 2)}
                  aria-label="Decrease BPM"
                  className="px-gutter-xs py-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  <span className="material-symbols-outlined text-[14px]">remove</span>
                </button>
                <span className="px-gutter-xs font-mono text-mono-sm tabular-nums">
                  {project.bpm} BPM
                </span>
                <button
                  type="button"
                  onClick={() => updateBpm(project.bpm + 2)}
                  aria-label="Increase BPM"
                  className="px-gutter-xs py-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() =>
                  onUpdateProject({
                    ...project,
                    metronomeEnabled: !project.metronomeEnabled,
                    updatedAt: Date.now(),
                  })
                }
                aria-pressed={project.metronomeEnabled}
                className={`inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded font-body text-label-sm ${
                  project.metronomeEnabled
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">timer</span>
                Click
              </button>
              <button
                type="button"
                onClick={cycleCountIn}
                aria-label="Cycle count-in bars"
                className="px-gutter-sm py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                {project.countInBars === 0
                  ? 'No count'
                  : `${project.countInBars} ${project.countInBars === 1 ? 'bar' : 'bars'}`}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-gutter-lg md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-md md:gap-gutter-lg pb-28 md:pb-32">
        {/* Error Feedback Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-light-error/40 bg-light-error-container dark:bg-dark-error-container px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md text-light-on-error-container dark:text-dark-on-error-container"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[20px] shrink-0">error</span>
              <span className="font-body text-body-md">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-black/10 shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        )}

        {/* Active Recording Banner (Desktop) OR Song Settings Panel (Desktop) */}
        {isAnyRecording && activeRecordingTrack ? (
          <>
            <section
              aria-label="Active recording status"
              className="hidden md:flex rounded-md border border-record-red/40 bg-record-red-container/60 dark:bg-record-red/15 px-gutter-lg py-gutter-md flex-wrap items-center justify-between gap-gutter-lg"
            >
              <div className="flex items-center gap-gutter-md">
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-record-red text-on-record-red">
                  <span className="material-symbols-outlined text-[20px]">mic</span>
                </span>
                <div className="flex flex-col">
                  <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {recordingPhase === 'count-in'
                      ? `Count-in for ${activeRecordingTrack.name} · Beat ${countInInfo.beat} of ${countInInfo.total}`
                      : `Recording ${activeRecordingTrack.name} · Live Take`}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {headphoneBackingText} ·{' '}
                    {project.metronomeEnabled
                      ? `Metronome active (${project.bpm} BPM)`
                      : `${project.bpm} BPM`}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-gutter-lg">
                <div className="flex items-center gap-gutter-sm">
                  <span className="w-2.5 h-2.5 rounded-full bg-record-red" />
                  <span className="font-mono text-mono-lg text-light-on-error-container dark:text-dark-error tabular-nums">
                    {formatTimecode(recordingElapsedSec)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="shrink-0 inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded-full bg-record-red text-on-record-red hover:opacity-90 cursor-pointer"
                >
                  <span className="material-symbols-outlined material-symbols-filled text-[18px]">
                    stop
                  </span>
                  <span className="font-body text-label-lg">
                    {recordingPhase === 'count-in' ? 'Cancel Count-in' : 'Stop Recording'}
                  </span>
                </button>
              </div>
            </section>

            {/* Mobile Headphone Monitoring Notice */}
            <div className="md:hidden rounded-md border border-record-red/40 bg-record-red-container/60 dark:bg-record-red/15 p-gutter-md flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[20px] text-record-red">
                headphones
              </span>
              <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                {recordingPhase === 'count-in'
                  ? `Count-in: Beat ${countInInfo.beat} of ${countInInfo.total} · ${project.bpm} BPM`
                  : `${headphoneBackingText} · ${project.bpm} BPM`}
              </span>
            </div>
          </>
        ) : (
          /* Desktop Song Settings Panel */
          <section
            aria-label="Song settings"
            className="hidden md:flex rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-gutter-lg py-gutter-md flex-wrap items-center justify-between gap-gutter-lg"
          >
            <div className="flex flex-wrap items-center gap-gutter-xl">
              {/* Song Title */}
              <div className="flex items-center gap-gutter-sm">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Song
                </span>
                <span className="font-body text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  {project.title}
                </span>
              </div>

              <span className="h-5 w-px bg-light-outline-variant dark:bg-dark-outline-variant" />

              {/* Time Signature */}
              <div className="flex items-center gap-gutter-sm">
                <label
                  htmlFor="time-sig"
                  className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Time
                </label>
                <select
                  id="time-sig"
                  value={project.timeSignature}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      timeSignature: e.target.value as TimeSignature,
                      updatedAt: Date.now(),
                    })
                  }
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container px-gutter-sm py-gutter-xs font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-0"
                >
                  {TIME_SIGNATURES.map((sig) => (
                    <option key={sig} value={sig}>
                      {sig}
                    </option>
                  ))}
                </select>
              </div>

              {/* BPM Selector */}
              <div className="flex items-center gap-gutter-sm">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tempo
                </span>
                <div className="inline-flex items-center rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container">
                  <button
                    type="button"
                    onClick={() => updateBpm(project.bpm - 1)}
                    aria-label="Decrease BPM"
                    className="px-gutter-sm py-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high rounded-l cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">remove</span>
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={bpmDraft}
                    onChange={(e) => setBpmDraft(e.target.value)}
                    onBlur={() => {
                      const parsed = Number(bpmDraft);
                      if (Number.isFinite(parsed) && parsed > 0) {
                        updateBpm(parsed);
                      } else {
                        setBpmDraft(String(project.bpm));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const parsed = Number(bpmDraft);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          updateBpm(parsed);
                        }
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    aria-label="BPM"
                    className="w-12 text-center border-0 bg-transparent p-0 font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums focus:ring-0 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => updateBpm(project.bpm + 1)}
                    aria-label="Increase BPM"
                    className="px-gutter-sm py-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high rounded-r cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                  </button>
                </div>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  BPM
                </span>
              </div>

              {/* Metronome Toggle */}
              <div className="inline-flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  timer
                </span>
                <span className="font-body text-label-lg">Metronome</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={project.metronomeEnabled}
                  aria-label="Toggle metronome"
                  onClick={() =>
                    onUpdateProject({
                      ...project,
                      metronomeEnabled: !project.metronomeEnabled,
                      updatedAt: Date.now(),
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-state-change ${
                    project.metronomeEnabled
                      ? 'bg-light-primary'
                      : 'bg-light-outline-variant dark:bg-dark-outline-variant'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-light-on-primary shadow-sm transition-transform ${
                      project.metronomeEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Count-in Selector */}
              <div className="flex items-center gap-gutter-sm">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Count-in
                </span>
                <div className="inline-flex rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-0.5">
                  {COUNT_IN_OPTIONS.map((opt) => {
                    const active = project.countInBars === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onUpdateProject({
                            ...project,
                            countInBars: opt.value,
                            updatedAt: Date.now(),
                          })
                        }
                        className={`px-gutter-sm py-gutter-xs rounded-sm font-body text-body-sm transition-colors cursor-pointer ${
                          active
                            ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface shadow-sm'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-gutter-sm">
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Headphone sync ready
              </span>
              <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary">
                headphones
              </span>
            </div>
          </section>
        )}

        {/* Desktop Multitrack Timeline Workspace */}
        <section
          aria-label="Multitrack workspace"
          className="hidden md:flex rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low overflow-hidden flex-col"
        >
          {/* Shared Horizontal Timeline Ruler */}
          <div className="grid grid-cols-[296px_1fr] border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container">
            <div className="px-gutter-lg py-gutter-sm border-r border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
                Vocal Parts ({project.tracks.length})
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {project.timeSignature} · {project.bpm}
              </span>
            </div>
            <div
              onClick={(e) => {
                if (isAnyRecording) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) {
                  handleSeekRatio((e.clientX - rect.left) / rect.width);
                }
              }}
              className={`relative px-gutter-lg py-gutter-sm flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums select-none ${
                isAnyRecording ? '' : 'cursor-pointer'
              }`}
            >
              {timelineBars.map((barNum) => (
                <span key={barNum}>{barNum}</span>
              ))}
              {/* Playhead Marker */}
              <div
                className={`absolute top-0 bottom-0 w-0.5 z-10 pointer-events-none ${
                  isAnyRecording ? 'bg-record-red' : 'bg-light-primary dark:bg-dark-primary'
                }`}
                style={{ left: `${Math.min(99, Math.max(0, playheadRatio * 100))}%` }}
              >
                <div
                  className={`w-2.5 h-2.5 -ml-1 rounded-full ${
                    isAnyRecording ? 'bg-record-red' : 'bg-light-primary dark:bg-dark-primary'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Track Rows */}
          {project.tracks.map((track) => {
            const otherNames = project.tracks
              .filter((t) => t.id !== track.id && t.hasAudio)
              .map((t) => t.name.charAt(0).toUpperCase() + t.name.slice(1).toLowerCase());
            const trackRatio =
              timelineDurationSec > 0 && track.duration > 0
                ? track.duration / timelineDurationSec
                : 1;

            return (
              <TrackRow
                key={track.id}
                track={track}
                isRecordingThisTrack={recordingTrackId === track.id}
                isAnyTrackRecording={isAnyRecording}
                isPlaying={isPlaying}
                playheadRatio={playheadRatio}
                trackDurationRatio={trackRatio}
                recordingElapsedSec={recordingElapsedSec}
                livePeaks={livePeaks}
                micLevel={micLevel}
                otherRecordedTrackNames={otherNames}
                canDeleteTrack={project.tracks.length > 1}
                onStartRecord={handleStartRecording}
                onStopRecord={handleStopRecording}
                onToggleMute={handleToggleMute}
                onToggleSolo={handleToggleSolo}
                onVolumeChange={handleVolumeChange}
                onClearAudio={handleClearAudio}
                onRenameTrack={handleRenameTrack}
                onDeleteTrack={handleDeleteTrack}
                onSeekTimelineRatio={handleSeekRatio}
              />
            );
          })}

          {/* + Add Track Footer Row */}
          {!isAnyRecording && (
            <div className="px-gutter-lg py-gutter-md bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-gutter-md">
              <button
                type="button"
                onClick={() => setIsAddTrackOpen(true)}
                className="shrink-0 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-highest transition-colors duration-state-change cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add
                </span>
                <span className="font-body text-label-lg">+ Add Track</span>
              </button>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add Bass, Baritone, Lead Vocal, or custom harmony parts (up to 8+ tracks)
              </span>
            </div>
          )}
        </section>

        {/* Mobile Vertically Stacked Tracks */}
        <div className="md:hidden flex flex-col gap-gutter-md">
          {orderedTracksForMobile.map((track) => {
            const otherNames = project.tracks
              .filter((t) => t.id !== track.id && t.hasAudio)
              .map((t) => t.name.charAt(0).toUpperCase() + t.name.slice(1).toLowerCase());
            const trackRatio =
              timelineDurationSec > 0 && track.duration > 0
                ? track.duration / timelineDurationSec
                : 1;

            return (
              <TrackRow
                key={track.id}
                track={track}
                isRecordingThisTrack={recordingTrackId === track.id}
                isAnyTrackRecording={isAnyRecording}
                isPlaying={isPlaying}
                playheadRatio={playheadRatio}
                trackDurationRatio={trackRatio}
                recordingElapsedSec={recordingElapsedSec}
                livePeaks={livePeaks}
                micLevel={micLevel}
                otherRecordedTrackNames={otherNames}
                canDeleteTrack={project.tracks.length > 1}
                onStartRecord={handleStartRecording}
                onStopRecord={handleStopRecording}
                onToggleMute={handleToggleMute}
                onToggleSolo={handleToggleSolo}
                onVolumeChange={handleVolumeChange}
                onClearAudio={handleClearAudio}
                onRenameTrack={handleRenameTrack}
                onDeleteTrack={handleDeleteTrack}
                onSeekTimelineRatio={handleSeekRatio}
              />
            );
          })}

          {!isAnyRecording && (
            <button
              type="button"
              onClick={() => setIsAddTrackOpen(true)}
              className="w-full min-h-[48px] rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-center gap-gutter-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]">add</span>
              <span className="font-body text-label-lg">+ Add Track</span>
            </button>
          )}
        </div>
      </main>

      {/* Master Playback Controls (Docked Bottom Bar) */}
      <footer className="sticky bottom-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-t border-light-outline-variant dark:border-dark-outline-variant">
        {/* Desktop Transport Bar */}
        <div className="hidden md:flex max-w-[1360px] mx-auto px-page-margin h-20 items-center justify-between gap-gutter-xl">
          {/* Left: Playback Position */}
          <div className="flex items-center gap-gutter-md min-w-[180px]">
            <span
              className={`font-mono text-mono-lg tabular-nums ${
                isAnyRecording ? 'text-record-red' : 'text-light-on-surface dark:text-dark-on-surface'
              }`}
            >
              {formatTimecode(isAnyRecording ? recordingElapsedSec : currentTimeSec)}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              / {formatTimecode(maxTrackDuration)}
            </span>
          </div>

          {/* Center: Transport Buttons */}
          {isAnyRecording ? (
            <div className="flex items-center gap-gutter-md">
              <button
                type="button"
                onClick={handleStopRecording}
                className="h-12 px-gutter-xl rounded-full bg-record-red text-on-record-red hover:opacity-90 inline-flex items-center gap-gutter-sm shadow-sm cursor-pointer"
              >
                <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                  stop
                </span>
                <span className="font-body text-label-lg">
                  {recordingPhase === 'count-in' ? 'Cancel Count-in' : 'Stop & Listen Back'}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-gutter-md shrink-0">
              <button
                type="button"
                onClick={handleReturnToBeginning}
                aria-label="Return to beginning"
                className="w-10 h-10 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high inline-flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">skip_previous</span>
              </button>
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop playback"
                className="w-10 h-10 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high inline-flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                  stop
                </span>
              </button>
              <button
                type="button"
                onClick={isPlaying ? handlePause : handlePlayAll}
                aria-label={isPlaying ? 'Pause playback' : 'Play All tracks'}
                className="shrink-0 h-12 px-gutter-xl rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container inline-flex items-center gap-gutter-sm shadow-sm transition-colors duration-state-change cursor-pointer"
              >
                <span className="material-symbols-outlined material-symbols-filled text-[24px]">
                  {isPlaying ? 'pause' : 'play_arrow'}
                </span>
                <span className="font-body text-label-lg">
                  {isPlaying ? 'Pause' : 'Play All'}
                </span>
              </button>
              <button
                type="button"
                onClick={handlePause}
                disabled={!isPlaying}
                aria-label="Pause playback"
                className="w-10 h-10 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high inline-flex items-center justify-center disabled:opacity-45 cursor-pointer"
              >
                <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                  pause
                </span>
              </button>
            </div>
          )}

          {/* Right: Master / Monitor Volume */}
          <div className="flex items-center gap-gutter-sm min-w-[200px] justify-end">
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {isAnyRecording ? 'Monitor' : 'Master'}
            </span>
            <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {isAnyRecording ? 'headphones' : 'volume_up'}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={masterVolume}
              onChange={(e) => setMasterVolume(Number(e.target.value))}
              aria-label={isAnyRecording ? 'Monitor volume' : 'Master volume'}
              className="w-28 h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest accent-light-primary cursor-pointer"
            />
          </div>
        </div>

        {/* Mobile Sticky Playback / Recording Toolbar */}
        <div className="md:hidden px-gutter-lg py-gutter-md">
          {isAnyRecording ? (
            <button
              type="button"
              onClick={handleStopRecording}
              className="w-full h-12 rounded-full bg-record-red text-on-record-red flex items-center justify-center gap-gutter-sm shadow-sm"
            >
              <span className="material-symbols-outlined material-symbols-filled text-[22px]">
                stop
              </span>
              <span className="font-body text-label-lg tabular-nums">
                {recordingPhase === 'count-in'
                  ? 'Cancel Count-in'
                  : `Stop Recording (${formatTimecode(recordingElapsedSec)})`}
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={handleReturnToBeginning}
                  aria-label="Return to beginning"
                  className="w-11 h-11 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[20px]">skip_previous</span>
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop playback"
                  className="w-11 h-11 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center"
                >
                  <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                    stop
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={isPlaying ? handlePause : handlePlayAll}
                aria-label={isPlaying ? 'Pause playback' : 'Play All tracks'}
                className="h-12 px-gutter-xl rounded-full bg-light-primary text-light-on-primary inline-flex items-center gap-gutter-xs shadow-sm"
              >
                <span className="material-symbols-outlined material-symbols-filled text-[24px]">
                  {isPlaying ? 'pause' : 'play_arrow'}
                </span>
                <span className="font-body text-label-lg">
                  {isPlaying ? 'Pause' : 'Play All'}
                </span>
              </button>

              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatTimecode(currentTimeSec)} / {formatTimecode(maxTrackDuration)}
              </span>
            </div>
          )}
        </div>
      </footer>

      {/* Add Track Modal */}
      <AddTrackModal
        isOpen={isAddTrackOpen}
        existingTrackCount={project.tracks.length}
        onClose={() => setIsAddTrackOpen(false)}
        onAddTrack={handleAddTrack}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        hasRecordedAudio={project.tracks.some((t) => t.hasAudio)}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        onClose={() => setIsSettingsOpen(false)}
        onUpdateSettings={onUpdateSettings}
        onExportMix={handleExportMix}
        onInstallApp={() => {
          setIsSettingsOpen(false);
          onTriggerInstall();
        }}
      />
    </div>
  );
};
