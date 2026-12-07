import { useEffect, useState } from 'react';
import { DemoBooking } from '../components/DemoBooking';
import { Lightfall } from '../components/Lightfall';
import { SpecularButton } from '../components/SpecularButton';
import { MarketingLayout } from '../marketing/MarketingLayout';
import {
  TIERS,
  detectCurrency,
  formatMoney,
  setSavedCurrency,
  signupHref,
  type Currency,
  type Interval,
} from '../marketing/pricing';
import { BuiltBy, Proof, SafetyPromises, SampleAudit } from '../marketing/TrustSections';
import { useDocumentMeta } from '../marketing/seo';

/**
 * LANDING PAGE — public marketing site shown before entering the workspace.
 * Front-end only: no API calls, no backend changes. "Sign in" hands control
 * back to App.tsx (onEnterDashboard), which runs the existing auth flow.
 * Prerendered to dist/index.html at build time (scripts/prerender.mjs), so
 * everything here must render without `window` during the first render.
 *
 * Theme: violet & white (reuses the app's CSS variables).
 */
export function LandingPage({ onEnterDashboard }: { onEnterDashboard?: () => void }) {
  useDocumentMeta('/');
  const [currency, setCurrency] = useState<Currency>('INR');
  const [interval, setInterval_] = useState<Interval>('month');

  useEffect(() => {
    setCurrency(detectCurrency());
  }, []);

  const chooseCurrency = (c: Currency) => {
    setCurrency(c);
    setSavedCurrency(c);
  };

  return (
    <MarketingLayout onEnterDashboard={onEnterDashboard}>
      <div className="lp-home">
      {/* ---------- HERO ---------- */}
      <section className="lp-hero">
        <Lightfall
          lightMode
          colors={['#f97316', '#fb923c', '#ea580c']}
          backgroundColor="#ffffff"
          backgroundGlow={0}
          speed={0.3}
          streakCount={4}
          streakWidth={1.05}
          twinkle={0.35}
          headGlow={0.65}
          bloom={0.42}
          opacity={0.7}
          mouseInteraction
          holdToWarp
          intro
          className="lp-lightfall"
        />
        <div className="lp-hero-copy">
          <h1 className="lp-hero-line">
            Find the <span className="lp-accent">Lead.</span>
            <br />
            Know the <span className="lp-accent">Need.</span>
            <br />
            Win the <span className="lp-accent">Deal.</span>
          </h1>
          <p className="lp-desc">
            A smarter way to manage leads, track customer interactions, and organize your sales journey. Keep everything
            connected in one place and turn customer relationships into business growth.
          </p>
          <div className="lp-actions">
            <SpecularButton
              href="/?signup=1"
              size="lg"
              radius={6}
              tint="#f97316"
              tintOpacity={0.9}
              blur={16}
              textColor="#ffffff"
              lineColor="#ffffff"
              baseColor="#fb923c"
              intensity={1.15}
              idleIntensity={0.45}
              autoAnimate
            >
              Get Started
            </SpecularButton>
            <a className="lp-cta lp-cta-ghost lp-cta-rect" href="#contact">
              Book a Demo
            </a>
          </div>
          <p className="lp-trust">
            For agencies, freelancers and sales teams · India metros first, any city worldwide.
          </p>
        </div>

        <div className="lp-hero-media">
          <video
            className="lp-hero-video"
            src="/hero-animation.mp4"
            poster="/warmpulse-logo.svg"
            preload="metadata"
            autoPlay
            loop
            muted
            playsInline
            aria-label="Animation of WarmPulse warming mailboxes, finding leads and drafting emails"
          />
        </div>
      </section>

      {/* ---------- AI AGENTS (Zoho CRM-style autonomous suite) ---------- */}
      <section id="ai-agents" className="lp-section mk-section lp-zoho-band">
        <div className="lp-section-head">
          <span className="mk-sample-tag">AI Agents</span>
          <h2>Autonomous AI agents built into your sales CRM</h2>
          <p className="lp-section-sub">
            Like Zoho CRM’s Zia — but purpose-built to find buyers, audit their websites, write outreach, and handle replies.
          </p>
        </div>
        <div className="mk-grid-4">
          <article className="mk-card mk-card-accent">
            <span className="mk-check">1</span>
            <h3>Search Agent</h3>
            <p>Discovers real operating businesses matched to what you sell across target cities and countries.</p>
          </article>
          <article className="mk-card">
            <span className="mk-check">2</span>
            <h3>Profile Agent</h3>
            <p>Audits every prospect’s website, spots missing gaps, and filters out peer competitors automatically.</p>
          </article>
          <article className="mk-card">
            <span className="mk-check">3</span>
            <h3>Copywrite Agent</h3>
            <p>Drafts personalized cold emails citing each buyer’s exact website gaps — queued for your approval.</p>
          </article>
          <article className="mk-card">
            <span className="mk-check">4</span>
            <h3>Responder Agent</h3>
            <p>Classifies incoming replies, drafts follow-ups, and flags hot leads ready for a call.</p>
          </article>
        </div>
      </section>

      {/* ---------- FEATURES (Lead · Sales · Process Automation) ---------- */}
      <section id="features" className="lp-section mk-section">
        <div className="lp-section-head">
          <span className="mk-sample-tag">Features</span>
          <h2>Complete CRM &amp; outbound automation</h2>
          <p className="lp-section-sub">
            Everything you need to capture, warm, and convert B2B leads from one clean workspace.
          </p>
        </div>
        <div className="mk-grid-3">
          <article id="lead-automation" className="mk-card">
            <span className="mk-sample-tag">Find Customers</span>
            <h3>Targeted buyer discovery</h3>
            <ul className="mk-list">
              <li>Product-aware ICP matching from what you sell</li>
              <li>Automated website audit &amp; contact enrichment</li>
              <li>Duplicate &amp; competitor filtering built in</li>
            </ul>
          </article>
          <article id="sales-automation" className="mk-card mk-card-accent">
            <span className="mk-sample-tag">Reach Out</span>
            <h3>Follow-ups, WhatsApp &amp; calls</h3>
            <ul className="mk-list">
              <li>Automated peer-inbox warmup &amp; spam rescue</li>
              <li>Multi-step email, WhatsApp &amp; Asterisk/FreePBX calls</li>
              <li>LinkedIn Lead Sync &amp; Twenty CRM integration</li>
            </ul>
          </article>
          <article id="process-automation" className="mk-card">
            <span className="mk-sample-tag">Replies &amp; Rules</span>
            <h3>Conversations, alerts &amp; rules</h3>
            <ul className="mk-list">
              <li>Unified customer timeline across email, WhatsApp &amp; calls</li>
              <li>Automatic if-this-then-that triggers &amp; instant alerts</li>
              <li>CRM pipeline stages from first reply to Won</li>
            </ul>
          </article>
        </div>
      </section>

      <SampleAudit />
      <SafetyPromises />

      {/* ---------- CUSTOMERS (Use Cases & Testimonials) ---------- */}
      <section id="customers" className="lp-section mk-section lp-zoho-band">
        <div id="use-cases" className="lp-section-head">
          <span className="mk-sample-tag">Customers · Use cases</span>
          <h2>How teams turn WarmPulse into pipeline</h2>
          <p className="lp-section-sub">
            Real-world outbound workflows from agencies, B2B SaaS teams, and regional service businesses.
          </p>
        </div>
        <div className="mk-grid-3">
          <article className="mk-card">
            <span className="mk-sample-tag">Web &amp; Digital Agencies</span>
            <h3>BrightPixel Studio · Bengaluru</h3>
            <p>
              Swept 420 dental and dermatology clinics across South India, flagged missing mobile booking and slow pages, and booked 19 discovery calls in 3 weeks.
            </p>
            <p className="mk-muted mk-gap-top">420 leads audited · 19 calls booked</p>
          </article>
          <article className="mk-card mk-card-accent">
            <span className="mk-sample-tag">B2B SaaS &amp; Fintech</span>
            <h3>FinLedger Cloud · Mumbai</h3>
            <p>
              Described their automated GST &amp; payroll software once; WarmPulse targeted logistics and manufacturing firms while warming 4 sender inboxes to 98% placement.
            </p>
            <p className="mk-muted mk-gap-top">98% inbox placement · 3.4× reply lift</p>
          </article>
          <article className="mk-card">
            <span className="mk-sample-tag">Commercial Services</span>
            <h3>SunGrid Solar · Pune</h3>
            <p>
              Targeted cold-storage warehouses and textile plants across Maharashtra, pulled verified owner contacts, and queued tailored audits for one-click approval.
            </p>
            <p className="mk-muted mk-gap-top">68% open rate · 12 qualified RFQs</p>
          </article>
        </div>

        <div id="testimonials" className="lp-section-head mk-gap-top">
          <span className="mk-sample-tag">Testimonials</span>
          <h2>What customers say</h2>
        </div>
        <div className="mk-grid-3">
          <figure className="mk-card mk-quote">
            <blockquote>
              “WarmPulse replaced three separate tools for us — inbox warmup, lead research, and personalized cold email drafting now run from one clean CRM.”
            </blockquote>
            <figcaption>— Rohan Mehta, Founder at BrightPixel Studio</figcaption>
          </figure>
          <figure className="mk-card mk-quote">
            <blockquote>
              “We typed what we sell in onboarding and WarmPulse immediately started finding logistics and manufacturing buyers with verified contact details.”
            </blockquote>
            <figcaption>— Ananya Iyer, Head of Growth at FinLedger Cloud</figcaption>
          </figure>
          <figure className="mk-card mk-quote">
            <blockquote>
              “Having every draft cite a real gap on the prospect’s website doubled our reply rate while keeping our domain reputation at 99%.”
            </blockquote>
            <figcaption>— Vikram Nair, Director at SunGrid Solar</figcaption>
          </figure>
        </div>
      </section>

      <Proof />
      <BuiltBy />

      {/* ---------- PRICING PREVIEW + CURRENCY FORMAT ---------- */}
      <section id="home-pricing" className="lp-section mk-section">
        <div className="lp-section-head">
          <span className="mk-sample-tag">Pricing &amp; Formats</span>
          <h2>Simple plans in your currency</h2>
          <p className="lp-section-sub">
            Switch between Indian (INR ₹) and US/Global (USD $) formatting, or compare monthly and yearly plans.
          </p>
        </div>

        <div className="mk-toggles">
          <div className="mk-toggle" role="group" aria-label="Currency format">
            <button
              type="button"
              aria-pressed={currency === 'INR'}
              onClick={() => chooseCurrency('INR')}
            >
              INR ₹ <em>India</em>
            </button>
            <button
              type="button"
              aria-pressed={currency === 'USD'}
              onClick={() => chooseCurrency('USD')}
            >
              USD $ <em>Global</em>
            </button>
          </div>
          <div className="mk-toggle" role="group" aria-label="Billing interval">
            <button
              type="button"
              aria-pressed={interval === 'month'}
              onClick={() => setInterval_('month')}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={interval === 'year'}
              onClick={() => setInterval_('year')}
            >
              Yearly <em>2 months free</em>
            </button>
          </div>
        </div>

        <div className="mk-grid-3 mk-gap-top">
          {TIERS.map((t) => {
            const yearly = interval === 'year';
            const amount = currency === 'INR' ? (yearly ? t.inrYear : t.inr) : yearly ? t.usdYear : t.usd;
            return (
              <article key={t.id} className={`mk-card ${t.popular ? 'mk-card-accent' : ''}`}>
                {t.popular && <span className="mk-sample-tag">Most popular</span>}
                <h3>{t.name}</h3>
                <p>{t.blurb}</p>
                <div className="mk-price">
                  <strong>{formatMoney(amount, currency)}</strong>
                  <span>/ {yearly ? 'year' : 'month'}</span>
                </div>
                <ul className="mk-list">
                  {t.features.slice(0, 4).map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <div className="mk-gap-top">
                  <a className="lp-cta lp-cta-solid" href={signupHref(t.id, interval)}>
                    Start {t.name} →
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* ---------- CONTACT / BOOK A DEMO ---------- */}
      <DemoBooking />
      </div>
    </MarketingLayout>
  );
}
