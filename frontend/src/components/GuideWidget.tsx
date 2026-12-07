import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChatPage } from '../pages/ChatPage';
import { resumeTour } from '../lib/tutor';
import { IconChatbot } from './icons';
import { Strands } from './Strands';
import CrystalizedBall from './reactbits/CrystalizedBall';

// Exact WarmPulse orb color roles: deep orange → vibrant orange → warm-white core
const HELP_ORB_COLORS = [
  '#c2410c',
  '#ea580c',
  '#fb923c',
  '#fff6ee',
  '#fdba74',
  '#f97316',
  '#9a3412',
];

/**
 * Floating AI Assistant Orb:
 *  - Click → full-screen loading animation with the exact Strands orb pattern +
 *    WarmPulse orange CrystalizedBall particles.
 *  - After loading → full-screen AI Assistant on the dark obsidian + warm orange
 *    border theme (no side orb panel remaining).
 */
export function GuideWidget() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => setLoading(false), 2700);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={`guide-fab${open ? ' hide' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="Open AI Assistant"
        title="Open AI Assistant (Full Screen)"
      >
        <Strands
          colors={HELP_ORB_COLORS}
          energy={0.78}
          amplitude={1.08}
          thickness={1.15}
          glow={1.15}
          intensity={1.15}
          saturation={0.95}
          glassSize={1.1}
          rim={1.15}
          dispersion={0.85}
          className="guide-fab-orb"
        />
        <span className="guide-fab-fallback" aria-hidden="true" />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                className="ai-fullscreen-overlay"
                role="dialog"
                aria-modal="true"
                aria-label="WarmPulse AI Assistant"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.32 }}
              >
                <AnimatePresence mode="wait">
                  {loading ? (
                    <motion.div
                      key="ai-loader"
                      className="ai-loader-screen"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 1.06 }}
                      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                      onClick={() => setLoading(false)}
                    >
                      <div className="ai-loader-visual">
                        {/* Outer swirling WarmPulse orange CrystalizedBall particles */}
                        <CrystalizedBall
                          preset="plasma"
                          color="#f97316"
                          theme="dark"
                          size={0.82}
                          crackle={0.85}
                          flares={0.8}
                          glow={1.2}
                          sparks={0.75}
                          fill={0.5}
                          speed={0.55}
                          dustSpeed={0.55}
                          interactive
                          hoverStrength={0.7}
                          intro
                          className="ai-loader-particles"
                        />
                        {/* Center exact Strands orb wave pattern */}
                        <div className="ai-loader-core" aria-hidden="true">
                          <Strands
                            colors={HELP_ORB_COLORS}
                            energy={0.52}
                            amplitude={1.12}
                            thickness={1.2}
                            glow={1.2}
                            intensity={1.15}
                            saturation={0.95}
                            glassSize={1.1}
                            rim={1.2}
                            dispersion={0.9}
                          />
                        </div>
                      </div>
                      <div className="ai-intro-caption">
                        <strong>WarmPulse AI Assistant</strong>
                        <span>Loading workspace intelligence…</span>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="ai-assistant"
                      className="ai-fullscreen-shell ai-dark-theme"
                      initial={{ opacity: 0, scale: 0.97, y: 14 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <header className="ai-fullscreen-bar">
                        <div className="ai-fullscreen-brand">
                          <span className="side-chatbot-logo" aria-hidden>
                            <IconChatbot size={18} />
                          </span>
                          <div>
                            <strong>WarmPulse AI Assistant</strong>
                            <small>Ask anything, search leads, approve drafts, or run actions</small>
                          </div>
                        </div>
                        <div className="ai-fullscreen-actions">
                          <button
                            type="button"
                            className="btn btn-sm ai-dark-btn"
                            onClick={() => {
                              resumeTour();
                              setOpen(false);
                            }}
                          >
                            Tour
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setOpen(false)}
                            aria-label="Close AI Assistant"
                          >
                            Close ×
                          </button>
                        </div>
                      </header>

                      <div className="ai-fullscreen-body">
                        <ChatPage />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
