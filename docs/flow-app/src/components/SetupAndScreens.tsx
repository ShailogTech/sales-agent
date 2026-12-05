import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { WORKSPACE_SCREENS } from '../data/flowData';

export function SetupAndScreens() {
  const [bizSaved, setBizSaved] = useState(true);
  const [audienceSaved, setAudienceSaved] = useState(false);
  const [mailboxSaved, setMailboxSaved] = useState(true);
  const [activeScreen, setActiveScreen] = useState('todo');
  const [techOpen, setTechOpen] = useState(false);
  const reducedMotion = useReducedMotion();

  const searchUnlocked = bizSaved && audienceSaved;
  const screen =
    WORKSPACE_SCREENS.find((s) => s.key === activeScreen) ?? WORKSPACE_SCREENS[1];

  return (
    <div className="setup-screens-wrap">
      {/* Interactive Setup Gate */}
      <div className="setup-gate-panel">
        <div className="setup-gate-copy">
          <h3>One-time setup & safety gate</h3>
          <p>
            A blank workspace never guesses who your customers are. Until you save both <strong>what you sell</strong> and <strong>who to find</strong> (or click <strong>Fetch</strong> on your website URL to fill both in automatically), lead discovery stays locked.
          </p>
          <p className="muted-note">
            Toggle the setup checkboxes here to test how the live workspace unlocks customer search:
          </p>
        </div>

        <div className="setup-gate-demo">
          <div className="gate-checks">
            <label className={`gate-check ${bizSaved ? 'done' : ''}`}>
              <input
                type="checkbox"
                checked={bizSaved}
                onChange={(e) => setBizSaved(e.target.checked)}
              />
              <div>
                <strong>1. Your business & services</strong>
                <small>Settings → Your business (auto-filled via Website Fetch)</small>
              </div>
            </label>

            <label className={`gate-check ${audienceSaved ? 'done' : ''}`}>
              <input
                type="checkbox"
                checked={audienceSaved}
                onChange={(e) => setAudienceSaved(e.target.checked)}
              />
              <div>
                <strong>2. Who to find (industries / agency mode)</strong>
                <small>Settings → Who to find (required to unlock search)</small>
              </div>
            </label>

            <label className={`gate-check ${mailboxSaved ? 'done' : ''}`}>
              <input
                type="checkbox"
                checked={mailboxSaved}
                onChange={(e) => setMailboxSaved(e.target.checked)}
              />
              <div>
                <strong>3. Connected SMTP/IMAP mailbox</strong>
                <small>Settings → Mailboxes (auto-enrolls in Warmup on save)</small>
              </div>
            </label>
          </div>

          <div className={`gate-status-box ${searchUnlocked ? 'unlocked' : 'locked'}`}>
            <div className="gate-btn-preview">
              <span className={`mock-find-btn ${searchUnlocked ? 'ready' : 'disabled'}`}>
                Find new customers
              </span>
              <span className="gate-state-text">
                {searchUnlocked
                  ? 'Unlocked! Manual searches and scheduled Autopilot are ready.'
                  : !bizSaved
                    ? 'Locked: Tell WarmPulse your business & services first.'
                    : 'Locked: Tick "2. Who to find" above to unlock search.'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Workspace Sidebar Explorer */}
      <div className="explorer-header">
        <h2>Every screen in the workspace</h2>
        <p className="section-lede">
          Click any item in the sidebar rail to inspect how it fits into your daily workflow.
        </p>
      </div>

      <div className="workspace-explorer">
        <div className="mock-sidebar" role="tablist" aria-label="Workspace sidebar navigation">
          {WORKSPACE_SCREENS.map((item) => {
            const active = item.key === activeScreen;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`mock-nav-item ${active ? 'is-active' : ''}`}
                onClick={() => setActiveScreen(item.key)}
              >
                {active && (
                  <motion.span
                    layoutId="sidebarActivePill"
                    className="mock-nav-bg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <span className="mock-nav-name">{item.name}</span>
                <span className="mock-nav-group">{item.group}</span>
              </button>
            );
          })}
        </div>

        <div className="mock-screen-detail">
          <AnimatePresence mode="wait">
            <motion.div
              key={screen.key}
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
            >
              <div className="screen-detail-top">
                <span className="screen-group-tag">{screen.group}</span>
                <span className="screen-conn">{screen.connectsTo}</span>
              </div>
              <h3>{screen.name}</h3>
              <p className="screen-tagline">{screen.tagline}</p>
              <ul className="clean-list">
                {screen.whatHappens.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Engineering Architecture Drawer */}
      <div className="tech-drawer">
        <button
          type="button"
          className="tech-toggle"
          aria-expanded={techOpen}
          onClick={() => setTechOpen((o) => !o)}
        >
          <span>Under the hood · System architecture for engineers</span>
          <span className="tech-chevron">{techOpen ? 'Hide' : 'Inspect stack'}</span>
        </button>

        <AnimatePresence initial={false}>
          {techOpen && (
            <motion.div
              className="tech-body"
              initial={reducedMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.24 }}
            >
              <div className="tech-grid">
                <div className="tech-card">
                  <strong>Frontend (`frontend/`)</strong>
                  <p>React 18 + Vite + strict TypeScript + custom CSS tokens + Motion & GSAP. Single workspace shell plus isolated `/6-digit-slug` platform admin console.</p>
                </div>
                <div className="tech-card">
                  <strong>Lead & Identity Service (`backend-agent/`)</strong>
                  <p>Django + DRF: multi-tenant workspaces, TOTP 2FA, billing, `ORCHESTRATOR → SEARCH → PROFILE → COPYWRITER → RESPONDER`, outbox, sequences, and 8 PM IST reports.</p>
                </div>
                <div className="tech-card">
                  <strong>Warmup Service (`backend/`)</strong>
                  <p>FastAPI + async SQLAlchemy + Celery + Redis: peer-inbox network, placement analytics, reputation scoring, and deliverability alerts.</p>
                </div>
                <div className="tech-card">
                  <strong>Single-Sign-On Bridge & Sidecar</strong>
                  <p>Django mints an HS256 `iss=agent-bridge` JWT so FastAPI auto-provisions passwordless warmup accounts seamlessly. Optional Node WhatsApp sidecar handles mobile approvals.</p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
