import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DemoBooking } from '../components/DemoBooking';
import { MarketingLayout } from '../marketing/MarketingLayout';
import { SafetyPromises, SampleAudit } from '../marketing/TrustSections';
import { useDocumentMeta } from '../marketing/seo';

/** HOW IT WORKS — /how-it-works. Static, plain-language walk-through. */

const STEPS = [
  {
    num: '01',
    chapter: 'Chapter 01 · Warming the Engine',
    img: '/hiw-step-01.png',
    title: 'Get Ready to Connect',
    text: 'Before a single pitch leaves your outbox, your domain needs trust. Day by day on the calendar, WarmPulse steadily turns up the heat — building real sender reputation so your emails land in the primary inbox, never the spam folder.',
  },
  {
    num: '02',
    chapter: 'Chapter 02 · Aiming the Lens',
    img: '/hiw-step-02.png',
    title: 'Define Your Audience',
    text: 'Next, you hand the magnifying glass to WarmPulse. Tell it what you sell, which industries need it, and which cities or regions matter most — turning a noisy market into a sharp map of ideal buyers.',
  },
  {
    num: '03',
    chapter: 'Chapter 03 · Filtering the Noise',
    img: '/hiw-step-03.png',
    title: 'Find Your Next Customer',
    text: 'WarmPulse scans live web searches and Google Maps for real storefronts, then pours every result through an automatic filter — stripping out directories, aggregators, and competitors so only genuine prospects remain.',
  },
  {
    num: '04',
    chapter: 'Chapter 04 · Reading Between the Lines',
    img: '/hiw-step-04.png',
    title: 'Discover Business Opportunities',
    text: "Our AI agent visits each prospect's website like a sharp analyst — checking mobile experience, speed, Google visibility, contact paths, and content to score every business from 0–100 and pinpoint where you can help.",
  },
  {
    num: '05',
    chapter: 'Chapter 05 · Putting Names to Faces',
    img: '/hiw-step-05.png',
    title: 'Connect with the Right People',
    text: 'Every qualified company becomes a clean, verified contact card. WarmPulse pulls real email addresses and phone numbers directly from their website and Maps — with optional Apollo or Scalelist enrichment — without ever guessing.',
  },
  {
    num: '06',
    chapter: 'Chapter 06 · The Spark of Personalization',
    img: '/hiw-step-06.png',
    title: 'Make Every Message Personal',
    text: "Forget copy-paste templates. Guided by the exact gaps uncovered on their site, WarmPulse crafts a thoughtful, tailored first email that speaks directly to each business's real needs.",
  },
  {
    num: '07',
    chapter: 'Chapter 07 · You Hold the Final Say',
    img: '/hiw-step-07.png',
    title: 'Approve and Reach Out',
    text: 'Nothing goes out behind your back. Review each draft in one click, tweak any line you like, and hit Send — delivering straight from your connected mailbox with a clean unsubscribe link built in.',
  },
  {
    num: '08',
    chapter: 'Chapter 08 · Momentum Compounds',
    img: '/hiw-step-08.png',
    title: 'Track Progress. Drive Growth.',
    text: 'From one calm dashboard, watch new leads, drafts, sends, and replies turn into pipeline. Every evening at 8 PM IST your daily digest arrives — and agencies can run dedicated workspaces for every client.',
  },
];

const INCLUDED_NOW = [
  'Unified reply inbox & threaded webmail inside the app',
  'Multi-channel follow-up sequences (Email, WhatsApp, LinkedIn & Calls)',
  'Built-in OpenWA WhatsApp gateway & LinkedIn Lead Sync API',
  'Asterisk 22 + FreePBX 17, Exotel, Vobiz, Telnyx & Plivo calling + Twenty CRM sync',
];

export function HowItWorksPage() {
  useDocumentMeta('/how-it-works');
  const stepsWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stepsWrapRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      const rows = gsap.utils.toArray<HTMLElement>('.hiw-step-row', el);
      rows.forEach((row) => {
        const left = row.querySelector('.hiw-anim-left');
        const right = row.querySelector('.hiw-anim-right');
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: row,
            start: 'top 88%',
            end: 'bottom 10%',
            toggleActions: 'play reverse play reverse',
          },
        });
        if (left) {
          tl.fromTo(
            left,
            { x: -84, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.7, ease: 'power3.out' }
          );
        }
        if (right) {
          tl.fromTo(
            right,
            { x: 84, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.7, ease: 'power3.out' },
            '-=0.45'
          );
        }
      });
    }, el);

    return () => ctx.revert();
  }, []);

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
        </div>
      </section>

      <section className="lp-section mk-section hiw-steps-band" ref={stepsWrapRef} aria-label="Step by step workflow">
        <div className="hiw-story-head">
          <span className="mk-sample-tag">The Journey</span>
          <h2>From cold domain to booked conversations — eight chapters</h2>
        </div>
        <div className="hiw-steps-stack">
          {STEPS.map((step, i) => {
            const mediaLeft = i % 2 === 1;
            return (
              <div key={step.num} className={`hiw-step-row${mediaLeft ? ' hiw-step-row-reverse' : ''}`}>
                <article className={`hiw-step-card ${mediaLeft ? 'hiw-anim-right' : 'hiw-anim-left'}`}>
                  <div className="hiw-step-meta">
                    <span className="hiw-step-num" aria-hidden>
                      {step.num}
                    </span>
                    <span className="hiw-chapter">{step.chapter}</span>
                  </div>
                  <div>
                    <h3 className="hiw-step-title">{step.title}</h3>
                    <p className="hiw-step-text">{step.text}</p>
                  </div>
                </article>
                <div className={`hiw-step-art ${mediaLeft ? 'hiw-anim-left' : 'hiw-anim-right'}`}>
                  <img src={step.img} alt={step.title} loading="lazy" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="lp-section mk-section">
        <div className="mk-card mk-soon">
          <h2 className="mk-h3">Also included out of the box</h2>
          <ul className="mk-list">
            {INCLUDED_NOW.map((s) => (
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
