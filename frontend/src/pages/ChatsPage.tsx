import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { PageHeader } from '../components/ui';
import { IconArrowLeft } from '../components/icons';
import {
  ApiError,
  errorMessage,
  getWhatsAppChatMessages,
  getWhatsAppChats,
  getWhatsAppStatus,
  replyWhatsAppChat,
} from '../lib/api';
import { fmtTime, timeAgo } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import type { WhatsAppChatMessage, WhatsAppChatSummary, WhatsAppStatus } from '../lib/types';

/**
 * CHATS — read and reply in the live WhatsApp chats of the phone linked on
 * the WhatsApp page. Two panes on desktop (list left, thread right); on a
 * phone the list is the whole view and opening a chat slides to the thread.
 * Replies send from that phone, so only owners and admins get in (the server
 * answers 403 for members) and it only works while the QR session is paired.
 */

type StatusGate =
  | { kind: 'ok'; data: WhatsAppStatus }
  | { kind: 'forbidden' }
  | { kind: 'error'; message: string };

/** epoch seconds from the server — anything that is not a number reads as "never". */
const epoch = (ts: unknown): number => (typeof ts === 'number' && Number.isFinite(ts) ? ts : 0);

const initialsOf = (name: string, chatId: string): string =>
  (name || chatId || '··').trim().slice(0, 2).toUpperCase();

export function ChatsPage() {
  /* ---- the phone behind the chats ---- */
  const [statusVersion, setStatusVersion] = useState(0);
  const status = useAsync<StatusGate>(async () => {
    try {
      return { kind: 'ok', data: await getWhatsAppStatus(true) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) return { kind: 'forbidden' };
      return { kind: 'error', message: errorMessage(e) };
    }
  }, [statusVersion]);

  const gate = status.data;
  const connected = gate?.kind === 'ok' && gate.data.reachable && gate.data.connected;

  /* ---- the chat list ---- */
  const [chatsVersion, setChatsVersion] = useState(0);
  const chats = useAsync<WhatsAppChatSummary[]>(
    () => (connected ? getWhatsAppChats() : Promise.resolve([])),
    [connected, chatsVersion],
  );
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = chats.data ?? [];
    if (!q) return list;
    return list.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.lastMessage?.text || '').toLowerCase().includes(q),
    );
  }, [chats.data, query]);

  /* ---- the open thread ---- */
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WhatsAppChatMessage[]>([]);
  const [pending, setPending] = useState<WhatsAppChatMessage[]>([]); // sent here, not yet seen from the server
  const [threadPhase, setThreadPhase] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [threadError, setThreadError] = useState('');
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [mobileThread, setMobileThread] = useState(false);

  const activeIdRef = useRef<string | null>(null);
  const pollBusy = useRef(false);
  const lastSendAt = useRef(0);
  const localSeq = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeChat = (chats.data ?? []).find((c) => c.chatId === activeId) ?? null;

  const loadThread = useCallback(async (chatId: string, poll: boolean) => {
    if (poll && pollBusy.current) return;
    pollBusy.current = true;
    const startedAt = Date.now();
    try {
      const data = await getWhatsAppChatMessages(chatId);
      if (activeIdRef.current !== chatId) return; // the person moved to another chat meanwhile
      setMessages(data.messages ?? []);
      setThreadPhase('ready');
      setThreadError('');
      // drop the optimistic copies the server now shows itself (a poll that
      // started BEFORE the send keeps them — its answer is older than the send)
      if (startedAt > lastSendAt.current) {
        setPending((p) => {
          if (!p.length) return p;
          const onServer = new Set((data.messages ?? []).filter((m) => m.fromMe).map((m) => m.text));
          return p.filter((m) => !onServer.has(m.text));
        });
      }
    } catch (e) {
      if (activeIdRef.current !== chatId) return;
      if (!poll) {
        // a failed poll keeps what is on screen and tries again on the next tick
        setThreadPhase('error');
        setThreadError(errorMessage(e));
      }
    } finally {
      pollBusy.current = false;
    }
  }, []);

  const openChat = (chatId: string) => {
    if (chatId !== activeId) setActiveId(chatId);
    setMobileThread(true);
  };

  const closeThread = () => setMobileThread(false);

  // initial load whenever another chat opens
  useEffect(() => {
    activeIdRef.current = activeId;
    if (!activeId) return;
    setMessages([]);
    setPending([]);
    setReply('');
    setThreadPhase('loading');
    void loadThread(activeId, false);
  }, [activeId, loadThread]);

  // refresh the open thread every 5 s while the phone is connected
  useEffect(() => {
    if (!activeId || !connected || threadPhase === 'error') return;
    const id = window.setInterval(() => void loadThread(activeId, true), 5000);
    return () => window.clearInterval(id);
  }, [activeId, connected, threadPhase, loadThread]);

  // a chat that opens shows its newest message first
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, pending, activeId, threadPhase]);

  const sendReply = async () => {
    const text = reply.trim();
    if (!text || !activeId || sending) return;
    setSending(true);
    const res = await replyWhatsAppChat(activeId, text);
    setSending(false);
    if (!res.ok) return toast.error(res.error);
    localSeq.current += 1;
    setPending((p) => [
      ...p,
      { id: `local-${localSeq.current}`, fromMe: true, sender: 'me', pushname: '', text, ts: Math.floor(Date.now() / 1000) },
    ]);
    lastSendAt.current = Date.now();
    setReply('');
    void chats.reload(); // this chat's last message just changed
  };

  /* ---- gates: loading · member · not connected · status failure ---- */
  if (status.loading && !status.data) {
    return (
      <div className="page chats-page">
        <PageHeader title="Chats" subtitle="Loading the WhatsApp chats…" />
        <Skeleton rows={7} height={44} />
      </div>
    );
  }

  if (gate?.kind === 'forbidden') {
    return (
      <div className="page chats-page">
        <PageHeader title="Chats" />
        <section className="panel">
          <EmptyState title="Only owners and admins can open the chats">
            The WhatsApp chats of the linked phone are private to the people who manage the workspace.
          </EmptyState>
        </section>
      </div>
    );
  }

  if (gate?.kind === 'error') {
    return (
      <div className="page chats-page">
        <PageHeader title="Chats" />
        <LoadError message={gate.message} onRetry={() => setStatusVersion((v) => v + 1)} />
      </div>
    );
  }

  if (gate?.kind === 'ok' && !connected) {
    return (
      <div className="page chats-page">
        <PageHeader
          title="Chats"
          subtitle="The WhatsApp chats of the phone linked on the WhatsApp page. Read and reply here — replies send from that phone."
        />
        <section className="panel">
          <EmptyState
            icon={<span aria-hidden>◍</span>}
            title={gate.data.reachable ? 'The phone is not paired yet' : 'The WhatsApp service is offline'}
            action={
              <button type="button" className="btn btn-primary" onClick={() => navigate('whatsapp', 'connection')}>
                Open the WhatsApp page
              </button>
            }
          >
            Pair your phone once by scanning the QR code on the WhatsApp page — then its chats show up here.
          </EmptyState>
        </section>
      </div>
    );
  }

  /* ---- the two panes ---- */
  const threadOpen = !!activeId;
  const shown: WhatsAppChatMessage[] = threadOpen ? [...messages, ...pending] : [];

  return (
    <div className="page chats-page">
      <PageHeader
        title="Chats"
        subtitle="The WhatsApp chats of the phone linked on the WhatsApp page. Read and reply here — replies send from that phone."
      />

      <div className={`chats-layout${mobileThread ? ' show-thread' : ''}`}>
        {/* ---- list pane ---- */}
        <div className="chats-list">
          <div className="chats-list-tools">
            <div className="chats-search" role="search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m20 20-4.4-4.4" />
              </svg>
              <input
                type="text"
                value={query}
                placeholder="Search chats…"
                aria-label="Search chats by name or last message"
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="icon-btn chats-refresh"
              onClick={() => setChatsVersion((v) => v + 1)}
              disabled={chats.loading}
              title="Refresh the chat list"
              aria-label="Refresh the chat list"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M20 12a8 8 0 1 1-2.34-5.66" />
                <path d="M20 4v4h-4" />
              </svg>
            </button>
          </div>

          {chats.loading && !chats.data ? (
            <Skeleton rows={6} height={44} />
          ) : chats.error ? (
            <LoadError message={chats.error} onRetry={() => setChatsVersion((v) => v + 1)} />
          ) : visible.length === 0 ? (
            <div className="chats-list-state">
              <EmptyState title={query.trim() ? 'No chats match your search' : 'No chats yet'}>
                {query.trim()
                  ? 'Try another word from the chat name or the last message.'
                  : 'Messages appear here once the phone syncs.'}
              </EmptyState>
            </div>
          ) : (
            <ul className="chats-rows">
              {visible.map((chat) => (
                <li key={chat.chatId}>
                  <button
                    type="button"
                    className={`chats-row${chat.chatId === activeId ? ' active' : ''}`}
                    onClick={() => openChat(chat.chatId)}
                    aria-current={chat.chatId === activeId ? 'true' : undefined}
                  >
                    <span className="avatar chats-avatar" aria-hidden>
                      {initialsOf(chat.name, chat.chatId)}
                    </span>
                    <span className="chats-row-main">
                      <span className="chats-row-top">
                        <strong className="chats-name">{chat.name || chat.chatId}</strong>
                        <small className="chats-time">{chat.ts > 0 ? timeAgo(chat.ts * 1000) : ''}</small>
                      </span>
                      <span className="chats-last">
                        {chat.lastMessage?.fromMe && <span className="chats-from-me" aria-hidden>You: </span>}
                        {chat.lastMessage?.text || 'No messages yet'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* ---- thread pane ---- */}
        <div className="chats-thread" aria-label="Chat thread" aria-hidden={!threadOpen}>
          {!threadOpen ? (
            <div className="chats-thread-empty">
              <EmptyState title="Pick a chat to read it">
                The conversation opens here — replying sends from the linked phone.
              </EmptyState>
            </div>
          ) : (
            <>
              <header className="chats-head">
                <button type="button" className="chats-back" onClick={closeThread} aria-label="Back to the chats">
                  <IconArrowLeft size={16} />
                </button>
                <span className="avatar chats-avatar" aria-hidden>
                  {initialsOf(activeChat?.name || '', activeId)}
                </span>
                <strong className="chats-head-name">{activeChat?.name || activeId}</strong>
              </header>

              <div className="chats-body" ref={scrollRef}>
                {threadPhase === 'loading' ? (
                  <Skeleton rows={4} height={36} />
                ) : threadPhase === 'error' ? (
                  <LoadError message={threadError} onRetry={() => activeId && void loadThread(activeId, false)} />
                ) : shown.length === 0 ? (
                  <div className="chats-thread-state">
                    <EmptyState title="No messages in this chat yet">Older messages show up here.</EmptyState>
                  </div>
                ) : (
                  shown.map((m) => (
                    <div key={m.id} className={`chats-msg${m.fromMe ? ' me' : ''}`}>
                      {!m.fromMe && (m.pushname || m.sender) && (
                        <span className="chats-sender">{m.pushname || m.sender}</span>
                      )}
                      <div className="chats-bubble">
                        <span className="chats-bubble-text">{m.text}</span>
                        <small className="chats-bubble-time">{m.ts > 0 ? fmtTime(m.ts * 1000) : ''}</small>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                className="chats-reply"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendReply();
                }}
              >
                <input
                  type="text"
                  value={reply}
                  placeholder="Write a message…"
                  aria-label="Write a WhatsApp message"
                  onChange={(e) => setReply(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={sending || !reply.trim()}>
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
