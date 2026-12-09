import { useState } from 'react';
import { sendChatMessage } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { navigate } from '../lib/router';
import { useWorkspaceStatus } from '../lib/status';

/** Chat with the AI, inline: ask here, the reply previews right in the card. */
function AskCard() {
  const [input, setInput] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);

  const ask = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || thinking) return;
    setInput('');
    setThinking(true);
    setReply(null);
    const res = await sendChatMessage(message);
    setThinking(false);
    if (!res.ok) {
      setReply(res.error);
      return;
    }
    setReply(res.data.reply.text);
    setPending(res.data.pendingAction);
  };

  return (
    <section className="panel home-side-card" aria-label="Chat with AI">
      <h2 className="section-title">Chat with AI</h2>
      <form
        className="home-side-ask"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={thinking ? 'Your assistant is thinking…' : 'Ask about your leads…'}
          aria-label="Chat with AI"
          autoComplete="off"
          disabled={thinking}
        />
        <button type="submit" disabled={!input.trim() || thinking}>
          {thinking ? '…' : 'Ask'}
        </button>
      </form>
      {(thinking || reply) && (
        <p className={`home-side-reply${thinking ? ' is-thinking' : ''}`} role="status">
          {!thinking && reply}
          {reply && pending && (
            <span className="home-side-confirm">
              {pending}
              <button type="button" onClick={() => void ask('yes')}>Yes</button>
              <button type="button" onClick={() => void ask('no')}>No</button>
            </span>
          )}
        </p>
      )}
    </section>
  );
}

/** Live counts card: what in the workspace needs this person right now. */
function NeedsYouCard() {
  const { outreach } = useWorkspaceStatus();
  const drafts = outreach?.drafts ?? 0;
  const replies = outreach?.repliesNeedingAttention ?? 0;

  return (
    <section className="panel home-side-card" aria-label="Needs you">
      <h2 className="section-title">Needs you</h2>
      <div className="home-side-counts">
        <button type="button" onClick={() => navigate('approvals')}>
          <strong>{fmtNumber(drafts)}</strong>
          <span>{drafts === 1 ? 'draft' : 'drafts'} to approve</span>
        </button>
        <button type="button" onClick={() => navigate('replies')}>
          <strong>{fmtNumber(replies)}</strong>
          <span>{replies === 1 ? 'reply' : 'replies'} to read</span>
        </button>
      </div>
    </section>
  );
}

/** The cards that fill the space beside the orange banner. */
export function HomeSideCards() {
  return (
    <div className="home-side-col">
      <AskCard />
      <NeedsYouCard />
    </div>
  );
}
