import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface WeekSnapshot {
  week: number;
  dailyWarmup: number;
  inboxRate: number;
  repScore: number;
  coldReady: string;
  bars: number[];
}

const WEEKS: WeekSnapshot[] = [
  { week: 1, dailyWarmup: 8, inboxRate: 76, repScore: 54, coldReady: 'Warming up — keep cold volume minimal', bars: [12, 15, 18, 20, 22, 24, 26] },
  { week: 2, dailyWarmup: 16, inboxRate: 84, repScore: 68, coldReady: 'Light cold outreach safe (10–15/day)', bars: [26, 30, 33, 36, 40, 42, 45] },
  { week: 3, dailyWarmup: 26, inboxRate: 91, repScore: 81, coldReady: 'Healthy sender reputation (25/day)', bars: [45, 49, 53, 57, 61, 65, 68] },
  { week: 4, dailyWarmup: 35, inboxRate: 95, repScore: 90, coldReady: 'Strong primary inbox placement (40/day)', bars: [68, 72, 75, 79, 82, 85, 88] },
  { week: 5, dailyWarmup: 42, inboxRate: 97, repScore: 94, coldReady: 'Full campaign velocity + ongoing protection', bars: [86, 88, 90, 91, 93, 94, 95] },
  { week: 6, dailyWarmup: 48, inboxRate: 98, repScore: 97, coldReady: 'Peak trust maintained continuously', bars: [93, 95, 96, 96, 97, 98, 99] },
];

export function WarmupVisualizer() {
  const [weekIdx, setWeekIdx] = useState(3);
  const reducedMotion = useReducedMotion();
  const snap = WEEKS[weekIdx];

  return (
    <div className="warmup-shell">
      {/* Left: Animated Peer Loop Graphic */}
      <div className="warmup-loop-card">
        <h3>Peer-inbox reputation loop</h3>
        <p>
          Every verified mailbox joins WarmPulse's peer network automatically. Real inboxes trade natural threads so Gmail, Outlook, and Zoho classify your domain as a trusted human sender.
        </p>

        <div className="peer-svg-box">
          <svg
            viewBox="0 0 420 230"
            className="peer-svg"
            role="img"
            aria-label="Four-step warmup loop: Peer send, Inbox open, Thread reply, and Spam rescue."
          >
            <rect
              x="58"
              y="38"
              width="304"
              height="154"
              rx="77"
              fill="none"
              stroke="#0d9488"
              strokeOpacity="0.24"
              strokeWidth="2.5"
            />
            {!reducedMotion && (
              <motion.rect
                x="58"
                y="38"
                width="304"
                height="154"
                rx="77"
                fill="none"
                stroke="#0d9488"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray="65 680"
                initial={{ strokeDashoffset: 745 }}
                animate={{ strokeDashoffset: 0 }}
                transition={{ duration: 4.4, repeat: Infinity, ease: 'linear' }}
              />
            )}

            {[
              { x: 210, y: 38, title: '1. Send friendly mail', sub: 'Randomized schedule' },
              { x: 362, y: 115, title: '2. Peer opens', sub: 'Positive engagement' },
              { x: 210, y: 192, title: '3. Replies in-thread', sub: 'Two-way conversation' },
              { x: 58, y: 115, title: '4. Rescues from Spam', sub: 'Moves to Primary' },
            ].map((pill) => (
              <g key={pill.title} transform={`translate(${pill.x - 68}, ${pill.y - 24})`}>
                <rect
                  width="136"
                  height="48"
                  rx="12"
                  fill="#ffffff"
                  stroke="#0d9488"
                  strokeWidth="1.5"
                />
                <text x="68" y="21" textAnchor="middle" className="peer-pill-title">
                  {pill.title}
                </text>
                <text x="68" y="36" textAnchor="middle" className="peer-pill-sub">
                  {pill.sub}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* Right: Interactive Week 1-6 Ramp Scrubber */}
      <div className="warmup-ramp-card">
        <div className="ramp-header">
          <div>
            <h3>Interactive ramp simulator</h3>
            <p className="ramp-sub">Drag or click a week to see how warmup volume and inbox placement climb.</p>
          </div>
          <span className="week-pill">Week {snap.week}</span>
        </div>

        <div className="week-selector" role="group" aria-label="Select warmup week">
          {WEEKS.map((w, idx) => (
            <button
              key={w.week}
              type="button"
              className={`week-btn ${idx === weekIdx ? 'is-active' : ''}`}
              onClick={() => setWeekIdx(idx)}
            >
              W{w.week}
            </button>
          ))}
        </div>

        <div className="ramp-metrics">
          <div className="metric-tile">
            <span className="metric-label">Reputation score</span>
            <strong className="metric-val">{snap.repScore} / 100</strong>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Inbox placement</span>
            <strong className="metric-val">{snap.inboxRate}%</strong>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Warmup emails/day</span>
            <strong className="metric-val">{snap.dailyWarmup}</strong>
          </div>
        </div>

        <div className="ramp-bars" aria-hidden="true">
          {snap.bars.map((heightPct, i) => (
            <div key={i} className="ramp-bar-col">
              <motion.div
                className="ramp-bar-fill"
                initial={false}
                animate={{ height: `${heightPct}%` }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 260, damping: 24, delay: i * 0.025 }
                }
              />
              <span className="ramp-day-label">D{i + 1}</span>
            </div>
          ))}
        </div>

        <div className="ramp-status-note">{snap.coldReady}</div>
      </div>
    </div>
  );
}
