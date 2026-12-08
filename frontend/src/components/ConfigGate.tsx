import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ConfigPromptOptions {
  title: string;
  description: string;
  ctaLabel?: string;
  onConfigure: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

const CONFIG_PROMPT_EVENT = 'warmpulse:config-prompt';

/**
 * Ask the user to configure an unconfigured feature and redirect directly
 * to its configuration page when they confirm.
 */
export function promptConfigure(opts: ConfigPromptOptions): void {
  window.dispatchEvent(new CustomEvent<ConfigPromptOptions>(CONFIG_PROMPT_EVENT, { detail: opts }));
}

export function ConfigGateModal() {
  const [active, setActive] = useState<ConfigPromptOptions | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      const detail = (e as CustomEvent<ConfigPromptOptions>).detail;
      if (detail) setActive(detail);
    };
    window.addEventListener(CONFIG_PROMPT_EVENT, onPrompt);
    return () => window.removeEventListener(CONFIG_PROMPT_EVENT, onPrompt);
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);

  if (!active || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="v30-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="v30-cfg-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setActive(null);
      }}
    >
      <div className="v30-modal-card">
        <div className="v30-modal-badge" aria-hidden>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </div>
        <h3 id="v30-cfg-title" className="v30-modal-title">{active.title}</h3>
        <p className="v30-modal-desc">{active.description}</p>
        <div className="v30-modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            autoFocus
            onClick={() => {
              const fn = active.onConfigure;
              setActive(null);
              fn();
            }}
          >
            {active.ctaLabel || 'Configure now'}
          </button>
          {active.secondaryLabel && active.onSecondary && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                const fn = active.onSecondary!;
                setActive(null);
                fn();
              }}
            >
              {active.secondaryLabel}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setActive(null)}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function SetupPromptCard({
  title,
  description,
  ctaLabel = 'Configure now',
  onConfigure,
}: {
  title: string;
  description: string;
  ctaLabel?: string;
  onConfigure: () => void;
}) {
  return (
    <div className="v30-setup-banner" role="region" aria-label={title}>
      <div className="v30-setup-banner-copy">
        <span className="v30-setup-dot" aria-hidden />
        <div>
          <strong>{title}</strong>
          <p>{description}</p>
        </div>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={onConfigure}>
        {ctaLabel}
      </button>
    </div>
  );
}
