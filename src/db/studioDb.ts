import { Project, StudioSettings, Track } from '../types/studio';
import {
  createAmazingGraceDemoAudio,
  createOceansDemoAudio,
  createWorshipIntroDemoAudio,
} from '../audio/demoAudio';

const DB_NAME = 'harmony-studio-db';
const DB_VERSION = 1;
const PROJECTS_STORE = 'projects';
const BLOBS_STORE = 'audioBlobs';
const SETTINGS_KEY = 'harmony-studio-settings';
const ACTIVE_PROJECT_KEY = 'harmony-studio-active-project';

interface StoredBlobRecord {
  trackId: string;
  blob: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE, { keyPath: 'trackId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllProjects(): Promise<Project[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readonly');
    const store = tx.objectStore(PROJECTS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as Project[]) || [];
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project: Project): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readwrite');
    const store = tx.objectStore(PROJECTS_STORE);
    store.put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteProjectById(project: Project): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([PROJECTS_STORE, BLOBS_STORE], 'readwrite');
    tx.objectStore(PROJECTS_STORE).delete(project.id);
    const blobStore = tx.objectStore(BLOBS_STORE);
    for (const track of project.tracks) {
      blobStore.delete(track.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveTrackBlob(trackId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOBS_STORE, 'readwrite');
    tx.objectStore(BLOBS_STORE).put({ trackId, blob } satisfies StoredBlobRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getTrackBlob(trackId: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOBS_STORE, 'readonly');
    const req = tx.objectStore(BLOBS_STORE).get(trackId);
    req.onsuccess = () => {
      const record = req.result as StoredBlobRecord | undefined;
      resolve(record?.blob ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteTrackBlob(trackId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOBS_STORE, 'readwrite');
    tx.objectStore(BLOBS_STORE).delete(trackId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createStarterTracks(): Track[] {
  return [
    {
      id: `track-${crypto.randomUUID()}`,
      name: 'SOPRANO',
      colorKey: 'soprano',
      volume: 85,
      muted: false,
      solo: false,
      hasAudio: false,
      duration: 0,
      waveformPeaks: [],
      audioVersion: 1,
    },
    {
      id: `track-${crypto.randomUUID()}`,
      name: 'ALTO',
      colorKey: 'alto',
      volume: 80,
      muted: false,
      solo: false,
      hasAudio: false,
      duration: 0,
      waveformPeaks: [],
      audioVersion: 1,
    },
    {
      id: `track-${crypto.randomUUID()}`,
      name: 'TENOR',
      colorKey: 'tenor',
      volume: 80,
      muted: false,
      solo: false,
      hasAudio: false,
      duration: 0,
      waveformPeaks: [],
      audioVersion: 1,
    },
  ];
}

export async function seedInitialProjectsIfEmpty(): Promise<Project[]> {
  const existing = await getAllProjects();
  if (existing.length > 0) {
    return existing;
  }

  const now = Date.now();
  const amazing = createAmazingGraceDemoAudio();
  const worship = createWorshipIntroDemoAudio();
  const oceans = createOceansDemoAudio();

  const p1Tracks = {
    soprano: 'demo-ag-soprano',
    alto: 'demo-ag-alto',
    tenor: 'demo-ag-tenor',
  };
  const p2Tracks = {
    soprano: 'demo-wi-soprano',
    alto: 'demo-wi-alto',
    tenor: 'demo-wi-tenor',
    bass: 'demo-wi-bass',
  };
  const p3Tracks = {
    lead: 'demo-oc-lead',
    h1: 'demo-oc-h1',
    h2: 'demo-oc-h2',
  };

  await Promise.all([
    saveTrackBlob(p1Tracks.soprano, amazing.soprano.blob),
    saveTrackBlob(p1Tracks.alto, amazing.alto.blob),
    saveTrackBlob(p2Tracks.soprano, worship.soprano.blob),
    saveTrackBlob(p2Tracks.alto, worship.alto.blob),
    saveTrackBlob(p2Tracks.tenor, worship.tenor.blob),
    saveTrackBlob(p2Tracks.bass, worship.bass.blob),
    saveTrackBlob(p3Tracks.lead, oceans.lead.blob),
    saveTrackBlob(p3Tracks.h1, oceans.harmony1.blob),
    saveTrackBlob(p3Tracks.h2, oceans.harmony2.blob),
  ]);

  const seeded: Project[] = [
    {
      id: 'proj-amazing-grace',
      title: 'Amazing Grace (SATB)',
      bpm: 120,
      timeSignature: '4/4',
      metronomeEnabled: true,
      countInBars: 1,
      createdAt: now - 1000 * 60 * 60 * 24,
      updatedAt: now - 1000 * 60 * 15,
      tracks: [
        {
          id: p1Tracks.soprano,
          name: 'SOPRANO',
          colorKey: 'soprano',
          volume: 85,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: amazing.soprano.duration,
          waveformPeaks: amazing.soprano.peaks,
          audioVersion: 1,
        },
        {
          id: p1Tracks.alto,
          name: 'ALTO',
          colorKey: 'alto',
          volume: 78,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: amazing.alto.duration,
          waveformPeaks: amazing.alto.peaks,
          audioVersion: 1,
        },
        {
          id: p1Tracks.tenor,
          name: 'TENOR',
          colorKey: 'tenor',
          volume: 80,
          muted: false,
          solo: false,
          hasAudio: false,
          duration: 0,
          waveformPeaks: [],
          audioVersion: 1,
        },
      ],
    },
    {
      id: 'proj-sunday-worship',
      title: 'Sunday Worship Intro',
      bpm: 76,
      timeSignature: '4/4',
      metronomeEnabled: true,
      countInBars: 1,
      createdAt: now - 1000 * 60 * 60 * 48,
      updatedAt: now - 1000 * 60 * 60 * 24,
      tracks: [
        {
          id: p2Tracks.soprano,
          name: 'SOPRANO',
          colorKey: 'soprano',
          volume: 85,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: worship.soprano.duration,
          waveformPeaks: worship.soprano.peaks,
          audioVersion: 1,
        },
        {
          id: p2Tracks.alto,
          name: 'ALTO',
          colorKey: 'alto',
          volume: 80,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: worship.alto.duration,
          waveformPeaks: worship.alto.peaks,
          audioVersion: 1,
        },
        {
          id: p2Tracks.tenor,
          name: 'TENOR',
          colorKey: 'tenor',
          volume: 80,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: worship.tenor.duration,
          waveformPeaks: worship.tenor.peaks,
          audioVersion: 1,
        },
        {
          id: p2Tracks.bass,
          name: 'BASS',
          colorKey: 'bass',
          volume: 82,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: worship.bass.duration,
          waveformPeaks: worship.bass.peaks,
          audioVersion: 1,
        },
      ],
    },
    {
      id: 'proj-oceans-bridge',
      title: 'Oceans — Choir Bridge',
      bpm: 66,
      timeSignature: '6/8',
      metronomeEnabled: false,
      countInBars: 1,
      createdAt: now - 1000 * 60 * 60 * 96,
      updatedAt: now - 1000 * 60 * 60 * 72,
      tracks: [
        {
          id: p3Tracks.lead,
          name: 'LEAD VOCAL',
          colorKey: 'soprano',
          volume: 90,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: oceans.lead.duration,
          waveformPeaks: oceans.lead.peaks,
          audioVersion: 1,
        },
        {
          id: p3Tracks.h1,
          name: 'HARMONY 1',
          colorKey: 'harmony',
          volume: 76,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: oceans.harmony1.duration,
          waveformPeaks: oceans.harmony1.peaks,
          audioVersion: 1,
        },
        {
          id: p3Tracks.h2,
          name: 'HARMONY 2',
          colorKey: 'tenor',
          volume: 74,
          muted: false,
          solo: false,
          hasAudio: true,
          duration: oceans.harmony2.duration,
          waveformPeaks: oceans.harmony2.peaks,
          audioVersion: 1,
        },
      ],
    },
  ];

  for (const project of seeded) {
    await saveProject(project);
  }
  return seeded;
}

export function loadSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudioSettings>;
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        echoCancellation: parsed.echoCancellation ?? true,
        noiseSuppression: parsed.noiseSuppression ?? true,
        recordingSyncOffsetMs:
          typeof parsed.recordingSyncOffsetMs === 'number' &&
          Number.isFinite(parsed.recordingSyncOffsetMs)
            ? Math.max(-100, Math.min(150, parsed.recordingSyncOffsetMs))
            : 0,
      };
    }
  } catch {
    // ignore storage read errors
  }
  return {
    theme: 'light',
    echoCancellation: true,
    noiseSuppression: true,
    recordingSyncOffsetMs: 0,
  };
}

export function saveSettings(settings: StudioSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage write errors
  }
}

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // ignore
  }
}
