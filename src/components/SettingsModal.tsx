import React, { useState } from 'react';
import { StudioSettings } from '../types/studio';
import { audioEngine } from '../audio/audioEngine';

interface SettingsModalProps {
  isOpen: boolean;
  settings: StudioSettings;
  hasRecordedAudio: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onClose: () => void;
  onUpdateSettings: (next: StudioSettings) => void;
  onExportMix: () => Promise<void>;
  onInstallApp: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  hasRecordedAudio,
  isInstallable,
  isInstalled,
  isIOS,
  onClose,
  onUpdateSettings,
  onExportMix,
  onInstallApp,
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExport = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      await onExportMix();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to export mix.');
    } finally {
      setIsExporting(false);
    }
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
        aria-labelledby="studio-settings-title"
        className="w-full sm:max-w-md rounded-t-xl sm:rounded-lg border-t sm:border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface shadow-lg overflow-hidden"
      >
        <header className="flex items-center justify-between px-gutter-xl py-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant">
          <h2 id="studio-settings-title" className="font-headline text-headline-md">
            Studio Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        <div className="p-gutter-xl flex flex-col gap-gutter-lg">
          {/* Theme */}
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="flex flex-col">
              <span className="font-body text-title-md">Appearance</span>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Switch between light rehearsal sheet and dark studio
              </span>
            </div>
            <div className="inline-flex rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
                className={`px-gutter-sm py-gutter-xs rounded-sm font-body text-body-sm cursor-pointer ${
                  settings.theme === 'light'
                    ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Light
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
                className={`px-gutter-sm py-gutter-xs rounded-sm font-body text-body-sm cursor-pointer ${
                  settings.theme === 'dark'
                    ? 'bg-dark-surface-container-high text-dark-on-surface shadow-sm'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Dark
              </button>
            </div>
          </div>

          {/* Microphone Echo Cancellation */}
          <label className="flex items-center justify-between gap-gutter-md cursor-pointer">
            <div className="flex flex-col">
              <span className="font-body text-title-md">Echo Cancellation</span>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Turn off when singing with wired headphones for fuller vocal tone
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.echoCancellation}
              onClick={() =>
                onUpdateSettings({ ...settings, echoCancellation: !settings.echoCancellation })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-state-change ${
                settings.echoCancellation
                  ? 'bg-light-primary'
                  : 'bg-light-outline-variant dark:bg-dark-outline-variant'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  settings.echoCancellation ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </label>

          {/* Noise Suppression */}
          <label className="flex items-center justify-between gap-gutter-md cursor-pointer">
            <div className="flex flex-col">
              <span className="font-body text-title-md">Noise Suppression</span>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Reduces background room hum on microphone recordings
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.noiseSuppression}
              onClick={() =>
                onUpdateSettings({ ...settings, noiseSuppression: !settings.noiseSuppression })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-state-change ${
                settings.noiseSuppression
                  ? 'bg-light-primary'
                  : 'bg-light-outline-variant dark:bg-dark-outline-variant'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  settings.noiseSuppression ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </label>

          {/* Recording Latency Fine-Tune */}
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col">
                <span className="font-body text-title-md">Recording Sync Offset</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Auto hardware compensation: ~{audioEngine.getLastDetectedLatencyMs()} ms
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs shrink-0">
                <span className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                  {settings.recordingSyncOffsetMs > 0
                    ? `+${settings.recordingSyncOffsetMs} ms`
                    : `${settings.recordingSyncOffsetMs} ms`}
                </span>
                {settings.recordingSyncOffsetMs !== 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, recordingSyncOffsetMs: 0 })}
                    className="px-gutter-xs py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-body text-label-sm text-light-primary dark:text-dark-primary cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={-100}
              max={150}
              step={5}
              value={settings.recordingSyncOffsetMs}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  recordingSyncOffsetMs: Number(e.target.value),
                })
              }
              aria-label="Recording sync offset in milliseconds"
              className="w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest accent-light-primary cursor-pointer"
            />
            <div className="flex justify-between font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>Earlier (-100 ms)</span>
              <span>Later (+150 ms)</span>
            </div>
          </div>

          <hr className="border-light-outline-variant dark:border-dark-outline-variant" />

          {/* Export WAV Mixdown */}
          <div className="flex flex-col gap-gutter-sm">
            <button
              type="button"
              disabled={!hasRecordedAudio || isExporting}
              onClick={handleExport}
              className="w-full min-h-[44px] px-gutter-lg py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-gutter-sm font-body text-label-lg disabled:opacity-50 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">download</span>
              <span>{isExporting ? 'Rendering Mix...' : 'Export Mixdown (.wav)'}</span>
            </button>
            {exportError && (
              <p className="font-body text-body-sm text-light-error dark:text-dark-error">
                {exportError}
              </p>
            )}
          </div>

          {/* PWA Install option */}
          {!isInstalled && (isInstallable || isIOS) && (
            <button
              type="button"
              onClick={onInstallApp}
              className="w-full min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container inline-flex items-center justify-center gap-gutter-sm font-body text-label-lg cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">install_desktop</span>
              <span>{isIOS ? 'Install on iPhone / iPad' : 'Install Harmony Studio App'}</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
