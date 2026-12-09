import { getCurrentUser } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';

/**
 * The orange welcome banner at the top of the dashboard home (reference
 * style): greets the person by account username, one live sentence about
 * new leads and waiting drafts, a Read more link, and the assistant
 * illustration on the right. The AI chat sits in the card beside it.
 */
export function HomeBanner({ leadCount, draftCount, countsReady }: { leadCount: number; draftCount: number; countsReady: boolean }) {
  const user = useAsync(getCurrentUser);
  const firstName = (user.data?.name ?? '').trim();

  return (
    <section className="home-banner" aria-label="Welcome">
      <div className="home-banner-text">
        <h2 className="home-banner-hello">{firstName ? `Hello ${firstName}!` : 'Hello!'}</h2>
        {countsReady && (
          <p className="home-banner-line">
            Today you have {fmtNumber(leadCount)} new {leadCount === 1 ? 'lead' : 'leads'}.
            {draftCount > 0
              ? ` Also ${fmtNumber(draftCount)} ${draftCount === 1 ? 'draft is' : 'drafts are'} waiting for your approval.`
              : ' Nothing is waiting for your approval.'}
          </p>
        )}
        <button type="button" className="home-banner-more" onClick={() => navigate('activity')}>
          Read more
        </button>
      </div>

      {/* the assistant illustration, reference-style, decorative only */}
      <svg className="home-banner-art" viewBox="0 0 140 110" aria-hidden focusable="false">
        <line x1="70" y1="26" x2="70" y2="14" stroke="rgba(255,255,255,0.85)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="70" cy="10" r="4.5" fill="rgba(255,255,255,0.85)" />
        <rect x="34" y="26" width="72" height="52" rx="15" fill="rgba(255,255,255,0.94)" />
        <circle cx="55" cy="50" r="5.5" fill="#ea580c" />
        <circle cx="85" cy="50" r="5.5" fill="#ea580c" />
        <path d="M58 62 q12 8 24 0" stroke="#ea580c" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <path d="M22 38 l6 0 M25 35 l0 6" stroke="rgba(255,255,255,0.75)" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M116 72 l8 0 M120 68 l0 8" stroke="rgba(255,255,255,0.65)" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="116" cy="24" r="3" fill="rgba(255,255,255,0.55)" />
        <circle cx="24" cy="82" r="2.5" fill="rgba(255,255,255,0.5)" />
      </svg>
    </section>
  );
}
