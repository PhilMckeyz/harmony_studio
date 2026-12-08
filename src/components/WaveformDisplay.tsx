import React, { useRef } from 'react';
import { TRACK_COLOR_MAP, TrackColorKey } from '../types/studio';

interface WaveformDisplayProps {
  peaks: number[];
  colorKey: TrackColorKey;
  progressRatio: number; // 0 to 1
  isRecordingLive?: boolean;
  liveRecordingRatio?: number;
  onSeekRatio?: (ratio: number) => void;
  ariaLabel?: string;
  compactMobile?: boolean;
}

export const WaveformDisplay: React.FC<WaveformDisplayProps> = ({
  peaks,
  colorKey,
  progressRatio,
  isRecordingLive = false,
  liveRecordingRatio = 0,
  onSeekRatio,
  ariaLabel = 'Audio waveform',
  compactMobile = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const style = TRACK_COLOR_MAP[colorKey];

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeekRatio || isRecordingLive || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekRatio(ratio);
  };

  if (isRecordingLive) {
    const safePeaks = peaks.length > 0 ? peaks : [0.15, 0.25, 0.2];
    const barCount = Math.max(1, safePeaks.length);
    const widthPerBar = 8;
    const svgWidth = Math.max(240, barCount * widthPerBar);
    const clampedRatio = Math.max(0.06, Math.min(0.95, liveRecordingRatio));

    return (
      <div
        className={`w-full ${compactMobile ? 'h-24' : 'h-20'} rounded border border-record-red/40 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest px-gutter-md flex items-center relative overflow-hidden`}
      >
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-record-red z-10 pointer-events-none"
          style={{ left: `${clampedRatio * 100}%` }}
        />
        <div
          className="h-14 flex items-center shrink-0 overflow-hidden"
          style={{ width: `${clampedRatio * 100}%` }}
        >
          <svg
            viewBox={`0 0 ${svgWidth} 64`}
            className="w-full h-14 text-record-red"
            preserveAspectRatio="none"
            aria-label={ariaLabel}
          >
            <g fill="currentColor" opacity="0.9">
              {safePeaks.map((p, idx) => {
                const h = Math.max(6, Math.round(p * 54));
                const y = Math.round((64 - h) / 2);
                return <rect key={idx} x={idx * widthPerBar + 2} y={y} width="4" height={h} rx="2" />;
              })}
            </g>
          </svg>
        </div>
        {!compactMobile && (
          <div className="flex-1 h-full flex items-center pl-gutter-md overflow-hidden">
            <span className="font-body text-body-sm text-record-red truncate">
              Recording live audio...
            </span>
          </div>
        )}
      </div>
    );
  }

  const displayPeaks = peaks.length > 0 ? peaks : Array.from({ length: 64 }, () => 0.2);
  const svgWidth = displayPeaks.length * 8;

  return (
    <div
      ref={containerRef}
      onClick={handleClick}
      role={onSeekRatio ? 'slider' : undefined}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progressRatio * 100)}
      tabIndex={onSeekRatio ? 0 : undefined}
      onKeyDown={(e) => {
        if (!onSeekRatio) return;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onSeekRatio(Math.min(1, progressRatio + 0.05));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onSeekRatio(Math.max(0, progressRatio - 0.05));
        }
      }}
      className={`w-full ${compactMobile ? 'h-16' : 'h-20'} rounded ${style.containerClass} border ${style.borderClass} px-gutter-md flex items-center overflow-hidden relative ${onSeekRatio ? 'cursor-pointer' : ''}`}
    >
      <svg
        viewBox={`0 0 ${svgWidth} 64`}
        className={`w-full ${compactMobile ? 'h-12' : 'h-14'} ${style.textClass}`}
        preserveAspectRatio="none"
      >
        <g fill="currentColor" opacity="0.85">
          {displayPeaks.map((p, idx) => {
            const h = Math.max(6, Math.round(p * 54));
            const y = Math.round((64 - h) / 2);
            const barRatio = idx / displayPeaks.length;
            const isPlayed = barRatio <= progressRatio && progressRatio > 0;
            return (
              <rect
                key={idx}
                x={idx * 8 + 2}
                y={y}
                width="4"
                height={h}
                rx="2"
                opacity={isPlayed ? 1 : 0.72}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
};
