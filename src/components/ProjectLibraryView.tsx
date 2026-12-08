import React, { useState } from 'react';
import { Project, TRACK_COLOR_MAP } from '../types/studio';
import {
  formatCompactRelativeTime,
  formatRelativeTime,
  formatTimecode,
} from '../utils/format';

interface ProjectLibraryViewProps {
  projects: Project[];
  activeProjectId: string | null;
  isInstalled: boolean;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onRenameProject: (projectId: string, newTitle: string) => void;
  onDeleteProject: (projectId: string) => void;
  onTriggerInstall: () => void;
}

export const ProjectLibraryView: React.FC<ProjectLibraryViewProps> = ({
  projects,
  activeProjectId,
  isInstalled,
  onOpenProject,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onTriggerInstall,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = projects.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      p.tracks.some((t) => t.name.toLowerCase().includes(q))
    );
  });

  const getProjectDuration = (project: Project): number => {
    return project.tracks.reduce((max, t) => Math.max(max, t.duration || 0), 0);
  };

  const startRename = (project: Project) => {
    setConfirmDeleteId(null);
    setRenamingId(project.id);
    setRenameDraft(project.title);
  };

  const commitRename = (projectId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameProject(projectId, trimmed);
    }
    setRenamingId(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="max-w-[1360px] mx-auto px-gutter-lg sm:px-page-margin h-14 sm:h-16 flex items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary">
              <span className="material-symbols-outlined text-[20px]">graphic_eq</span>
            </span>
            <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Harmony Studio
            </span>
          </div>

          <div className="flex items-center gap-gutter-sm">
            {!isInstalled && (
              <button
                type="button"
                onClick={onTriggerInstall}
                className="hidden sm:inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary">
                  install_desktop
                </span>
                <span className="font-body text-label-lg">Install App</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCreateProject}
              className="shrink-0 inline-flex items-center gap-gutter-xs sm:gap-gutter-sm px-gutter-md sm:px-gutter-lg py-gutter-xs sm:py-gutter-sm rounded-full sm:rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span className="font-body text-label-lg sm:hidden">New</span>
              <span className="hidden sm:inline font-body text-label-lg">New Project</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Library Content */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-gutter-lg sm:px-page-margin py-gutter-lg sm:py-section flex flex-col gap-gutter-lg sm:gap-gutter-xl">
        <div className="flex flex-wrap items-end justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface">
              <span className="sm:hidden">Your Projects</span>
              <span className="hidden sm:inline">Your Harmony Projects</span>
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span className="sm:hidden">Record your part. Build the harmony.</span>
              <span className="hidden sm:inline">
                Record your part. Build the harmony. Open a song below or start a fresh multitrack session.
              </span>
            </p>
          </div>

          <div className="w-full sm:w-auto flex items-center gap-gutter-sm">
            <div className="relative w-full sm:w-64">
              <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-2.5">
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search songs..."
                aria-label="Search songs"
                className="pl-9 pr-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-body-md text-light-on-surface dark:text-dark-on-surface w-full focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Mobile PWA Install Banner */}
        {!isInstalled && (
          <div className="sm:hidden rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-md flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <span className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary shrink-0">
                add_to_home_screen
              </span>
              <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                Add to Home Screen for offline rehearsal
              </span>
            </div>
            <button
              type="button"
              onClick={onTriggerInstall}
              className="shrink-0 px-gutter-sm py-gutter-xs rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-body text-label-sm text-light-primary dark:text-dark-primary"
            >
              Install
            </button>
          </div>
        )}

        {/* Saved Song Projects Grid */}
        {filteredProjects.length === 0 ? (
          <div className="rounded-md border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-gutter-xl flex flex-col items-center justify-center text-center gap-gutter-md py-16">
            <span className="material-symbols-outlined text-[40px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              library_music
            </span>
            <div className="flex flex-col gap-gutter-xs max-w-sm">
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                {searchQuery ? 'No matching songs' : 'No saved projects yet'}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {searchQuery
                  ? 'Try a different song title or vocal part name.'
                  : 'Create your first multitrack vocal project to start recording Soprano, Alto, Tenor, and Bass parts.'}
              </p>
            </div>
            {!searchQuery && (
              <button
                type="button"
                onClick={onCreateProject}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container inline-flex items-center gap-gutter-xs font-body text-label-lg cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                <span>Create New Project</span>
              </button>
            )}
          </div>
        ) : (
          <section
            aria-label="Saved song projects"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md sm:gap-gutter-lg items-stretch"
          >
            {filteredProjects.map((project) => {
              const duration = getProjectDuration(project);
              const isActive = project.id === activeProjectId;
              const isRenaming = renamingId === project.id;
              const isConfirmingDelete = confirmDeleteId === project.id;

              return (
                <article
                  key={project.id}
                  className={`h-full rounded-md border bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-gutter-lg sm:p-gutter-xl flex flex-col justify-between gap-gutter-md sm:gap-gutter-lg ${
                    isActive
                      ? 'border-light-primary/50 dark:border-dark-primary/50'
                      : 'border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                >
                  <div className="flex flex-col gap-gutter-md">
                    <header className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs min-w-0 flex-1">
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(project.id);
                            }}
                            className="flex items-center gap-gutter-xs"
                          >
                            <input
                              type="text"
                              value={renameDraft}
                              autoFocus
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => commitRename(project.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setRenamingId(null);
                              }}
                              aria-label="Song title"
                              className="w-full rounded border border-light-primary bg-light-surface-container-lowest dark:bg-dark-surface-container px-gutter-sm py-0.5 font-body text-title-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
                            />
                          </form>
                        ) : (
                          <h2 className="font-body text-title-md sm:text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {project.title}
                          </h2>
                        )}

                        <p className="sm:hidden font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {formatCompactRelativeTime(project.updatedAt)} · {project.timeSignature} ·{' '}
                          {project.bpm} BPM · {formatTimecode(duration)}
                        </p>
                        <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {formatRelativeTime(project.updatedAt)} · {formatTimecode(duration)}
                        </p>
                      </div>

                      <span className="hidden sm:inline-block px-gutter-sm py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                        {project.timeSignature} · {project.bpm}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(isConfirmingDelete ? null : project.id)
                        }
                        aria-label={`Delete ${project.title}`}
                        className="sm:hidden w-9 h-9 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error shrink-0"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete_outline</span>
                      </button>
                    </header>

                    <div className="flex flex-wrap items-center gap-gutter-xs">
                      {project.tracks.map((track) => {
                        const style = TRACK_COLOR_MAP[track.colorKey];
                        const displayLabel =
                          track.name.charAt(0).toUpperCase() + track.name.slice(1).toLowerCase();
                        return (
                          <span
                            key={track.id}
                            className={`px-gutter-sm py-0.5 rounded-full ${style.badgeTextClass} font-body text-label-sm`}
                          >
                            {displayLabel}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {isConfirmingDelete ? (
                    <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm sm:pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <span className="font-body text-body-sm text-light-error dark:text-dark-error">
                        Delete song?
                      </span>
                      <div className="flex items-center gap-gutter-xs">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant font-body text-label-sm cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteProject(project.id);
                          }}
                          className="px-gutter-md py-gutter-xs rounded bg-record-red text-on-record-red font-body text-label-sm cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </footer>
                  ) : (
                    <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm sm:pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <div className="flex items-center gap-gutter-xs">
                        <button
                          type="button"
                          onClick={() => startRename(project)}
                          className="px-gutter-sm py-gutter-xs rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container font-body text-label-lg cursor-pointer"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          aria-label={`Delete ${project.title}`}
                          className="hidden sm:inline-flex w-8 h-8 rounded items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-error-container hover:text-light-error transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            delete_outline
                          </span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="px-gutter-lg py-gutter-xs rounded-full sm:rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg transition-colors cursor-pointer"
                      >
                        Open Studio
                      </button>
                    </footer>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
};
