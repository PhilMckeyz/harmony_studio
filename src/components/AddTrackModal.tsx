import React, { useState } from 'react';
import { TRACK_COLOR_MAP, TRACK_PRESETS, TrackColorKey, TrackPreset } from '../types/studio';

interface AddTrackModalProps {
  isOpen: boolean;
  existingTrackCount: number;
  onClose: () => void;
  onAddTrack: (name: string, colorKey: TrackColorKey) => void;
}

export const AddTrackModal: React.FC<AddTrackModalProps> = ({
  isOpen,
  existingTrackCount,
  onClose,
  onAddTrack,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<TrackPreset>(TRACK_PRESETS[0]);
  const [trackName, setTrackName] = useState<string>(TRACK_PRESETS[0].defaultName);

  if (!isOpen) return null;

  const handleSelectPreset = (preset: TrackPreset) => {
    setSelectedPreset(preset);
    if (preset.isCustom) {
      setTrackName(`PART ${existingTrackCount + 1}`);
    } else {
      setTrackName(preset.defaultName);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = trackName.trim() || selectedPreset.defaultName;
    onAddTrack(finalName.toUpperCase(), selectedPreset.colorKey);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-light-on-surface/35 dark:bg-black/60 flex items-end sm:items-center justify-center sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-track-title"
        className="w-full sm:max-w-lg rounded-t-xl sm:rounded-lg border-t sm:border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface shadow-lg overflow-hidden"
      >
        {/* Mobile drag handle */}
        <div className="flex sm:hidden justify-center pt-gutter-sm">
          <span className="w-10 h-1 rounded-full bg-light-outline-variant dark:bg-dark-outline-variant" />
        </div>

        <header className="flex items-start justify-between gap-gutter-md px-gutter-lg sm:px-gutter-xl py-gutter-md sm:py-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex flex-col gap-gutter-xs">
            <h2 id="add-track-title" className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Add Vocal Track
            </h2>
            <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Select a harmony part or create a custom track (up to 8+ tracks).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex items-center justify-center w-10 h-10 sm:w-8 sm:h-8 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg">
            {/* Vocal Part Presets */}
            <div className="flex flex-col gap-gutter-sm">
              <span className="hidden sm:block font-body text-label-lg text-light-on-surface dark:text-dark-on-surface">
                Choose a harmony part
              </span>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {TRACK_PRESETS.map((preset) => {
                  const isSelected = selectedPreset.id === preset.id;
                  const style = TRACK_COLOR_MAP[preset.colorKey];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex items-center justify-between p-gutter-md min-h-[48px] rounded-md text-left transition-colors cursor-pointer ${
                        isSelected
                          ? `border-2 ${style.borderClass.replace('/25', '').replace('/40', '')} ${style.containerClass}`
                          : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
                      }`}
                      style={isSelected ? { borderColor: style.hex } : undefined}
                    >
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        {preset.isCustom ? (
                          <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                            tune
                          </span>
                        ) : (
                          <span className={`w-3 h-3 rounded-full ${style.dotClass} shrink-0`} />
                        )}
                        <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {preset.label}
                        </span>
                      </div>
                      {isSelected && (
                        <span className={`material-symbols-outlined text-[18px] ${style.textClass} shrink-0`}>
                          check_circle
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track Name Input */}
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="track-name-input"
                className="font-body text-label-lg text-light-on-surface dark:text-dark-on-surface"
              >
                Track name
              </label>
              <input
                id="track-name-input"
                type="text"
                value={trackName}
                onChange={(e) => setTrackName(e.target.value)}
                placeholder="e.g. BASS, DESCANT, SOLO"
                className="w-full min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
              />
              <span className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                You can rename any track later from the studio workspace.
              </span>
            </div>
          </div>

          <footer className="p-gutter-lg sm:px-gutter-xl sm:py-gutter-lg pt-gutter-sm flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-gutter-sm bg-light-surface-container-low dark:bg-dark-surface-container border-t border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-gutter-lg py-gutter-sm rounded-full sm:rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container font-body text-label-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 px-gutter-lg py-gutter-sm rounded-full sm:rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container inline-flex items-center justify-center gap-gutter-xs font-body text-label-lg cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>Add Track to Studio</span>
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
};
