import { useEffect, useState } from 'react';
import { Project, StudioSettings } from './types/studio';
import {
  createStarterTracks,
  deleteProjectById,
  getActiveProjectId,
  loadSettings,
  saveProject,
  saveSettings,
  seedInitialProjectsIfEmpty,
  setActiveProjectId,
} from './db/studioDb';
import { StudioView } from './components/StudioView';
import { ProjectLibraryView } from './components/ProjectLibraryView';
import { InstallGuideModal } from './components/InstallGuideModal';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';

type AppRoute = 'studio' | 'library';

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<AppRoute>('studio');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [settings, setSettings] = useState<StudioSettings>(() => loadSettings());
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Load projects from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const list = await seedInitialProjectsIfEmpty();
        if (!mounted) return;
        setProjects(list);

        const storedActive = getActiveProjectId();
        const found = list.find((p) => p.id === storedActive) ?? list[0] ?? null;
        if (found) {
          setActiveId(found.id);
          setActiveProjectId(found.id);
        } else {
          setView('library');
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleUpdateSettings = (next: StudioSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleUpdateProject = async (updated: Project) => {
    setProjects((prev) =>
      prev
        .map((p) => (p.id === updated.id ? updated : p))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    );
    setIsSaving(true);
    try {
      await saveProject(updated);
    } finally {
      window.setTimeout(() => setIsSaving(false), 250);
    }
  };

  const handleOpenProject = (projectId: string) => {
    setActiveId(projectId);
    setActiveProjectId(projectId);
    setView('studio');
  };

  const handleCreateProject = async () => {
    const now = Date.now();
    const count = projects.length + 1;
    const newProject: Project = {
      id: `proj-${crypto.randomUUID()}`,
      title: `Untitled Song ${count}`,
      bpm: 100,
      timeSignature: '4/4',
      metronomeEnabled: true,
      countInBars: 1,
      tracks: createStarterTracks(),
      createdAt: now,
      updatedAt: now,
    };
    await saveProject(newProject);
    setProjects((prev) => [newProject, ...prev]);
    setActiveId(newProject.id);
    setActiveProjectId(newProject.id);
    setView('studio');
  };

  const handleRenameProject = async (projectId: string, newTitle: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const updated: Project = { ...target, title: newTitle, updatedAt: Date.now() };
    await handleUpdateProject(updated);
  };

  const handleDeleteProject = async (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    await deleteProjectById(target);
    const remaining = projects.filter((p) => p.id !== projectId);
    setProjects(remaining);
    if (activeProjectId === projectId) {
      const next = remaining[0]?.id ?? null;
      setActiveId(next);
      if (next) setActiveProjectId(next);
    }
  };

  const handleTriggerInstall = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome !== 'unavailable') return;
    }
    setIsInstallGuideOpen(true);
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex items-center justify-center p-gutter-xl">
        <div className="flex items-center gap-gutter-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary">
            <span className="material-symbols-outlined text-[20px]">graphic_eq</span>
          </span>
          <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Loading Harmony Studio...
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      {view === 'studio' && activeProject ? (
        <StudioView
          project={activeProject}
          isSaving={isSaving}
          settings={settings}
          isInstallable={isInstallable}
          isInstalled={isInstalled}
          isIOS={isIOS}
          onUpdateProject={handleUpdateProject}
          onUpdateSettings={handleUpdateSettings}
          onOpenLibrary={() => setView('library')}
          onTriggerInstall={handleTriggerInstall}
        />
      ) : (
        <ProjectLibraryView
          projects={projects}
          activeProjectId={activeProjectId}
          isInstalled={isInstalled}
          onOpenProject={handleOpenProject}
          onCreateProject={handleCreateProject}
          onRenameProject={handleRenameProject}
          onDeleteProject={handleDeleteProject}
          onTriggerInstall={handleTriggerInstall}
        />
      )}

      <InstallGuideModal
        isOpen={isInstallGuideOpen}
        isIOS={isIOS}
        onClose={() => setIsInstallGuideOpen(false)}
      />

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-md bg-warning px-3 py-1.5 font-body text-body-sm text-white shadow-md"
        >
          <span className="material-symbols-outlined text-[16px]">cloud_off</span>
          <span>Offline Mode — Local recordings active</span>
        </div>
      )}
    </>
  );
}
