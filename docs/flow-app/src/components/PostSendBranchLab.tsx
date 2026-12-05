import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

type BranchKey = 'quiet' | 'reply' | 'tasks';

export function PostSendBranchLab() {
  const [branch, setBranch] = useState<BranchKey>('quiet');
  const [replyTriggered, setReplyTriggered] = useState(false);
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});
  const reducedMotion = useReducedMotion();

  return (
    <div className="branch-shell">
      <div className="branch-top">
        <div className="branch-tabs" role="tablist" aria-label="What happens after a cold email is sent">
          {(
            [
              ['quiet', 'Path 1: They stay quiet'],
              ['reply', 'Path 2: They reply'],
              ['tasks', 'Path 3: Manual Tasks (/tasks)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={branch === key}
              className={`branch-tab ${branch === key ? 'is-active' : ''}`}
              onClick={() => setBranch(key)}
            >
              {branch === key && (
                <motion.span
                  layoutId="branchTabBg"
                  className="branch-tab-bg"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />
              )}
              <span className="branch-tab-label">{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`killswitch-btn ${replyTriggered ? 'is-tripped' : ''}`}
          onClick={() => setReplyTriggered((v) => !v)}
        >
          <span className="ks-indicator" />
          {replyTriggered
            ? 'Prospect replied! Atomic stop active (click to reset)'
            : 'Simulate prospect reply (test auto-stop)'}
        </button>
      </div>

      <AnimatePresence mode="wait">
        {branch === 'quiet' && (
          <motion.div
            key="b-quiet"
            className="branch-panel"
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <div className="branch-copy">
              <h3>Business-day follow-up sequence</h3>
              <p>
                As soon as a cold email sends, the lead enrolls in your sequence. Delays count Monday–Friday business days only, and email follow-ups thread cleanly under your original subject line.
              </p>
              <div className={`stop-banner ${replyTriggered ? 'tripped' : ''}`}>
                <strong>Atomic stop rule:</strong>{' '}
                {replyTriggered
                  ? 'A human reply arrived! Every unsent email draft and open manual task for this lead was cancelled immediately.'
                  : 'Any human reply, hard bounce, unsubscribe, or Won/Lost deal status cancels every remaining step immediately—even right before send.'}
              </div>
            </div>

            <div className="seq-timeline">
              {[
                { day: 'Day 0', ch: 'Email #1', text: 'Initial personalized outreach sent', sent: true },
                { day: '+3 bus. days', ch: 'Email #2', text: 'Short bump in the same thread ("Re: Cutting daytime…")', sent: false },
                { day: '+4 bus. days', ch: 'Email #3', text: 'Polite close-the-loop note', sent: false },
                { day: '+1–2 days', ch: 'Optional', text: 'LinkedIn note, WhatsApp, or Phone call task', sent: false },
              ].map((item) => {
                const cancelled = replyTriggered && !item.sent;
                return (
                  <div
                    key={item.ch}
                    className={`seq-step-card ${item.sent ? 'is-sent' : ''} ${cancelled ? 'is-cancelled' : ''}`}
                  >
                    <span className="seq-day">{item.day}</span>
                    <div className="seq-mid">
                      <strong>{item.ch}</strong>
                      <span>{item.text}</span>
                    </div>
                    <span className="seq-state">
                      {item.sent ? 'Sent' : cancelled ? 'Auto-stopped' : 'Scheduled'}
                    </span>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {branch === 'reply' && (
          <motion.div
            key="b-reply"
            className="branch-panel"
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <div className="branch-copy">
              <h3>IMAP reply sync & smart classification</h3>
              <p>
                WarmPulse checks your connected mailboxes every few minutes, matches replies back to the lead thread, classifies intent, and drafts an answer when human attention is needed.
              </p>
              <p className="muted-note">
                Nothing is answered automatically—suggested replies wait in <strong>To do → Replies</strong> for your approval.
              </p>
            </div>

            <div className="triage-grid">
              <div className="triage-item positive">
                <span className="triage-badge">Interested / Question</span>
                <p>Stops follow-ups, flags "Needs you", and writes a context-aware suggested reply for you to approve.</p>
              </div>
              <div className="triage-item neutral">
                <span className="triage-badge">Out of office</span>
                <p>Does not kill the sequence—quietly shifts the next follow-up forward by 3 days.</p>
              </div>
              <div className="triage-item stop">
                <span className="triage-badge">Unsubscribe / Stop</span>
                <p>Adds the address to your permanent suppression list and cancels all pending outreach.</p>
              </div>
              <div className="triage-item stop">
                <span className="triage-badge">Hard bounce</span>
                <p>Suppresses the broken address immediately so your sender reputation stays clean.</p>
              </div>
            </div>
          </motion.div>
        )}

        {branch === 'tasks' && (
          <motion.div
            key="b-tasks"
            className="branch-panel"
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <div className="branch-copy">
              <h3>Assisted multi-channel checklist (/tasks)</h3>
              <p>
                Automating LinkedIn or cold calls risks account bans. Instead, WarmPulse queues due non-email touches into a 3-click daily checklist with the message already written and the link ready.
              </p>
              <p className="muted-note">
                Try clicking <strong>Done</strong> below—or hit <strong>Simulate prospect reply</strong> above to see open tasks clear automatically.
              </p>
            </div>

            <div className="tasks-demo-stack">
              {[
                {
                  id: 't-li',
                  company: 'Kaveri Cold Chain',
                  channel: 'LinkedIn note',
                  action: 'Find on LinkedIn',
                  msg: 'Hi, emailed Kaveri recently with a solar payback estimate for your Pune chillers—happy to connect here.',
                },
                {
                  id: 't-wa',
                  company: 'Deccan Fresh Packhouses',
                  channel: 'WhatsApp wa.me link',
                  action: 'Open in WhatsApp',
                  msg: 'Hi, shared a few energy ideas for Deccan Fresh via email—is this the right number? Reply STOP anytime.',
                },
              ].map((t) => {
                const isDone = !!completedTasks[t.id];
                return (
                  <div
                    key={t.id}
                    className={`task-sim-card ${isDone ? 'is-done' : ''} ${replyTriggered ? 'is-cancelled' : ''}`}
                  >
                    <div className="task-sim-top">
                      <strong>{t.company}</strong>
                      <span className="task-chip">{t.channel}</span>
                    </div>
                    <p className="task-sim-msg">{t.msg}</p>
                    <div className="task-sim-actions">
                      {replyTriggered ? (
                        <span className="auto-cleared-tag">Auto-skipped because prospect replied</span>
                      ) : (
                        <>
                          <span className="fake-pill">Copy text</span>
                          <span className="fake-pill">{t.action}</span>
                          <button
                            type="button"
                            className="sim-btn primary sm"
                            onClick={() =>
                              setCompletedTasks((prev) => ({ ...prev, [t.id]: !prev[t.id] }))
                            }
                          >
                            {isDone ? 'Completed ✓ (undo)' : 'Mark Done'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
