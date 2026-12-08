import React, { useState } from 'react';
import { TRACK_COLOR_MAP, Track } from '../types/studio';
import { WaveformDisplay } from './WaveformDisplay';
import { formatTimecode } from '../utils/format';

interface TrackRowProps {
  track: Track;
  isRecordingThisTrack: boolean;
  isAnyTrackRecording: boolean;
  isPlaying: boolean;
  playheadRatio: number; // 0..1 across timeline
  trackDurationRatio: number; // track.duration / timelineDuration
  recordingElapsedSec: number;
  livePeaks: number[];
  micLevel: number;
  otherRecordedTrackNames: string[];
  canDeleteTrack: boolean;
  onStartRecord: (trackId: string) => void;
  onStopRecord: () => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onVolumeChange: (trackId: string, volume: number) => void;
  onClearAudio: (trackId: string) => void;
  onRenameTrack: (trackId: string, newName: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onSeekTimelineRatio: (ratio: number) => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  isRecordingThisTrack,
  isAnyTrackRecording,
  isPlaying,
  playheadRatio,
  trackDurationRatio,
  recordingElapsedSec,
  livePeaks,
  micLevel,
  otherRecordedTrackNames,
  canDeleteTrack,
  onStartRecord,
  onStopRecord,
  onToggleMute,
  onToggleSolo,
  onVolumeChange,
  onClearAudio,
  onRenameTrack,
  onDeleteTrack,
  onSeekTimelineRatio,
}) => {
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(track.name);
  const color = TRACK_COLOR_MAP[track.colorKey];

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== track.name) {
      onRenameTrack(track.id, trimmed);
    } else {
      setDraftName(track.name);
    }
    setIsEditingName(false);
  };

  const renderStatusPill = () => {
    if (isRecordingThisTrack) {
      return (
        <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-record-red text-on-record-red font-body text-label-sm tabular-nums whitespace-nowrap shrink-0">
          REC · {formatTimecode(recordingElapsedSec)}
        </span>
      );
    }
    if (isAnyTrackRecording && track.hasAudio && !track.muted) {
      return (
        <span className={`px-gutter-sm py-0.5 rounded-full ${color.badgeTextClass} font-body text-label-sm whitespace-nowrap shrink-0`}>
          Playing
        </span>
      );
    }
    if (track.hasAudio) {
      return (
        <span className={`px-gutter-sm py-0.5 rounded-full ${color.badgeTextClass} font-body text-label-sm whitespace-nowrap shrink-0`}>
          Recorded
        </span>
      );
    }
    return (
      <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-body text-label-sm whitespace-nowrap shrink-0">
        Ready
      </span>
    );
  };

  const promptMessage =
    otherRecordedTrackNames.length > 0
      ? `Press the red Record button to sing ${track.name} while listening to ${otherRecordedTrackNames.join(' & ')}`
      : `Press the red Record button to start recording ${track.name}`;

  const mobilePromptMessage =
    otherRecordedTrackNames.length > 0
      ? `Tap Record to sing ${track.name}`
      : `Tap Record to record ${track.name}`;

  const trackProgressWithinSelf =
    trackDurationRatio > 0 ? Math.min(1, playheadRatio / trackDurationRatio) : playheadRatio;

  // On mobile during active recording, non-recording tracks collapse into compact status cards matching Recording_State__Mobile_.html
  if (isAnyTrackRecording && !isRecordingThisTrack) {
    return (
      <>
        {/* Desktop full row during other track recording */}
        <div className="hidden md:grid grid-cols-[296px_1fr] border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="p-gutter-lg border-r border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className={`w-3 h-3 rounded-full ${color.dotClass} shrink-0`} />
                <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                  {track.name}
                </span>
              </div>
              {renderStatusPill()}
            </div>
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <button
                  type="button"
                  disabled
                  aria-label={`Record ${track.name}`}
                  className="w-9 h-9 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center justify-center opacity-60 cursor-not-allowed"
                >
                  <span className="material-symbols-outlined material-symbols-filled text-[16px]">
                    fiber_manual_record
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleMute(track.id)}
                  aria-label={`Mute ${track.name}`}
                  aria-pressed={track.muted}
                  className={`w-8 h-8 rounded border font-body text-label-lg transition-colors duration-state-change ${
                    track.muted
                      ? 'border-warning bg-warning-container text-warning'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSolo(track.id)}
                  aria-label={`Solo ${track.name}`}
                  aria-pressed={track.solo}
                  className={`w-8 h-8 rounded border font-body text-label-lg transition-colors duration-state-change ${
                    track.solo
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                  }`}
                >
                  S
                </button>
              </div>
              <div className="flex items-center gap-gutter-xs flex-1 max-w-[110px]">
                <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  volume_up
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={track.volume}
                  onChange={(e) => onVolumeChange(track.id, Number(e.target.value))}
                  aria-label={`${track.name} volume`}
                  className={`w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest ${color.accentClass} cursor-pointer`}
                />
              </div>
            </div>
          </div>

          <div className="relative p-gutter-md flex items-center bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-record-red/70 z-10 pointer-events-none"
              style={{ left: `${Math.min(98, Math.max(2, playheadRatio * 100))}%` }}
            />
            {track.hasAudio ? (
              <div style={{ width: `${Math.max(15, Math.min(100, trackDurationRatio * 100))}%` }}>
                <WaveformDisplay
                  peaks={track.waveformPeaks}
                  colorKey={track.colorKey}
                  progressRatio={trackProgressWithinSelf}
                  ariaLabel={`${track.name} vocal waveform`}
                />
              </div>
            ) : (
              <div className="w-full h-20 rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low/50 px-gutter-lg flex items-center justify-center gap-gutter-sm opacity-60">
                <span className={`material-symbols-outlined text-[18px] ${color.textClass}`}>mic</span>
                <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Ready for recording
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Mobile compact backing track card during recording */}
        <article className="md:hidden rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-gutter-md flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className={`w-3 h-3 rounded-full ${color.dotClass} shrink-0`} />
            <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
              {track.name}
            </span>
          </div>
          {renderStatusPill()}
        </article>
      </>
    );
  }

  return (
    <>
      {/* Desktop Track Row */}
      <div
        className={`hidden md:grid grid-cols-[296px_1fr] border-b transition-colors duration-state-change ${
          isRecordingThisTrack
            ? 'bg-record-red-container/25 dark:bg-record-red/10 border-record-red/30'
            : 'border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low/40 dark:hover:bg-dark-surface-container-low/40'
        }`}
      >
        {/* Left Track Controls */}
        <div
          className={`p-gutter-lg border-r flex flex-col gap-gutter-md ${
            isRecordingThisTrack
              ? 'border-record-red/30'
              : 'border-light-outline-variant dark:border-dark-outline-variant'
          }`}
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
              <span className={`w-3 h-3 rounded-full ${color.dotClass} shrink-0`} />
              {isEditingName ? (
                <input
                  type="text"
                  value={draftName}
                  autoFocus
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') {
                      setDraftName(track.name);
                      setIsEditingName(false);
                    }
                  }}
                  aria-label="Track name"
                  className="w-full rounded border border-light-primary bg-light-surface-container-lowest dark:bg-dark-surface-container px-gutter-xs py-0.5 font-body text-title-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!isAnyTrackRecording) {
                      setDraftName(track.name);
                      setIsEditingName(true);
                    }
                  }}
                  title="Click to rename track"
                  className="flex items-center gap-1 min-w-0 text-left group cursor-pointer"
                >
                  <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    {track.name}
                  </span>
                  {!isAnyTrackRecording && (
                    <span className="material-symbols-outlined text-[14px] text-light-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity">
                      edit
                    </span>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-gutter-xs shrink-0">
              {renderStatusPill()}
              {!isRecordingThisTrack && track.hasAudio && (
                <button
                  type="button"
                  onClick={() => onClearAudio(track.id)}
                  title="Clear recording"
                  aria-label={`Clear ${track.name} recording`}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-error transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">delete_outline</span>
                </button>
              )}
              {!isRecordingThisTrack && !track.hasAudio && canDeleteTrack && (
                <button
                  type="button"
                  onClick={() => onDeleteTrack(track.id)}
                  title="Remove track"
                  aria-label={`Delete ${track.name} track`}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-error transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              {isRecordingThisTrack ? (
                <button
                  type="button"
                  onClick={onStopRecord}
                  aria-label={`Stop recording ${track.name}`}
                  className="w-9 h-9 rounded-full bg-record-red text-on-record-red inline-flex items-center justify-center ring-4 ring-record-red-container dark:ring-record-red/30 cursor-pointer"
                >
                  <span className="material-symbols-outlined material-symbols-filled text-[16px]">
                    stop
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartRecord(track.id)}
                  disabled={isPlaying}
                  title={isPlaying ? 'Stop playback before recording' : `Record ${track.name}`}
                  aria-label={`Record ${track.name}`}
                  className="w-9 h-9 rounded-full bg-record-red text-on-record-red inline-flex items-center justify-center hover:opacity-90 disabled:opacity-45 cursor-pointer"
                >
                  <span className="material-symbols-outlined material-symbols-filled text-[16px]">
                    fiber_manual_record
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={isRecordingThisTrack}
                onClick={() => onToggleMute(track.id)}
                aria-label={`Mute ${track.name}`}
                aria-pressed={track.muted}
                className={`w-8 h-8 rounded border font-body text-label-lg transition-colors duration-state-change cursor-pointer disabled:opacity-50 ${
                  track.muted
                    ? 'border-warning bg-warning-container text-warning'
                    : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                }`}
              >
                M
              </button>
              <button
                type="button"
                disabled={isRecordingThisTrack}
                onClick={() => onToggleSolo(track.id)}
                aria-label={`Solo ${track.name}`}
                aria-pressed={track.solo}
                className={`w-8 h-8 rounded border font-body text-label-lg transition-colors duration-state-change cursor-pointer disabled:opacity-50 ${
                  track.solo
                    ? 'border-light-primary bg-light-primary text-light-on-primary'
                    : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                }`}
              >
                S
              </button>
            </div>

            {isRecordingThisTrack ? (
              <div className="flex items-center gap-gutter-xs flex-1 max-w-[110px]">
                <span className="material-symbols-outlined text-[16px] text-record-red">mic</span>
                <div className="w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                  <div
                    className="h-full bg-record-red rounded-full transition-[width] duration-75"
                    style={{ width: `${Math.max(8, Math.round(micLevel * 100))}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-gutter-xs flex-1 max-w-[110px]">
                <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {track.muted || track.volume === 0 ? 'volume_off' : 'volume_up'}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={track.volume}
                  onChange={(e) => onVolumeChange(track.id, Number(e.target.value))}
                  aria-label={`${track.name} volume`}
                  className={`w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest ${color.accentClass} cursor-pointer`}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Waveform Lane */}
        <div
          className={`relative p-gutter-md flex items-center ${
            isRecordingThisTrack
              ? 'bg-record-red-container/15 dark:bg-record-red/5'
              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest'
          }`}
        >
          {!isRecordingThisTrack && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-light-primary/60 dark:bg-dark-primary/60 z-10 pointer-events-none"
              style={{ left: `${Math.min(99, Math.max(0, playheadRatio * 100))}%` }}
            />
          )}

          {isRecordingThisTrack ? (
            <WaveformDisplay
              peaks={livePeaks}
              colorKey={track.colorKey}
              progressRatio={0}
              isRecordingLive
              liveRecordingRatio={Math.max(0.08, playheadRatio)}
              ariaLabel={`Live ${track.name} recording waveform`}
            />
          ) : track.hasAudio ? (
            <div
              className="w-full"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) {
                  const r = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  onSeekTimelineRatio(r);
                }
              }}
            >
              <div style={{ width: `${Math.max(15, Math.min(100, trackDurationRatio * 100))}%` }}>
                <WaveformDisplay
                  peaks={track.waveformPeaks}
                  colorKey={track.colorKey}
                  progressRatio={trackProgressWithinSelf}
                  ariaLabel={`${track.name} vocal waveform`}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => !isPlaying && onStartRecord(track.id)}
              disabled={isPlaying}
              className="w-full h-20 rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low/50 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low px-gutter-lg flex items-center justify-center gap-gutter-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <span className={`material-symbols-outlined text-[18px] ${color.textClass}`}>mic</span>
              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {promptMessage}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Track Card */}
      <article
        className={`md:hidden rounded-md p-gutter-md flex flex-col gap-gutter-md ${
          isRecordingThisTrack
            ? 'border-2 border-record-red bg-record-red-container/20 dark:bg-record-red/10'
            : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest'
        }`}
      >
        <div className="flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className={`w-3 h-3 rounded-full ${color.dotClass} shrink-0`} />
            {isEditingName ? (
              <input
                type="text"
                value={draftName}
                autoFocus
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setDraftName(track.name);
                    setIsEditingName(false);
                  }
                }}
                aria-label="Track name"
                className="w-32 rounded border border-light-primary bg-light-surface-container-lowest dark:bg-dark-surface-container px-gutter-xs py-0.5 font-body text-title-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!isRecordingThisTrack) {
                    setDraftName(track.name);
                    setIsEditingName(true);
                  }
                }}
                className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate text-left"
              >
                {track.name}
              </button>
            )}
            {renderStatusPill()}
          </div>

          {!isRecordingThisTrack && track.hasAudio && (
            <button
              type="button"
              onClick={() => onClearAudio(track.id)}
              aria-label={`Clear ${track.name} recording`}
              className="w-10 h-10 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error"
            >
              <span className="material-symbols-outlined text-[18px]">delete_outline</span>
            </button>
          )}
          {!isRecordingThisTrack && !track.hasAudio && canDeleteTrack && (
            <button
              type="button"
              onClick={() => onDeleteTrack(track.id)}
              aria-label={`Delete ${track.name} track`}
              className="w-10 h-10 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>

        {/* Mobile Waveform / Live Recording / Ready State */}
        {isRecordingThisTrack ? (
          <>
            <WaveformDisplay
              peaks={livePeaks}
              colorKey={track.colorKey}
              progressRatio={0}
              isRecordingLive
              liveRecordingRatio={Math.max(0.08, playheadRatio)}
              compactMobile
              ariaLabel={`Live ${track.name} recording waveform`}
            />
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs flex-1">
                <span className="material-symbols-outlined text-[18px] text-record-red">mic</span>
                <div className="w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                  <div
                    className="h-full bg-record-red rounded-full transition-[width] duration-75"
                    style={{ width: `${Math.max(10, Math.round(micLevel * 100))}%` }}
                  />
                </div>
              </div>
              <span className="font-body text-body-sm text-light-on-error-container dark:text-dark-error">
                Input active
              </span>
            </div>
          </>
        ) : track.hasAudio ? (
          <div className={`w-full overflow-x-auto rounded ${color.containerClass} border ${color.borderClass}`}>
            <div className="w-[560px] h-16 px-gutter-sm flex items-center relative">
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-light-primary dark:bg-dark-primary z-10 pointer-events-none"
                style={{ left: `${Math.min(98, Math.max(0, playheadRatio * 100))}%` }}
              />
              <div
                className="w-full"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width > 0) {
                    onSeekTimelineRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
                  }
                }}
              >
                <div style={{ width: `${Math.max(20, Math.min(100, trackDurationRatio * 100))}%` }}>
                  <WaveformDisplay
                    peaks={track.waveformPeaks}
                    colorKey={track.colorKey}
                    progressRatio={trackProgressWithinSelf}
                    compactMobile
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => !isPlaying && onStartRecord(track.id)}
            disabled={isPlaying}
            className="w-full h-16 rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low/50 px-gutter-md flex items-center justify-center gap-gutter-xs"
          >
            <span className={`material-symbols-outlined text-[18px] ${color.textClass}`}>mic</span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {mobilePromptMessage}
            </span>
          </button>
        )}

        {/* Mobile Large Touch Controls */}
        {!isRecordingThisTrack && (
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => onStartRecord(track.id)}
                disabled={isPlaying}
                aria-label={`Record ${track.name}`}
                className="w-11 h-11 rounded-full bg-record-red text-on-record-red inline-flex items-center justify-center disabled:opacity-45"
              >
                <span className="material-symbols-outlined material-symbols-filled text-[18px]">
                  fiber_manual_record
                </span>
              </button>
              <button
                type="button"
                onClick={() => onToggleMute(track.id)}
                aria-label={`Mute ${track.name}`}
                aria-pressed={track.muted}
                className={`w-11 h-11 rounded border font-body text-label-lg transition-colors ${
                  track.muted
                    ? 'border-warning bg-warning-container text-warning'
                    : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                M
              </button>
              <button
                type="button"
                onClick={() => onToggleSolo(track.id)}
                aria-label={`Solo ${track.name}`}
                aria-pressed={track.solo}
                className={`w-11 h-11 rounded border font-body text-label-lg transition-colors ${
                  track.solo
                    ? 'border-light-primary bg-light-primary text-light-on-primary'
                    : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                S
              </button>
            </div>
            <div className="flex items-center gap-gutter-xs flex-1 max-w-[125px]">
              <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {track.muted || track.volume === 0 ? 'volume_off' : 'volume_up'}
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={track.volume}
                onChange={(e) => onVolumeChange(track.id, Number(e.target.value))}
                aria-label={`${track.name} volume`}
                className={`w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest ${color.accentClass}`}
              />
            </div>
          </div>
        )}
      </article>
    </>
  );
};
