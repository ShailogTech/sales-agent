import { getCurrentUser } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';

/**
 * Compact rounded orange welcome banner at the top of the dashboard home
 * matching the reference layout: bold greeting, two concise live-status
 * sentences, underlined Read more link, and an illustrated person working
 * on a laptop on the right.
 */
export function HomeBanner({ leadCount, draftCount, countsReady }: { leadCount: number; draftCount: number; countsReady: boolean }) {
  const user = useAsync(getCurrentUser);
  const rawName = (user.data?.name ?? '').trim();
  const displayName = rawName.includes('@') ? rawName.split('@')[0] : rawName;

  return (
    <section className="home-banner" aria-label="Welcome">
      <div className="home-banner-text">
        <h2 className="home-banner-hello">{displayName ? `Hello ${displayName}!` : 'Hello!'}</h2>
        {countsReady ? (
          <p className="home-banner-line">
            Today you have {fmtNumber(leadCount)} new {leadCount === 1 ? 'lead' : 'leads'} in your pipeline.
            <br />
            {draftCount > 0
              ? `Also ${fmtNumber(draftCount)} ${draftCount === 1 ? 'draft is' : 'drafts are'} waiting for your approval.`
              : 'All email drafts are reviewed and up to date.'}
          </p>
        ) : (
          <p className="home-banner-line">
            Your outbound pipeline, warmup network, and AI assistant are ready.
          </p>
        )}
        <button type="button" className="home-banner-more" onClick={() => navigate('activity')}>
          Read more
        </button>
      </div>

      {/* Reference-style vector character seated on a cream stool with a laptop */}
      <svg className="home-banner-art" viewBox="0 0 210 185" aria-hidden="true" focusable="false">
        {/* Cream ottoman / stool */}
        <rect x="122" y="128" width="68" height="46" rx="8" fill="#FEF3C7" />
        <rect x="122" y="164" width="68" height="10" rx="4" fill="#FDE68A" />
        {/* Back leg & shoe */}
        <path d="M126 118 L92 142 L100 152 L138 130 Z" fill="#111827" />
        <path d="M84 142 L98 156 L86 164 L74 148 Z" fill="#FFFBEB" />
        {/* Front leg & shoe */}
        <path d="M138 112 L130 164 L144 166 L154 116 Z" fill="#1E293B" />
        <path d="M124 164 L146 164 L148 174 L120 174 Z" fill="#FFFFFF" />
        {/* Navy trousers seat */}
        <path d="M126 102 Q156 96 176 108 Q182 124 164 130 L122 126 Q116 112 126 102 Z" fill="#1E293B" />
        {/* Yellow shirt torso */}
        <path d="M148 52 Q174 52 180 78 L178 106 L142 104 L140 72 Z" fill="#FDE047" />
        {/* Left arm reaching toward laptop */}
        <path d="M148 62 L124 84 L132 92 L154 74 Z" fill="#FDBA74" />
        {/* Right arm typing */}
        <path d="M162 64 L146 92 L130 92 L132 100 L154 100 L170 72 Z" fill="#FED7AA" />
        {/* Laptop */}
        <path d="M100 66 L116 96 L146 96 L146 100 L112 100 L94 68 Z" fill="#0D9488" />
        {/* Neck & head */}
        <rect x="150" y="38" width="10" height="16" rx="4" fill="#FDBA74" />
        <circle cx="154" cy="28" r="16" fill="#FDBA74" />
        {/* Navy hair */}
        <path d="M138 26 C138 12, 168 8, 172 24 C174 32, 170 40, 164 42 C164 34, 158 26, 146 26 C142 26, 140 27, 138 26 Z" fill="#1E1B4B" />
        <circle cx="171" cy="29" r="5" fill="#1E1B4B" />
      </svg>
    </section>
  );
}
