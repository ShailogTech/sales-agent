import { useState } from 'react';
import { AnimatedList } from '../components/AnimatedList';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader } from '../components/ui';
import { createTask, deleteTask, getLeads, getTasks, patchTask, updateTask } from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import type { OutreachTask, TaskChannel, TaskPriority } from '../lib/types';

const LABEL: Record<TaskChannel, { title: string; open: string }> = {
  linkedin: { title: 'LinkedIn note', open: 'Find on LinkedIn' },
  call: { title: 'Phone call', open: 'Call number' },
  whatsapp: { title: 'WhatsApp link', open: 'Open in WhatsApp' },
  note: { title: 'General task', open: 'Open link' },
};

const PRIORITY_TONE: Record<TaskPriority, 'neutral' | 'accent' | 'warn'> = {
  low: 'neutral',
  medium: 'accent',
  high: 'warn',
};

/** TASKS — assisted outreach & manual CRM tasks (LinkedIn notes, calls, WhatsApp links, follow-ups). */
export function TasksPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [version, setVersion] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'open' | 'due_today' | 'done' | 'skipped' | 'all'>('open');
  const [channelFilter, setChannelFilter] = useState<string>('');
  const [showCreate, setShowCreate] = useState(false);

  const [newLeadId, setNewLeadId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newChannel, setNewChannel] = useState<TaskChannel>('linkedin');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [newMessage, setNewMessage] = useState('');
  const [newDue, setNewDue] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const loaded = useAsync(
    () => getTasks(statusFilter, channelFilter || undefined),
    [version, statusFilter, channelFilter],
  );
  const leads = useAsync(() => getLeads(), []);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied to clipboard.');
    } catch {
      toast.error('Could not copy — select the text manually.');
    }
  };

  const act = async (t: OutreachTask, action: 'done' | 'skip' | 'reopen') => {
    const res = await updateTask(t.id, action);
    if (!res.ok) return toast.error(res.error);
    setVersion((v) => v + 1);
  };

  const handleCreate = async () => {
    if (!newTitle.trim() && !newMessage.trim()) {
      toast.error('Enter a task title or message.');
      return;
    }
    setCreating(true);
    const res = await createTask({
      leadId: newLeadId ? Number(newLeadId) : null,
      title: newTitle.trim(),
      channel: newChannel,
      priority: newPriority,
      message: newMessage.trim(),
      dueAt: newDue || undefined,
    });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Task added.');
    setNewTitle('');
    setNewMessage('');
    setNewLeadId('');
    setNewDue('');
    setShowCreate(false);
    setVersion((v) => v + 1);
  };

  const saveNote = async (t: OutreachTask) => {
    const res = await patchTask(t.id, { notes: noteDraft });
    if (!res.ok) return toast.error(res.error);
    toast.success('Task notes saved.');
    setEditingNoteId(null);
    setVersion((v) => v + 1);
  };

  const remove = async (t: OutreachTask) => {
    if (!window.confirm('Delete this task permanently?')) return;
    const res = await deleteTask(t.id);
    if (!res.ok) return toast.error(res.error);
    setVersion((v) => v + 1);
  };

  const panel = (
    <section className="panel">
      <div className="crm-toolbar-row">
        <div className="crm-filter-pills">
          {(
            [
              ['open', 'Open'],
              ['due_today', 'Due now'],
              ['done', 'Completed'],
              ['skipped', 'Skipped'],
              ['all', 'All'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm${statusFilter === key ? ' btn-primary' : ' btn-ghost'}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="crm-card-row">
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            aria-label="Filter by task channel"
          >
            <option value="">All channels</option>
            <option value="linkedin">LinkedIn</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="call">Phone call</option>
            <option value="note">General task</option>
          </select>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowCreate((s) => !s)}
          >
            {showCreate ? 'Close' : '+ New task'}
          </button>
        </div>
      </div>

      {showCreate && (
        <div className="crm-compose-box">
          <div className="settings-grid">
            <Field label="Task title">
              <input
                type="text"
                placeholder="e.g. Connect with founder on LinkedIn"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </Field>
            <Field label="Link to lead (optional)">
              <select value={newLeadId} onChange={(e) => setNewLeadId(e.target.value)}>
                <option value="">No linked lead</option>
                {(leads.data ?? []).slice(0, 120).map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {l.company}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Channel">
              <select
                value={newChannel}
                onChange={(e) => setNewChannel(e.target.value as TaskChannel)}
              >
                <option value="linkedin">LinkedIn note</option>
                <option value="whatsapp">WhatsApp link</option>
                <option value="call">Phone call</option>
                <option value="note">General task</option>
              </select>
            </Field>
            <Field label="Priority & due date">
              <div className="crm-card-row">
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                <input
                  type="date"
                  value={newDue}
                  onChange={(e) => setNewDue(e.target.value)}
                />
              </div>
            </Field>
          </div>
          <Field label="Prepared message / call script">
            <textarea
              rows={3}
              placeholder="Write the message to copy or talking points…"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
            />
          </Field>
          <div className="crm-card-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={creating}
              onClick={() => void handleCreate()}
            >
              {creating ? 'Creating…' : 'Create task'}
            </button>
          </div>
        </div>
      )}

      {loaded.loading && !loaded.data ? (
        <Skeleton rows={4} height={64} />
      ) : loaded.error ? (
        <LoadError message={loaded.error} onRetry={() => void loaded.reload()} />
      ) : !loaded.data?.length ? (
        <EmptyState title="No tasks in this view">
          Sequence tasks land here automatically when due, or click + New task above to add your own follow-up reminder.
        </EmptyState>
      ) : (
        <AnimatedList
          items={loaded.data}
          interactiveRows
          listClassName="task-list"
          itemClassName="task-card-item"
          getItemKey={(t) => `${t.id}-${t.status}-${t.priority ?? ''}`}
          animation="pop"
          theme="light"
          frame={false}
          width="100%"
          maxHeight="none"
          showGradients={false}
          gap={10}
          accentColor="var(--accent)"
          renderItem={(t) => {
            const chInfo = LABEL[t.channel] ?? LABEL.note;
            const prio = t.priority ?? 'medium';
            return (
              <article className="task-card">
                <div className="seq-progress">
                  <strong>{t.title || t.company || 'Task'}</strong>
                  {t.company && t.title && <span className="muted">· {t.company}</span>}
                  <Chip>{chInfo.title}</Chip>
                  <Chip tone={PRIORITY_TONE[prio]}>{prio}</Chip>
                  {t.phone && <small className="muted">{t.phone}</small>}
                  {t.dueAt && <small className="muted">Due {fmtDateTime(t.dueAt)}</small>}
                </div>
                {t.message && <pre>{t.message}</pre>}
                {t.notes && editingNoteId !== t.id && (
                  <p className="crm-task-note">
                    <strong>Note:</strong> {t.notes}
                  </p>
                )}
                {editingNoteId === t.id && (
                  <div className="crm-note-edit">
                    <textarea
                      rows={2}
                      value={noteDraft}
                      placeholder="Outcome or notes…"
                      onChange={(e) => setNoteDraft(e.target.value)}
                    />
                    <div className="crm-card-row">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveNote(t)}>
                        Save note
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingNoteId(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                <div className="task-actions">
                  {t.message && (
                    <button type="button" className="btn btn-sm" onClick={() => void copy(t.message)}>
                      Copy text
                    </button>
                  )}
                  {t.url && (
                    <a className="btn btn-sm" href={t.url} target="_blank" rel="noopener noreferrer">
                      {chInfo.open}
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setEditingNoteId(t.id);
                      setNoteDraft(t.notes ?? '');
                    }}
                  >
                    {t.notes ? 'Edit note' : '+ Note'}
                  </button>
                  {t.status === 'open' ? (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void act(t, 'done')}>
                        Done
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void act(t, 'skip')}>
                        Skip
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-sm" onClick={() => void act(t, 'reopen')}>
                      Reopen
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(t)}>
                    Delete
                  </button>
                </div>
              </article>
            );
          }}
        />
      )}
    </section>
  );

  if (embedded) return panel;

  return (
    <div className="page">
      <PageHeader
        title="Tasks"
        subtitle={`Assisted multi-channel checklist and manual CRM reminders (${fmtNumber(loaded.data?.length ?? 0)} shown). Copy the prepared note, open the link, send it, and mark it done.`}
      />
      {panel}
    </div>
  );
}
