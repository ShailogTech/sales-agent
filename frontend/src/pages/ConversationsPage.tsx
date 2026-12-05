import { useEffect, useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader } from '../components/ui';
import { getConversationDetail, getConversations, postConversationEntry } from '../lib/api';
import { fmtDateTime, fmtNumber, timeAgo } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { useRoute } from '../lib/router';

export function ConversationsPage() {
  const { sub } = useRoute();
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(
    sub && Number(sub) ? Number(sub) : null,
  );
  const [version, setVersion] = useState(0);

  const [composeChannel, setComposeChannel] = useState<'note' | 'email' | 'whatsapp'>('note');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sending, setSending] = useState(false);

  const threads = useAsync(
    () => getConversations(search, channelFilter),
    [search, channelFilter, version],
  );

  useEffect(() => {
    if (sub && Number(sub)) {
      setSelectedLeadId(Number(sub));
      return;
    }
    if (!selectedLeadId && threads.data?.length) {
      setSelectedLeadId(threads.data[0].leadId);
    }
  }, [sub, threads.data, selectedLeadId]);

  const detail = useAsync(
    () =>
      selectedLeadId
        ? getConversationDetail(selectedLeadId)
        : Promise.resolve(null),
    [selectedLeadId, version],
  );

  const handleCompose = async () => {
    if (!selectedLeadId) return;
    if (!composeBody.trim()) return toast.error('Write a message or note first.');
    setSending(true);
    const res = await postConversationEntry(selectedLeadId, {
      channel: composeChannel,
      subject: composeSubject.trim() || undefined,
      body: composeBody.trim(),
      approveNow: false,
      markDone: true,
    });
    setSending(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(
      composeChannel === 'note'
        ? 'Note logged to conversation.'
        : composeChannel === 'email'
          ? 'Email draft added to Approvals queue.'
          : 'WhatsApp draft added to WhatsApp queue.',
    );
    setComposeBody('');
    setComposeSubject('');
    setVersion((v) => v + 1);
  };

  return (
    <div className="page">
      <PageHeader
        title="Unified Conversations"
        subtitle="Every touchpoint with each company—outbound emails, prospect replies, OpenWA WhatsApp messages, and logged notes—in one chronological timeline."
      />

      <div className="crm-conv-layout">
        {/* Left Thread Rail */}
        <aside className="panel crm-conv-rail">
          <input
            type="search"
            placeholder="Search company, email, phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ marginBottom: 10 }}
          />
          <div className="crm-filter-pills" style={{ marginBottom: 12 }}>
            {(
              [
                ['', 'All'],
                ['email', 'Email'],
                ['whatsapp', 'WhatsApp'],
                ['tasks', 'Tasks'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`btn btn-sm${channelFilter === k ? ' btn-primary' : ' btn-ghost'}`}
                onClick={() => setChannelFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {threads.loading && !threads.data ? (
            <Skeleton rows={5} height={58} />
          ) : threads.error ? (
            <LoadError message={threads.error} onRetry={threads.reload} />
          ) : !threads.data?.length ? (
            <EmptyState title="No conversations yet">
              Threads appear automatically once an email draft, reply, WhatsApp message, or task is created for a lead.
            </EmptyState>
          ) : (
            <div className="crm-thread-list">
              {threads.data.map((t) => (
                <button
                  key={t.leadId}
                  type="button"
                  className={`crm-select-card${selectedLeadId === t.leadId ? ' is-selected' : ''}`}
                  onClick={() => setSelectedLeadId(t.leadId)}
                >
                  <div className="crm-card-row">
                    <strong>{t.company}</strong>
                    {t.lastActivityAt && (
                      <small className="muted" style={{ marginLeft: 'auto' }}>
                        {timeAgo(t.lastActivityAt)}
                      </small>
                    )}
                  </div>
                  <div className="crm-thread-badges">
                    {t.counts.emails + t.counts.replies > 0 && (
                      <span>{fmtNumber(t.counts.emails + t.counts.replies)} mail</span>
                    )}
                    {t.counts.whatsapp > 0 && (
                      <span>{fmtNumber(t.counts.whatsapp)} WA</span>
                    )}
                    {t.counts.tasks > 0 && (
                      <span>{fmtNumber(t.counts.tasks)} tasks</span>
                    )}
                    {t.dealStage && <span className="deal-pill">{t.dealStage}</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Right Chronological Thread */}
        <section className="panel crm-conv-main">
          {!selectedLeadId ? (
            <EmptyState title="Select a company on the left">
              Pick any conversation thread to inspect its full multi-channel history.
            </EmptyState>
          ) : detail.loading && !detail.data ? (
            <Skeleton rows={4} height={72} />
          ) : detail.error ? (
            <LoadError message={detail.error} onRetry={detail.reload} />
          ) : !detail.data ? (
            <EmptyState title="Conversation unavailable">Select another lead thread.</EmptyState>
          ) : (
            <>
              <header className="crm-conv-head">
                <div>
                  <div className="crm-card-row">
                    <h3 style={{ margin: 0 }}>{detail.data.lead.company}</h3>
                    <Chip tone="accent">Score {fmtNumber(detail.data.lead.score)}</Chip>
                    {detail.data.lead.dealStage && (
                      <Chip tone="success">{detail.data.lead.dealStage}</Chip>
                    )}
                  </div>
                  <small className="muted">
                    {[
                      detail.data.lead.contactEmail,
                      detail.data.lead.contactPhone,
                      detail.data.lead.website,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              </header>

              <div className="crm-timeline-stream">
                {detail.data.events.map((ev) => (
                  <article
                    key={ev.id}
                    className={`crm-bubble dir-${ev.direction} ch-${ev.channel}`}
                  >
                    <div className="crm-bubble-meta">
                      <strong>{ev.title}</strong>
                      <Chip
                        tone={
                          ev.direction === 'inbound'
                            ? 'success'
                            : ev.channel === 'whatsapp'
                              ? 'accent'
                              : 'neutral'
                        }
                      >
                        {ev.channel} · {ev.status}
                      </Chip>
                      {ev.timestamp && (
                        <small className="muted" style={{ marginLeft: 'auto' }}>
                          {fmtDateTime(ev.timestamp)}
                        </small>
                      )}
                    </div>
                    {ev.body && <p className="crm-bubble-body">{ev.body}</p>}
                  </article>
                ))}
              </div>

              <div className="crm-conv-composer">
                <div className="crm-filter-pills" style={{ marginBottom: 10 }}>
                  {(
                    [
                      ['note', 'Log note'],
                      ['email', 'Draft email'],
                      ['whatsapp', 'Draft WhatsApp'],
                    ] as const
                  ).map(([ch, label]) => (
                    <button
                      key={ch}
                      type="button"
                      className={`btn btn-sm${composeChannel === ch ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() => setComposeChannel(ch)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {composeChannel === 'email' && (
                  <Field label="Email subject">
                    <input
                      type="text"
                      placeholder={`Following up with ${detail.data.lead.company}`}
                      value={composeSubject}
                      onChange={(e) => setComposeSubject(e.target.value)}
                    />
                  </Field>
                )}

                <textarea
                  rows={3}
                  placeholder={
                    composeChannel === 'note'
                      ? 'Add an internal call summary or timeline note…'
                      : composeChannel === 'email'
                        ? 'Write an email draft (goes to Approvals)…'
                        : 'Write a WhatsApp draft (goes to WhatsApp approval queue)…'
                  }
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                />
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={sending}
                    onClick={() => void handleCompose()}
                  >
                    {sending
                      ? 'Saving…'
                      : composeChannel === 'note'
                        ? 'Save note to timeline'
                        : 'Create draft'}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
