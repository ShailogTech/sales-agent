import { useEffect, useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader, Toggle } from '../components/ui';
import {
  createSequence,
  deleteSequence,
  enrollLeadInSequence,
  getEnrollments,
  getLeads,
  getSequences,
  getSettings,
  putSettings,
  saveSequence,
  stopEnrollment,
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import type { Sequence, SequenceChannel, SequenceStep } from '../lib/types';

const ALLOWED_SEQUENCE_CHANNELS: { key: SequenceChannel; label: string }[] = [
  { key: 'email', label: 'Email reply thread' },
  { key: 'whatsapp', label: 'WhatsApp message' },
  { key: 'linkedin_task', label: 'LinkedIn invite reminder' },
];

const EMPTY_STEP: SequenceStep = {
  order: 1,
  channel: 'email',
  delayDays: 3,
  businessDays: true,
  subject: '',
  body: 'Hi {{company}} team,\n\nFollowing up on my previous note — would a brief call this week be useful?\n\n{{sender_name}}',
  personalize: false,
  enabled: true,
};

export function FollowupsPage() {
  const [tab, setTab] = useState<'sequences' | 'enrollments'>('sequences');
  const [version, setVersion] = useState(0);
  const [selectedSeqId, setSelectedSeqId] = useState<number | null>(null);
  const [draftSeq, setDraftSeq] = useState<Sequence | null>(null);
  const [saving, setSaving] = useState(false);

  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [enrollLeadId, setEnrollLeadId] = useState<string>('');
  const [enrolling, setEnrolling] = useState(false);

  const sequences = useAsync(() => getSequences(), [version]);
  const settings = useAsync(() => getSettings(), [version]);
  const enrollments = useAsync(
    () => getEnrollments(undefined, statusFilter === 'all' ? undefined : statusFilter),
    [version, statusFilter],
  );
  const leads = useAsync(() => getLeads(), []);

  useEffect(() => {
    if (!sequences.data?.length) return;
    const found =
      sequences.data.find((s) => s.id === selectedSeqId) ?? sequences.data[0];
    setSelectedSeqId(found.id);
    setDraftSeq(JSON.parse(JSON.stringify(found)) as Sequence);
  }, [sequences.data, selectedSeqId]);

  const toggleGlobalFollowups = async (enabled: boolean) => {
    if (!settings.data) return;
    const res = await putSettings({
      ...settings.data,
      followups: { ...settings.data.followups, enabled },
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(enabled ? 'Follow-up automation enabled.' : 'Follow-up automation paused.');
    setVersion((v) => v + 1);
  };

  const handleCreateSequence = async () => {
    const name = window.prompt('Name for the new follow-up sequence:', 'Multi-touch outbound');
    if (!name?.trim()) return;
    const res = await createSequence({
      name: name.trim(),
      active: true,
      steps: [{ ...EMPTY_STEP }],
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Sequence created.');
    setSelectedSeqId(res.data.id);
    setVersion((v) => v + 1);
  };

  const handleSaveSequence = async () => {
    if (!draftSeq) return;
    setSaving(true);
    const res = await saveSequence(draftSeq);
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Sequence saved.');
    setVersion((v) => v + 1);
  };

  const handleDeleteSequence = async (seq: Sequence) => {
    if (seq.isDefault) {
      toast.error('The default sequence can be turned off, not deleted.');
      return;
    }
    if (!window.confirm(`Delete sequence "${seq.name}" and stop its active enrollments?`)) return;
    const res = await deleteSequence(seq.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Sequence deleted.');
    setSelectedSeqId(null);
    setVersion((v) => v + 1);
  };

  const updateStep = (idx: number, patch: Partial<SequenceStep>) => {
    if (!draftSeq) return;
    const nextSteps = draftSeq.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    setDraftSeq({ ...draftSeq, steps: nextSteps });
  };

  const addStep = () => {
    if (!draftSeq) return;
    setDraftSeq({
      ...draftSeq,
      steps: [
        ...draftSeq.steps,
        { ...EMPTY_STEP, order: draftSeq.steps.length + 1 },
      ],
    });
  };

  const removeStep = (idx: number) => {
    if (!draftSeq) return;
    const nextSteps = draftSeq.steps
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, order: i + 1 }));
    setDraftSeq({ ...draftSeq, steps: nextSteps });
  };

  const handleManualEnroll = async () => {
    const lid = Number(enrollLeadId);
    if (!lid) {
      toast.error('Choose a lead first.');
      return;
    }
    setEnrolling(true);
    const res = await enrollLeadInSequence(lid, selectedSeqId ?? undefined);
    setEnrolling(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Enrolled ${res.data.company} into ${res.data.sequence}.`);
    setEnrollLeadId('');
    setVersion((v) => v + 1);
  };

  const handleStopEnrollment = async (id: number) => {
    const res = await stopEnrollment(id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Follow-ups stopped for this lead.');
    setVersion((v) => v + 1);
  };

  return (
    <div className="page">
      <PageHeader
        title="Follow-ups"
        subtitle="Automatic follow-up steps across Email, WhatsApp, and LinkedIn. As soon as a prospect replies or unsubscribes, follow-ups stop automatically."
        actions={
          <div className="crm-header-controls">
            {settings.data && (
              <div className="crm-inline-toggle">
                <span>Auto-enroll after cold email</span>
                <Toggle
                  checked={settings.data.followups.enabled}
                  onChange={(next) => void toggleGlobalFollowups(next)}
                  label="Auto-enroll leads after cold email"
                />
              </div>
            )}
            <button type="button" className="btn btn-primary" onClick={() => void handleCreateSequence()}>
              + New sequence
            </button>
          </div>
        }
      />

      <nav className="subtabs" aria-label="Follow-up views">
        <button
          type="button"
          className={`subtab${tab === 'sequences' ? ' active' : ''}`}
          onClick={() => setTab('sequences')}
        >
          Sequence studio ({fmtNumber(sequences.data?.length ?? 0)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'enrollments' ? ' active' : ''}`}
          onClick={() => setTab('enrollments')}
        >
          Enrolled leads ({fmtNumber(enrollments.data?.length ?? 0)})
        </button>
      </nav>

      {tab === 'sequences' && (
        <div className="crm-split-grid">
          <aside className="panel crm-side-list">
            <div className="crm-panel-head">
              <strong>Sequences</strong>
            </div>
            {sequences.loading && !sequences.data ? (
              <Skeleton rows={3} height={52} />
            ) : sequences.error ? (
              <LoadError message={sequences.error} onRetry={sequences.reload} />
            ) : (
              <div className="crm-list-stack">
                {(sequences.data ?? []).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`crm-select-card${s.id === selectedSeqId ? ' is-selected' : ''}`}
                    onClick={() => setSelectedSeqId(s.id)}
                  >
                    <div className="crm-card-row">
                      <strong>{s.name}</strong>
                      <Chip tone={s.active ? 'success' : 'neutral'}>
                        {s.active ? 'Active' : 'Off'}
                      </Chip>
                    </div>
                    <small className="muted">
                      {fmtNumber(s.steps.filter((st) => st.enabled).length)} active steps
                      {s.isDefault ? ' · Default sequence' : ''}
                    </small>
                  </button>
                ))}
              </div>
            )}
          </aside>

          <section className="panel">
            {!draftSeq ? (
              <Skeleton rows={4} height={70} />
            ) : (
              <>
                <div className="crm-builder-top">
                  <Field label="Sequence name">
                    <input
                      type="text"
                      value={draftSeq.name}
                      onChange={(e) => setDraftSeq({ ...draftSeq, name: e.target.value })}
                    />
                  </Field>
                  <div className="crm-builder-actions">
                    <div className="crm-inline-toggle">
                      <span>Active</span>
                      <Toggle
                        checked={draftSeq.active}
                        onChange={(active) => setDraftSeq({ ...draftSeq, active })}
                        label="Sequence active"
                      />
                    </div>
                    {!draftSeq.isDefault && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => void handleDeleteSequence(draftSeq)}
                      >
                        Delete
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={() => void handleSaveSequence()}
                    >
                      {saving ? 'Saving…' : 'Save sequence'}
                    </button>
                  </div>
                </div>

                <p className="panel-note">
                  Step 0 is your initial cold email. Placeholders available:{' '}
                  <code>{'{{company}}'}</code>, <code>{'{{website}}'}</code>, <code>{'{{sender_name}}'}</code>.
                </p>

                <div className="seq-steps-stack">
                  {draftSeq.steps.map((step, idx) => (
                    <article key={idx} className={`crm-step-box${step.enabled ? '' : ' is-disabled'}`}>
                      <div className="crm-step-head">
                        <div className="crm-card-row">
                          <span className="crm-step-num">Step {fmtNumber(idx + 1)}</span>
                          <select
                            value={step.channel}
                            onChange={(e) =>
                              updateStep(idx, { channel: e.target.value as SequenceChannel })
                            }
                          >
                            {ALLOWED_SEQUENCE_CHANNELS.map((ch) => (
                              <option key={ch.key} value={ch.key}>
                                {ch.label}
                              </option>
                            ))}
                          </select>
                          <label className="crm-delay-inline">
                            <span>Wait</span>
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={step.delayDays}
                              onChange={(e) =>
                                updateStep(idx, { delayDays: Math.max(1, Number(e.target.value) || 1) })
                              }
                            />
                            <span>{step.businessDays ? 'business days' : 'days'}</span>
                          </label>
                        </div>

                        <div className="crm-card-row">
                          <label className="crm-check-inline">
                            <input
                              type="checkbox"
                              checked={step.businessDays}
                              onChange={(e) => updateStep(idx, { businessDays: e.target.checked })}
                            />
                            <span>Mon–Fri only</span>
                          </label>
                          <label className="crm-check-inline">
                            <input
                              type="checkbox"
                              checked={step.personalize}
                              onChange={(e) => updateStep(idx, { personalize: e.target.checked })}
                            />
                            <span>AI personalize</span>
                          </label>
                          <Toggle
                            checked={step.enabled}
                            onChange={(enabled) => updateStep(idx, { enabled })}
                            label={`Enable step ${idx + 1}`}
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => removeStep(idx)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      {step.channel === 'email' && (
                        <Field
                          label="Subject (leave blank to reply in the original cold email thread)"
                        >
                          <input
                            type="text"
                            placeholder="Re: original cold email subject"
                            value={step.subject}
                            onChange={(e) => updateStep(idx, { subject: e.target.value })}
                          />
                        </Field>
                      )}

                      <Field
                        label={
                          step.channel === 'linkedin_task'
                            ? `LinkedIn connection note (${fmtNumber(step.body.length)}/300 chars)`
                            : 'Message / script template'
                        }
                      >
                        <textarea
                          rows={3}
                          maxLength={step.channel === 'linkedin_task' ? 300 : 4000}
                          value={step.body}
                          onChange={(e) => updateStep(idx, { body: e.target.value })}
                        />
                      </Field>
                    </article>
                  ))}
                </div>

                <div style={{ marginTop: 14 }}>
                  <button type="button" className="btn" onClick={addStep}>
                    + Add follow-up step
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {tab === 'enrollments' && (
        <section className="panel">
          <div className="crm-toolbar-row">
            <div className="crm-filter-pills">
              {(['active', 'completed', 'stopped', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn btn-sm${statusFilter === st ? ' btn-primary' : ' btn-ghost'}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>

            <div className="crm-enroll-bar">
              <select
                value={enrollLeadId}
                onChange={(e) => setEnrollLeadId(e.target.value)}
                aria-label="Select lead to enroll"
              >
                <option value="">Enroll a lead manually…</option>
                {(leads.data ?? []).slice(0, 120).map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {l.company} {l.contactEmail ? `(${l.contactEmail})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!enrollLeadId || enrolling}
                onClick={() => void handleManualEnroll()}
              >
                {enrolling ? 'Enrolling…' : 'Enroll now'}
              </button>
            </div>
          </div>

          {enrollments.loading && !enrollments.data ? (
            <Skeleton rows={4} height={54} />
          ) : enrollments.error ? (
            <LoadError message={enrollments.error} onRetry={enrollments.reload} />
          ) : !enrollments.data?.length ? (
            <EmptyState title="No leads in this view">
              Leads join automatically after their first cold email goes out, or when you enroll one manually above.
            </EmptyState>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Sequence</th>
                    <th>Progress</th>
                    <th>Status</th>
                    <th>Next step due</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollments.data.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <strong>{e.company}</strong>
                      </td>
                      <td>{e.sequence}</td>
                      <td>
                        Step {fmtNumber(e.currentStep)} of {fmtNumber(e.totalSteps)}
                      </td>
                      <td>
                        <Chip
                          tone={
                            e.status === 'active'
                              ? 'accent'
                              : e.status === 'completed'
                                ? 'success'
                                : 'neutral'
                          }
                        >
                          {e.status}
                        </Chip>
                        {e.stopReason && <small className="muted" style={{ display: 'block' }}>{e.stopReason}</small>}
                      </td>
                      <td>{e.nextDueAt ? fmtDateTime(e.nextDueAt) : '—'}</td>
                      <td>
                        {e.status === 'active' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void handleStopEnrollment(e.id)}
                          >
                            Stop
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
