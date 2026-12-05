import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ENGINE_NODES, type EngineNode } from '../data/flowData';

type LaneFilter = 'both' | 'lead' | 'warm';

const CONNECTIONS = [
  { id: 'w1', lane: 'warm' as const, d: 'M 195 95 L 245 95', dur: 2.1, delay: 0 },
  { id: 'w2', lane: 'warm' as const, d: 'M 415 95 C 465 95, 470 155, 470 162 L 470 162 C 485 170, 500 175, 470 162', customD: 'M 415 95 C 465 95, 465 162, 470 162', dur: 2.4, delay: 0.5 },
  { id: 'l1', lane: 'lead' as const, d: 'M 195 255 L 245 255', dur: 2.0, delay: 0.2 },
  { id: 'l2', lane: 'lead' as const, d: 'M 415 255 C 465 255, 465 190, 470 190', dur: 2.4, delay: 0.7 },
  { id: 'm-gate', lane: 'lead' as const, d: 'M 640 190 C 680 190, 680 255, 690 255', dur: 2.2, delay: 1.1 },
  { id: 'm-warm-inbox', lane: 'warm' as const, d: 'M 640 162 L 880 162', dur: 2.8, delay: 0.9 },
  { id: 'gate-inbox', lane: 'lead' as const, d: 'M 860 255 C 895 255, 895 190, 880 190', dur: 2.0, delay: 1.6 },
];

const CLEAN_PATHS: { id: string; lane: 'warm' | 'lead'; d: string; dur: number; delay: number }[] = [
  { id: 'w-peer-rescue', lane: 'warm', d: 'M 196 95 L 244 95', dur: 1.8, delay: 0 },
  { id: 'w-rescue-mb', lane: 'warm', d: 'M 416 95 C 452 95, 445 162, 469 162', dur: 2.2, delay: 0.4 },
  { id: 'w-mb-inbox', lane: 'warm', d: 'M 641 162 L 879 162', dur: 2.6, delay: 0.9 },
  { id: 'l-find-write', lane: 'lead', d: 'M 196 255 L 244 255', dur: 1.8, delay: 0.2 },
  { id: 'l-write-mb', lane: 'lead', d: 'M 416 255 C 452 255, 445 190, 469 190', dur: 2.2, delay: 0.6 },
  { id: 'l-mb-approve', lane: 'lead', d: 'M 641 190 C 668 190, 662 255, 689 255', dur: 2.0, delay: 1.1 },
  { id: 'l-approve-inbox', lane: 'lead', d: 'M 861 255 C 882 255, 862 190, 879 190', dur: 2.0, delay: 1.6 },
];

// Suppress unused warning on CONNECTIONS while keeping clean bezier coordinates
void CONNECTIONS;

export function DualEngineStage() {
  const [selectedId, setSelectedId] = useState<string>('mailbox');
  const [filter, setFilter] = useState<LaneFilter>('both');
  const [paused, setPaused] = useState(false);
  const reducedMotion = useReducedMotion();

  const activeNode: EngineNode =
    ENGINE_NODES.find((n) => n.id === selectedId) ?? ENGINE_NODES[2];

  const isPlaying = !paused && !reducedMotion;

  return (
    <div className="stage-shell">
      <div className="stage-toolbar">
        <div className="stage-pills" role="tablist" aria-label="Highlight engine lane">
          {(
            [
              ['both', 'Both engines'],
              ['lead', 'Lead agent lane'],
              ['warm', 'Warmup network lane'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={`stage-pill ${filter === key ? 'is-active' : ''} lane-${key}`}
              onClick={() => setFilter(key)}
            >
              {filter === key && (
                <motion.span
                  layoutId="stageLanePill"
                  className="stage-pill-bg"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />
              )}
              <span className="stage-pill-text">{label}</span>
            </button>
          ))}
        </div>

        <div className="stage-controls">
          <span className="stage-hint">Click any node in the diagram to inspect it</span>
          <button
            type="button"
            className="stage-play-btn"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
          >
            <span className={`live-dot ${isPlaying ? 'is-pulsing' : ''}`} />
            {paused ? 'Resume signal flow' : 'Live signal flow'}
          </button>
        </div>
      </div>

      <div className="stage-canvas-wrap">
        <svg
          viewBox="0 0 1075 350"
          className="stage-svg"
          role="img"
          aria-label="Interactive WarmPulse architecture diagram showing the Warmup Network and Lead Engine converging on your connected mailbox before landing in the customer inbox."
        >
          <defs>
            <linearGradient id="warmGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0d9488" stopOpacity="0.25" />
              <stop offset="50%" stopColor="#2dd4bf" stopOpacity="1" />
              <stop offset="100%" stopColor="#0d9488" stopOpacity="0.3" />
            </linearGradient>
            <linearGradient id="leadGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f97316" stopOpacity="0.25" />
              <stop offset="50%" stopColor="#fb923c" stopOpacity="1" />
              <stop offset="100%" stopColor="#f97316" stopOpacity="0.3" />
            </linearGradient>
            <pattern id="stageGrid" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="rgba(255,255,255,0.06)" />
            </pattern>
          </defs>

          <rect width="1075" height="350" rx="16" fill="url(#stageGrid)" />

          {/* Lane labels */}
          <text x="26" y="38" className="svg-lane-tag warm">
            Warmup network · builds sender reputation 24/7
          </text>
          <text x="26" y="328" className="svg-lane-tag lead">
            Lead engine · finds buyers, writes personal drafts, waits for your yes
          </text>

          {/* Base guide rails */}
          {CLEAN_PATHS.map((p) => {
            const dimmed = filter !== 'both' && filter !== p.lane;
            const strokeColor = p.lane === 'warm' ? '#14b8a6' : '#f97316';
            return (
              <g key={p.id} style={{ opacity: dimmed ? 0.16 : 1, transition: 'opacity 220ms ease' }}>
                <path
                  d={p.d}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={0.26}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
                {isPlaying && (
                  <motion.path
                    d={p.d}
                    fill="none"
                    stroke={p.lane === 'warm' ? 'url(#warmGrad)' : 'url(#leadGrad)'}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeDasharray="26 190"
                    initial={{ strokeDashoffset: 216 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{
                      duration: p.dur,
                      repeat: Infinity,
                      ease: 'linear',
                      delay: p.delay,
                    }}
                  />
                )}
              </g>
            );
          })}

          {/* Return feedback arc from Inbox back to Replies / Stop-rule */}
          <path
            d="M 965 215 C 965 318, 600 326, 555 218"
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.5"
            strokeDasharray="5 5"
          />
          <text x="760" y="324" textAnchor="middle" className="svg-feedback-label">
            Replies sync via IMAP → auto-stops follow-ups & suggests an answer
          </text>

          {/* Interactive Nodes */}
          {ENGINE_NODES.map((node) => {
            const isSelected = node.id === selectedId;
            const dimmed =
              filter !== 'both' && node.lane !== 'shared' && node.lane !== filter;
            const w = 172;
            const h = 72;
            const left = node.x - w / 2;
            const top = node.y - h / 2;

            const borderStroke =
              node.lane === 'warm'
                ? isSelected
                  ? '#2dd4bf'
                  : 'rgba(45, 212, 191, 0.42)'
                : node.lane === 'lead'
                  ? isSelected
                    ? '#fb923c'
                    : 'rgba(251, 146, 60, 0.45)'
                  : isSelected
                    ? '#ffffff'
                    : 'rgba(255, 255, 255, 0.38)';

            const badgeColor =
              node.lane === 'warm'
                ? '#14b8a6'
                : node.lane === 'lead'
                  ? '#f97316'
                  : '#e7e5e4';

            return (
              <g
                key={node.id}
                className="svg-node"
                transform={`translate(${left}, ${top})`}
                onClick={() => setSelectedId(node.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(node.id);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                aria-label={`${node.label}: ${node.sub}`}
                style={{ opacity: dimmed ? 0.25 : 1, transition: 'opacity 220ms ease' }}
              >
                {isSelected && (
                  <rect
                    x={-4}
                    y={-4}
                    width={w + 8}
                    height={h + 8}
                    rx={16}
                    fill="none"
                    stroke={borderStroke}
                    strokeOpacity={0.35}
                    strokeWidth={2}
                  />
                )}
                <rect
                  width={w}
                  height={h}
                  rx={13}
                  fill={isSelected ? '#231f1c' : '#1b1815'}
                  stroke={borderStroke}
                  strokeWidth={isSelected ? 2 : 1.25}
                />
                {node.id === 'approval-gate' && (
                  <rect
                    x={w - 64}
                    y={8}
                    width={55}
                    height={16}
                    rx={8}
                    fill="#f97316"
                  />
                )}
                {node.id === 'approval-gate' && (
                  <text
                    x={w - 36.5}
                    y={19}
                    textAnchor="middle"
                    className="svg-gate-pill"
                  >
                    You click
                  </text>
                )}
                <circle cx={15} cy={17} r={4} fill={badgeColor} />
                <text x={25} y={20} className="svg-node-tag">
                  {node.agentTag}
                </text>
                <text x={14} y={42} className="svg-node-title">
                  {node.label}
                </text>
                <text x={14} y={58} className="svg-node-sub">
                  {node.sub}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Inspector Drawer below canvas */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeNode.id}
          className={`stage-inspector lane-${activeNode.lane}`}
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
        >
          <div className="inspector-head">
            <span className={`inspector-dot lane-${activeNode.lane}`} />
            <strong>{activeNode.label}</strong>
            <span className="inspector-code">{activeNode.agentTag}</span>
            <span className="inspector-screen">Lives in: {activeNode.screen}</span>
          </div>
          <p className="inspector-body">{activeNode.detail}</p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
