import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { DualEngineStage } from './components/DualEngineStage';
import { PipelineSimulator } from './components/PipelineSimulator';
import { PostSendBranchLab } from './components/PostSendBranchLab';
import { WarmupVisualizer } from './components/WarmupVisualizer';
import { SetupAndScreens } from './components/SetupAndScreens';

const NAV_SECTIONS = [
  { id: 'overview', label: 'Dual-engine map' },
  { id: 'pipeline', label: 'Customer search' },
  { id: 'post-send', label: 'After send' },
  { id: 'warmup', label: 'Warmup loop' },
  { id: 'workspace', label: 'Setup & screens' },
];

export function App() {
  const [activeSec, setActiveSec] = useState('overview');

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY + 180;
      for (let i = NAV_SECTIONS.length - 1; i >= 0; i--) {
        const el = document.getElementById(NAV_SECTIONS[i].id);
        if (el && el.offsetTop <= y) {
          setActiveSec(NAV_SECTIONS[i].id);
          break;
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const jumpTo = (id: string) => {
    setActiveSec(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flow-page">
      <header className="flow-topbar">
        <div className="flow-topbar-inner">
          <div className="flow-brand">
            <span className="flow-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 12h4l3-7 4 14 3-7h6" />
              </svg>
            </span>
            <span className="flow-brand-text">WarmPulse</span>
            <span className="flow-brand-sub">Interactive Product Flow</span>
          </div>

          <nav className="flow-nav-pill" aria-label="Jump to section">
            {NAV_SECTIONS.map((s) => {
              const active = activeSec === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`flow-nav-btn ${active ? 'is-active' : ''}`}
                  onClick={() => jumpTo(s.id)}
                >
                  {active && (
                    <motion.span
                      layoutId="topNavPill"
                      className="flow-nav-bg"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="flow-nav-label">{s.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flow-container">
        {/* 1. HERO + DUAL ENGINE TELEMETRY STAGE */}
        <section id="overview" className="flow-section hero-section">
          <div className="hero-copy">
            <h1>Two engines sharing one trusted mailbox</h1>
            <p className="hero-lead">
              Cold outreach fails when your mailbox isn't trusted, and warmup alone doesn't book meetings. WarmPulse pairs a 24/7 peer warmup network with an AI buyer-research agent—and puts a strict human approval gate in front of every email that goes out.
            </p>
          </div>

          <DualEngineStage />
        </section>

        {/* 2. INTERACTIVE PIPELINE STEPPER */}
        <section id="pipeline" className="flow-section">
          <div className="section-head">
            <h2>Inside every customer search</h2>
            <p className="section-lede">
              Whether scheduled Autopilot starts a sweep or you click Find new customers yourself, every run walks through these five stages. Step through them or test the live approval button on Step 4.
            </p>
          </div>
          <PipelineSimulator />
        </section>

        {/* 3. POST-SEND BRANCHING LAB */}
        <section id="post-send" className="flow-section">
          <div className="section-head">
            <h2>What happens after an email leaves</h2>
            <p className="section-lede">
              Once your email lands, WarmPulse watches for replies, paces follow-ups on working days, and lines up non-email tasks—while guaranteeing nobody gets chased after replying.
            </p>
          </div>
          <PostSendBranchLab />
        </section>

        {/* 4. WARMUP REPUTATION VISUALIZER */}
        <section id="warmup" className="flow-section">
          <div className="section-head">
            <h2>How mailbox warmup protects your domain</h2>
            <p className="section-lede">
              Inbox providers judge senders by real two-way engagement. WarmPulse builds and maintains that signal automatically alongside your outreach.
            </p>
          </div>
          <WarmupVisualizer />
        </section>

        {/* 5. SETUP SAFETY GATE & WORKSPACE EXPLORER */}
        <section id="workspace" className="flow-section">
          <SetupAndScreens />
        </section>
      </main>

      <footer className="flow-footer">
        <div className="flow-container footer-row">
          <span>WarmPulse · Interactive Product & System Flow</span>
          <span>Built with React 18 + Motion</span>
        </div>
      </footer>
    </div>
  );
}
