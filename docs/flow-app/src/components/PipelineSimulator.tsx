import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { PIPELINE_STEPS } from '../data/flowData';

export function PipelineSimulator() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [draftStatus, setDraftStatus] = useState<'waiting' | 'approved' | 'edited'>('waiting');
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!autoPlay || reducedMotion) return undefined;
    const id = window.setInterval(() => {
      setActiveIdx((i) => (i + 1) % PIPELINE_STEPS.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [autoPlay, reducedMotion]);

  const current = PIPELINE_STEPS[activeIdx];

  const selectStep = (idx: number) => {
    setAutoPlay(false);
    setActiveIdx(idx);
    if (idx === 3) setDraftStatus('waiting');
  };

  const handleApproveDemo = () => {
    setAutoPlay(false);
    setDraftStatus('approved');
    window.setTimeout(() => {
      setActiveIdx(4);
    }, 650);
  };

  return (
    <div className="pipe-shell">
      {/* Top interactive step rail */}
      <div className="pipe-rail" role="tablist" aria-label="Five steps of a customer search">
        {PIPELINE_STEPS.map((s, idx) => {
          const isCurrent = idx === activeIdx;
          const isPast = idx < activeIdx;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              className={`pipe-tab ${isCurrent ? 'is-current' : ''} ${isPast ? 'is-past' : ''} ${s.id === 'approve' ? 'is-gate' : ''}`}
              onClick={() => selectStep(idx)}
            >
              <div className="pipe-tab-top">
                <span className="pipe-num">{s.step}</span>
                <span className="pipe-title">{s.title}</span>
              </div>
              <span className="pipe-agent">{s.agent}</span>
              {isCurrent && autoPlay && !reducedMotion && (
                <motion.span
                  key={`bar-${activeIdx}`}
                  className="pipe-progress"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 5.2, ease: 'linear' }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Split detail + interactive live artifact */}
      <div className="pipe-body">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            className="pipe-explain"
            initial={reducedMotion ? false : { opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: 10 }}
            transition={{ duration: 0.22 }}
          >
            <div className="pipe-meta-row">
              <span className="where-chip">{current.where}</span>
              <button
                type="button"
                className="autoplay-toggle"
                onClick={() => setAutoPlay((a) => !a)}
              >
                {autoPlay ? 'Pause auto-walkthrough' : 'Play walkthrough'}
              </button>
            </div>
            <h3>{current.headline}</h3>
            <p>{current.summary}</p>
            <ul className="clean-list">
              {current.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </motion.div>
        </AnimatePresence>

        <div className="pipe-artifact-stage" aria-live="polite">
          <AnimatePresence mode="wait">
            {current.id === 'find' && (
              <motion.div
                key="art-find"
                className="artifact-card"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <div className="art-header">
                  <span className="art-title">Discovery sweep · Search #42</span>
                  <span className="art-badge live">Sweeping web + maps</span>
                </div>
                <div className="query-box">
                  <code>"cold storage warehouse" · Pune, Mumbai</code>
                </div>
                <div className="discovery-rows">
                  <div className="disc-row kept">
                    <div>
                      <strong>Kaveri Cold Chain Logistics</strong>
                      <small>kavericoldchain.in · Buyer match</small>
                    </div>
                    <span className="tag-ok">Kept</span>
                  </div>
                  <div className="disc-row dropped">
                    <div>
                      <strong>SunGrid Solar Installers</strong>
                      <small>sungridsolar.in · Sells solar (peer/competitor)</small>
                    </div>
                    <span className="tag-skip">Filtered out</span>
                  </div>
                  <div className="disc-row kept">
                    <div>
                      <strong>Deccan Fresh Packhouses</strong>
                      <small>deccanfresh.co.in · Buyer match</small>
                    </div>
                    <span className="tag-ok">Kept</span>
                  </div>
                </div>
              </motion.div>
            )}

            {current.id === 'research' && (
              <motion.div
                key="art-research"
                className="artifact-card"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <div className="art-header">
                  <span className="art-title">Profiled lead card</span>
                  <span className="art-badge ok">Fit score 88 / 100</span>
                </div>
                <div className="lead-preview">
                  <h4>Kaveri Cold Chain Logistics</h4>
                  <p className="lead-sum">
                    Operates 3 temperature-controlled warehouses (14,000 MT) across Pune & Navi Mumbai running 24/7 ammonia chillers with high daytime grid load.
                  </p>
                  <div className="lead-chips">
                    <span>ops@kavericoldchain.in</span>
                    <span>+91 20 2748 9100</span>
                    <span className="deal-chip">Promoted to Potential deal</span>
                  </div>
                </div>
              </motion.div>
            )}

            {current.id === 'write' && (
              <motion.div
                key="art-write"
                className="artifact-card"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <div className="art-header">
                  <span className="art-title">Copywriter draft</span>
                  <span className="art-badge warm">Personalized from website</span>
                </div>
                <div className="draft-preview">
                  <div className="draft-subj">
                    <span>Subject:</span> Cutting daytime chiller power costs at Kaveri's Pune units
                  </div>
                  <p>
                    Hi Kaveri team, saw your 14,000 MT cold-chain facilities across Pune and Navi Mumbai. Cold storage daytime compressor loads pair unusually well with rooftop solar...
                  </p>
                  <div className="draft-foot">
                    <span>Unsubscribe header attached</span>
                    <span>Status: Waiting for you</span>
                  </div>
                </div>
              </motion.div>
            )}

            {current.id === 'approve' && (
              <motion.div
                key="art-approve"
                className="artifact-card gate-highlight"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <div className="art-header">
                  <span className="art-title">To do → Approvals queue</span>
                  <span className="art-badge gate">Nothing sends until approved</span>
                </div>
                <div className="draft-preview">
                  <div className="draft-subj">
                    <span>To:</span> ops@kavericoldchain.in
                  </div>
                  <p>
                    {draftStatus === 'edited'
                      ? 'Hi Rajesh & team — noticed your 3 Pune/Navi Mumbai cold-chain plants. Happy to share a 2-page solar payback estimate for daytime chiller loads.'
                      : 'Hi Kaveri team, saw your 14,000 MT cold-chain facilities across Pune and Navi Mumbai. Happy to share a quick solar payback estimate for your daytime load.'}
                  </p>
                  <div className="interactive-actions">
                    <button
                      type="button"
                      className="sim-btn primary"
                      onClick={handleApproveDemo}
                    >
                      {draftStatus === 'approved' ? 'Approved! Moving to Outbox…' : 'Approve & queue (try clicking)'}
                    </button>
                    <button
                      type="button"
                      className="sim-btn"
                      onClick={() => {
                        setAutoPlay(false);
                        setDraftStatus((s) => (s === 'edited' ? 'waiting' : 'edited'));
                      }}
                    >
                      {draftStatus === 'edited' ? 'Revert edit' : 'Quick edit'}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {current.id === 'send' && (
              <motion.div
                key="art-send"
                className="artifact-card"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <div className="art-header">
                  <span className="art-title">Paced Outbox & Enrollment</span>
                  <span className="art-badge ok">Sent via your mailbox</span>
                </div>
                <div className="outbox-slots">
                  <div className="slot-row sent">
                    <span className="slot-time">10:14 AM</span>
                    <span>Kaveri Cold Chain — Sent + Enrolled in follow-ups</span>
                  </div>
                  <div className="slot-row queued">
                    <span className="slot-time">10:31 AM</span>
                    <span>Deccan Fresh Packhouses — Paced next slot</span>
                  </div>
                  <div className="slot-row queued">
                    <span className="slot-time">10:49 AM</span>
                    <span>Sahyadri Dairy Co-op — Paced slot</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
