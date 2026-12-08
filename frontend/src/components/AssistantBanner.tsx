import { useEffect, useState } from 'react';
import { getCurrentUser, sendChatMessage } from '../lib/api';
import { getMe } from '../lib/platform';
import { navigate } from '../lib/router';
import { IconChatbot, IconSend } from './icons';

/**
 * Compact orange welcome banner at the top of the dashboard home page
 * with an embedded Assistant chatbot prompt & quick reply preview.
 */
export function AssistantBanner({ waiting, leadCount }: { waiting: number; leadCount: number }) {
  const [name, setName] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string>('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([getMe().catch(() => null), getCurrentUser().catch(() => null)]).then(([me, user]) => {
      const raw = me?.username || user?.name || '';
      const clean = raw.includes('@') ? raw.split('@')[0] : raw;
      setName(clean);
    });
  }, []);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    if (!text || sending) return;
    setSending(true);
    setQuestion('');
    const res = await sendChatMessage(text);
    setSending(false);
    if (res.ok) {
      setAnswer(res.data.reply.text);
    } else {
      setAnswer(res.error || 'Could not reach Assistant right now.');
    }
  };

  return (
    <section className="dash-assistant-banner" aria-label="Assistant welcome banner">
      <div className="dash-assistant-copy">
        <div className="dash-assistant-head">
          <h2>Hello{name ? `, ${name}` : ''}!</h2>
          <span className="dash-assistant-pill">
            <IconChatbot size={14} />
            AI Assistant
          </span>
        </div>
        <p className="dash-assistant-sub">
          Today you have <strong>{waiting}</strong> {waiting === 1 ? 'draft' : 'drafts'} waiting for approval and{' '}
          <strong>{leadCount}</strong> {leadCount === 1 ? 'lead' : 'leads'} in your pipeline.
        </p>

        <form className="dash-assistant-form" onSubmit={(e) => void ask(e)}>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask Assistant anything (e.g. “Find new customers” or “What needs approval?”)…"
            aria-label="Ask Assistant"
            disabled={sending}
          />
          <button type="submit" className="dash-assistant-send" disabled={sending || !question.trim()}>
            <IconSend size={15} />
            <span>{sending ? 'Thinking…' : 'Ask'}</span>
          </button>
        </form>

        {answer && (
          <div className="dash-assistant-reply" role="status">
            <p>{answer}</p>
          </div>
        )}

        <button type="button" className="dash-assistant-more" onClick={() => navigate('assistant')}>
          Open full Assistant chat →
        </button>
      </div>

      <div className="dash-assistant-art" aria-hidden="true">
        <svg viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="64" y="108" width="64" height="34" rx="8" fill="#FFF7ED" />
          <path d="M50 96c8 10 22 14 38 14h16c10 0 18-6 20-16l6-28c2-10-6-18-16-18h-8c-8 0-16 6-18 14l-4 18-24-4-10 20Z" fill="#1F2937" />
          <path d="M98 48c10 0 22 6 24 20l4 24H96l-4-32c0-7 2-12 6-12Z" fill="#FDE047" />
          <circle cx="102" cy="28" r="13" fill="#FDBA74" />
          <path d="M90 25c0-9 8-15 16-14 7 1 11 6 11 13-4-2-9-3-14-1-4 1-8 3-13 2Z" fill="#1E1B4B" />
          <path d="M54 56 66 84h28" stroke="#0F766E" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M38 104 54 96l10 12-16 14-10-18Z" fill="#1F2937" />
          <rect x="24" y="18" width="46" height="28" rx="9" fill="#FFFFFF" fillOpacity="0.94" />
          <circle cx="38" cy="32" r="3" fill="#EA580C" />
          <circle cx="47" cy="32" r="3" fill="#F97316" />
          <circle cx="56" cy="32" r="3" fill="#FDBA74" />
        </svg>
      </div>
    </section>
  );
}
