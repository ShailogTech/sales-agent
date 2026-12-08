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

      <div className="dash-assistant-art">
        <button
          type="button"
          className="dash-assistant-bot-card"
          onClick={() => navigate('assistant')}
          aria-label="Open Assistant chatbot"
          title="Open Assistant chatbot"
        >
          <span className="dash-assistant-bot-icon" aria-hidden="true">
            <IconChatbot size={40} />
          </span>
          <strong>AI Assistant</strong>
          <small>Ask or run tasks →</small>
        </button>
      </div>
    </section>
  );
}
