import { HowItWorks } from '../components/HowItWorks';
import { DemoBooking } from '../components/DemoBooking';
import { Lightfall } from '../components/Lightfall';
import { SpecularButton } from '../components/SpecularButton';
import { MarketingLayout } from '../marketing/MarketingLayout';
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

  return (
    <MarketingLayout onEnterDashboard={onEnterDashboard}>
      {/* ---------- HERO ---------- */}
      <section className="lp-hero">
        <Lightfall
          lightMode
          colors={['#f97316', '#fb923c', '#ea580c']}
          backgroundColor="#fff7ed"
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
            Spot the <span className="lp-accent">Gap.</span>
            <br />
            Win the <span className="lp-accent">Deal.</span>
          </h1>
          <p className="lp-hero-tagline">
            Keep every sender <span className="lp-accent">warm.</span> Land every <span className="lp-accent">send.</span>
          </p>
          <p className="lp-desc">
            WarmPulse warms every sender mailbox so your sends land in the inbox. Then it finds real businesses in the
            cities and industries you pick, reads each website, and writes a short audit of what it is missing. Then it
            drafts a cold email that points to those exact gaps — and waits for you to approve it.
          </p>
          <div className="lp-actions">
            <SpecularButton
              href="/?signup=1"
              size="lg"
              radius={999}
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
            <a className="lp-cta lp-cta-ghost" href="#contact">
              Book a Demo
            </a>
            <a className="lp-cta lp-cta-ghost" href="/pricing">
              See pricing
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

      {/* ---------- HOW IT WORKS (scroll-triggered carousel) ---------- */}
      <HowItWorks />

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
            <span className="mk-sample-tag">Lead automation</span>
            <h3>Targeted buyer discovery</h3>
            <ul className="mk-list">
              <li>Product-aware ICP matching from what you sell</li>
              <li>Automated website audit &amp; contact enrichment</li>
              <li>Duplicate &amp; competitor filtering built in</li>
            </ul>
          </article>
          <article id="sales-automation" className="mk-card mk-card-accent">
            <span className="mk-sample-tag">Sales automation</span>
            <h3>Inbox warmup &amp; sequences</h3>
            <ul className="mk-list">
              <li>Automated peer-inbox warmup &amp; spam rescue</li>
              <li>Multi-step cold outreach &amp; smart follow-ups</li>
              <li>Unified webmail &amp; reply classification</li>
            </ul>
          </article>
          <article id="process-automation" className="mk-card">
            <span className="mk-sample-tag">Process automation</span>
            <h3>Workflows &amp; approvals</h3>
            <ul className="mk-list">
              <li>Human-in-the-loop To Do &amp; WhatsApp approvals</li>
              <li>Scheduled autopilot runs &amp; daily digests</li>
              <li>CRM pipeline stages from Lead to Won</li>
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
          <h2>Built for modern revenue teams</h2>
          <p className="lp-section-sub">
            How agencies, B2B SaaS teams, and regional businesses run outbound on WarmPulse.
          </p>
        </div>
        <div className="mk-grid-3">
          <article className="mk-card">
            <h3>Agencies &amp; Studios</h3>
            <p>Find local businesses with outdated websites or weak SEO and pitch concrete improvements at scale.</p>
          </article>
          <article className="mk-card">
            <h3>B2B SaaS &amp; Services</h3>
            <p>Turn your product description into daily buyer searches, audited leads, and high-deliverability campaigns.</p>
          </article>
          <article className="mk-card">
            <h3>Sales &amp; Growth Ops</h3>
            <p>Keep every sender domain healthy with automated warmup while managing replies in one CRM.</p>
          </article>
        </div>

        <div id="testimonials" className="mk-grid-2 mk-gap-top">
          <figure className="mk-card mk-quote">
            <blockquote>
              “WarmPulse replaced three separate tools for us — inbox warmup, lead research, and cold email drafting now run from one clean CRM.”
            </blockquote>
            <figcaption>— Growth Lead, B2B SaaS Agency</figcaption>
          </figure>
          <figure className="mk-card mk-quote">
            <blockquote>
              “Having every draft cite a real gap on the prospect’s website doubled our reply rate while keeping our domain reputation at 99%.”
            </blockquote>
            <figcaption>— Founder, Digital Marketing Studio</figcaption>
          </figure>
        </div>
      </section>

      <Proof />
      <BuiltBy />

      {/* ---------- CONTACT / BOOK A DEMO ---------- */}
      <DemoBooking />
    </MarketingLayout>
  );
}
