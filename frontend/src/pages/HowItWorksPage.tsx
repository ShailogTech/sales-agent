import { DemoBooking } from '../components/DemoBooking';
import { MarketingLayout } from '../marketing/MarketingLayout';
import { SafetyPromises, SampleAudit } from '../marketing/TrustSections';
import { useDocumentMeta } from '../marketing/seo';

/** HOW IT WORKS — /how-it-works. Static, plain-language walk-through. */

const STEPS = [
  {
    title: 'WarmPulse warms your mailbox',
    text: 'Before any outreach, every sender mailbox is warmed on a natural daily schedule — real reputation, built gradually, so your sends land in the inbox instead of spam.',
  },
  {
    title: 'You pick the market',
    text: 'Choose industries and cities — for example "dentists in Chennai" or "real-estate agents in Dubai". India metros are covered first; any city worldwide works.',
  },
  {
    title: 'It finds real businesses',
    text: 'WarmPulse searches the web and Google Maps for matching businesses. Directories, listing sites and competitors of yours are rejected automatically.',
  },
  {
    title: 'AI reads each website',
    text: 'For every business it reads the site and writes a short audit: speed, mobile, Google visibility, contact options and content. It gives a 0–100 potential score — how much that business could gain.',
  },
  {
    title: 'It finds the contact',
    text: 'Email and phone come from the business’s own site and Google Maps, with optional Apollo or Scalelist lookups if you add those keys. If there is no real email, it does not invent one.',
  },
  {
    title: 'It drafts the email',
    text: 'A short, personal cold email that points to the specific gaps on that business’s site — not a generic template.',
  },
  {
    title: 'You approve, it sends',
    text: 'You read each draft and press Approve. It sends from your own mailbox, with an unsubscribe link. Replies come to your normal inbox.',
  },
  {
    title: 'You get a daily report',
    text: 'Every evening at 8 PM IST you get a summary of new leads, drafts and sends. Agencies can run separate workspaces per client.',
  },
];

const SOON = [
  'Sending caps and mailbox rotation',
  'A reply inbox inside the app',
  'Follow-up sequences',
  'WhatsApp and LinkedIn assisted steps',
];

export function HowItWorksPage() {
  useDocumentMeta('/how-it-works');
  return (
    <MarketingLayout>
      <div className="hiw-page-bg">
        {/* Transparent dark-orange outline clip arts covering the entire page (above, below & around) */}
        <div className="hiw-clipart hiw-clipart-p1" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="70" cy="70" r="44" />
            <path d="M70 38v32l22 14" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p2" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M24 96V44a12 12 0 0 1 12-12h68a12 12 0 0 1 12 12v52a12 12 0 0 1-12 12H36a12 12 0 0 1-12-12z" />
            <path d="M44 62h52M44 80h34" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p3" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M30 104 62 72l18 18 32-44" />
            <path d="M92 46h20v20" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p4" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="24" y="34" width="92" height="72" rx="12" />
            <path d="m26 42 44 32 44-32" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p5" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M70 22 108 38v28c0 25-16 42-38 52-22-10-38-27-38-52V38l38-16z" />
            <path d="m53 70 12 12 22-22" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p6" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="52" cy="52" r="16" />
            <path d="M24 102c0-15 12-26 28-26s28 11 28 26" />
            <circle cx="96" cy="58" r="12" />
            <path d="M84 102c0-11 9-20 20-20s20 9 20 20" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p7" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="70" cy="70" r="42" />
            <circle cx="70" cy="70" r="22" />
            <path d="M70 18v12M70 110v12M18 70h12M110 70h12" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-p8" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M24 30h92l-34 44v34l-24 10V74L24 30z" />
          </svg>
        </div>

        <section className="lp-section mk-section mk-page-head hiw-hero">
        {/* Transparent white-outline clip art illustrations */}
        <div className="hiw-clipart hiw-clipart-tl" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="28" y="34" width="84" height="66" rx="16" />
            <path d="M70 16v18M46 100v14M94 100v14M16 62h12M112 62h12" />
            <circle cx="52" cy="64" r="7" />
            <circle cx="88" cy="64" r="7" />
            <path d="M54 83c5 5 27 5 32 0" />
            <circle cx="70" cy="12" r="4" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-tr" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 106h96M30 88l26-26 18 16 34-38" />
            <path d="M90 40h18v18" />
            <rect x="26" y="22" width="38" height="26" rx="6" />
            <path d="M34 32h22M34 39h14" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-bl" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="20" y="36" width="84" height="58" rx="10" />
            <path d="m22 42 40 28 40-28" />
            <circle cx="104" cy="96" r="20" />
            <path d="M104 86v11l7 4" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-br" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="54" cy="48" r="16" />
            <path d="M26 98c0-15 12-26 28-26s28 11 28 26" />
            <circle cx="96" cy="54" r="12" />
            <path d="M84 96c0-11 9-20 21-20s20 9 20 20" />
            <path d="m64 20 4 8 8 4-8 4-4 8-4-8-8-4 8-4z" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-ml" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="70" cy="70" r="46" />
            <circle cx="70" cy="70" r="28" />
            <circle cx="70" cy="70" r="10" />
            <path d="M70 16v14M70 110v14M16 70h14M110 70h14" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-mr" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="20" y="26" width="38" height="28" rx="6" />
            <rect x="82" y="26" width="38" height="28" rx="6" />
            <rect x="51" y="86" width="38" height="28" rx="6" />
            <path d="M58 40h24M39 54v16h62V54M70 70v16" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-tc" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M70 20 110 36v30c0 26-17 44-40 54-23-10-40-28-40-54V36l40-16z" />
            <path d="m52 70 12 12 24-24" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-bc" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="24" y="32" width="92" height="82" rx="12" />
            <path d="M24 56h92M48 20v22M92 20v22" />
            <path d="m52 82 12 12 24-24" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-blc" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M24 30h92l-34 44v34l-24 10V74L24 30z" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-brc" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M26 42a16 16 0 0 1 16-16h56a16 16 0 0 1 16 16v40a16 16 0 0 1-16 16H58l-22 18V98h6a16 16 0 0 1-16-16V42z" />
            <path d="M48 56h44M48 72h28" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-tm" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M70 22v16M70 102v16M22 70h16M102 70h16M36 36l11 11M93 93l11 11M104 36 93 47M47 93 36 104" />
            <circle cx="70" cy="70" r="22" />
          </svg>
        </div>
        <div className="hiw-clipart hiw-clipart-bm" aria-hidden="true">
          <svg viewBox="0 0 140 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="26" y="28" width="88" height="84" rx="12" />
            <path d="M46 54h48M46 72h48M46 90h30" />
          </svg>
        </div>

        <div className="hiw-hero-inner">
          <h1>
            Meet Your <span className="lp-accent">AI Agent.</span>
            <br />
            Let <span className="lp-accent">Automation</span> Drive Your Growth
          </h1>
          <p className="hiw-sub">
            Automate repetitive CRM tasks, streamline follow-ups, organize customer interactions, and keep your sales workflow moving with an intelligent AI assistant.
          </p>
          <p className="hiw-sub hiw-sub-secondary">
            Discover how our CRM simplifies your sales journey by organizing leads, managing customer relationships, tracking follow-ups, and monitoring every opportunity. Everything you need to turn potential customers into lasting business relationships, all in one place.
          </p>
          <div className="hiw-cta-center">
            <a className="hiw-crm-btn" href="/?signin=1">
              Access to CRM →
            </a>
          </div>

          <ol className="hiw-steps-grid">
            {STEPS.map((s, i) => (
              <li key={s.title} className="hiw-step-card">
                <span className="hiw-step-num" aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <h2 className="hiw-step-title">{s.title}</h2>
                  <p className="hiw-step-text">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lp-section mk-section">
        <div className="mk-card mk-soon">
          <h2 className="mk-h3">Coming soon</h2>
          <ul className="mk-list">
            {SOON.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p className="mk-fine">
            WarmPulse reads replies, sorts them and suggests an answer — but it never answers a prospect by itself. You approve every answer before it goes out.
          </p>
        </div>
      </section>

      <SampleAudit />
      <SafetyPromises />
      <DemoBooking />
      </div>
    </MarketingLayout>
  );
}
