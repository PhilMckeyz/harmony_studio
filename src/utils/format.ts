import { TimeSignature } from '../types/studio';

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Edited just now';
  if (mins === 1) return 'Edited 1 minute ago';
  if (mins < 60) return `Edited ${mins} minutes ago`;
  const hours = Math.floor(mins / 60);
  if (hours === 1) return 'Edited 1 hour ago';
  if (hours < 24) return `Edited ${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Edited yesterday';
  return `Edited ${days} days ago`;
}

export function formatCompactRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

export function getBeatsPerBar(timeSignature: TimeSignature): number {
  switch (timeSignature) {
    case '3/4':
      return 3;
    case '2/4':
      return 2;
    case '6/8':
      return 6;
    case '4/4':
    default:
      return 4;
  }
}

export function getBarDurationSeconds(bpm: number, timeSignature: TimeSignature): number {
  const beats = getBeatsPerBar(timeSignature);
  const safeBpm = Math.max(30, Math.min(240, bpm || 120));
  return (60 / safeBpm) * beats;
}
