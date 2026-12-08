import React from 'react';

interface InstallGuideModalProps {
  isOpen: boolean;
  isIOS: boolean;
  onClose: () => void;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  isOpen,
  isIOS,
  onClose,
}) => {
  if (!isOpen) return null;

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
        aria-labelledby="pwa-install-guide-title"
        className="w-full sm:max-w-sm rounded-t-xl sm:rounded-lg border-t sm:border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface shadow-lg p-gutter-xl flex flex-col gap-gutter-lg"
      >
        <div className="flex items-start justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary">
              <span className="material-symbols-outlined text-[20px]">add_to_home_screen</span>
            </span>
            <h2 id="pwa-install-guide-title" className="font-headline text-headline-md">
              Install Harmony Studio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {isIOS ? (
          <ol className="flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant list-decimal pl-5">
            <li>
              Tap the <strong className="text-light-on-surface dark:text-dark-on-surface">Share</strong> button in your Safari toolbar.
            </li>
            <li>
              Scroll down and tap{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Add to Home Screen
              </strong>
              .
            </li>
            <li>
              Tap <strong className="text-light-on-surface dark:text-dark-on-surface">Add</strong> to launch Harmony Studio offline from your home screen.
            </li>
          </ol>
        ) : (
          <ol className="flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant list-decimal pl-5">
            <li>
              Open your browser menu or look for the{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">Install</strong> icon in the address bar.
            </li>
            <li>
              Select{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Install Harmony Studio
              </strong>{' '}
              or <strong className="text-light-on-surface dark:text-dark-on-surface">Add to Home screen</strong>.
            </li>
            <li>All projects and recordings stay saved locally for offline rehearsal.</li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-full sm:rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg cursor-pointer"
        >
          Got it
        </button>
      </section>
    </div>
  );
};
