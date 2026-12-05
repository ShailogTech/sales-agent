import { useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader, Toggle } from '../components/ui';
import {
  createTrigger,
  createTriggerFromTemplate,
  deleteTrigger,
  getTriggerLogs,
  getTriggers,
  getTriggerTemplates,
  updateTrigger,
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import type { AutomationRule, TriggerAction, TriggerEvent } from '../lib/types';

const EVENTS: { value: TriggerEvent; label: string }[] = [
  { value: 'lead.created', label: 'When a lead is discovered' },
  { value: 'lead.high_score', label: 'When a lead scores high fit' },
  { value: 'email.sent', label: 'When an outreach email is sent' },
  { value: 'reply.received', label: 'When an email reply arrives' },
  { value: 'whatsapp.received', label: 'When an inbound WhatsApp arrives' },
  { value: 'deal.stage_changed', label: 'When a deal stage changes' },
  { value: 'meeting.booked', label: 'When a calendar meeting is booked' },
  { value: 'task.completed', label: 'When a task is marked done' },
];

const ACTION_OPTIONS: { value: TriggerAction['type']; label: string }[] = [
  { value: 'create_task', label: 'Create follow-up task (LinkedIn / Call / WA)' },
  { value: 'queue_whatsapp_draft', label: 'Queue WhatsApp draft (for approval)' },
  { value: 'change_deal_stage', label: 'Move deal stage on board' },
  { value: 'enroll_sequence', label: 'Enroll lead in default sequence' },
  { value: 'stop_sequences', label: 'Stop active follow-up sequences' },
  { value: 'notify', label: 'Create workspace notification' },
  { value: 'send_webhook', label: 'Dispatch to Slack / Teams / n8n / Webhook' },
  { value: 'push_crm', label: 'Push lead to connected CRMs' },
];

export function TriggersPage() {
  const [tab, setTab] = useState<'rules' | 'playbooks' | 'logs'>('rules');
  const [version, setVersion] = useState(0);
  const [showBuilder, setShowBuilder] = useState(false);

  const [name, setName] = useState('');
  const [event, setEvent] = useState<TriggerEvent>('reply.received');
  const [minScore, setMinScore] = useState('');
  const [industryContains, setIndustryContains] = useState('');
  const [replyIntent, setReplyIntent] = useState('interested');
  const [actionType, setActionType] = useState<TriggerAction['type']>('create_task');
  const [taskChannel, setTaskChannel] = useState<'linkedin' | 'call' | 'whatsapp' | 'note'>('linkedin');
  const [dealStage, setDealStage] = useState('qualified');
  const [actionMessage, setActionMessage] = useState(
    'Follow up with {{company}} right away while interest is warm.',
  );
  const [alsoNotify, setAlsoNotify] = useState(true);
  const [alsoWebhook, setAlsoWebhook] = useState(false);

  const rules = useAsync(() => getTriggers(), [version]);
  const templates = useAsync(() => getTriggerTemplates(), []);
  const logs = useAsync(() => getTriggerLogs(), [version]);

  const handleInstallTemplate = async (key: string) => {
    const res = await createTriggerFromTemplate(key);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Enabled playbook: ${res.data.name}`);
    setTab('rules');
    setVersion((v) => v + 1);
  };

  const handleCreateCustom = async () => {
    if (!name.trim()) return toast.error('Give your trigger rule a clear name.');
    const actions: TriggerAction[] = [];
    if (actionType === 'create_task') {
      actions.push({
        type: 'create_task',
        channel: taskChannel,
        priority: 'high',
        title: `${name.trim()} · {{company}}`,
        message: actionMessage.trim(),
      });
    } else if (actionType === 'change_deal_stage') {
      actions.push({ type: 'change_deal_stage', stage: dealStage });
    } else if (actionType === 'queue_whatsapp_draft') {
      actions.push({ type: 'queue_whatsapp_draft', message: actionMessage.trim() });
    } else {
      actions.push({ type: actionType, title: name.trim() });
    }
    if (alsoNotify && actionType !== 'notify') {
      actions.push({ type: 'notify', title: `${name.trim()}: {{company}}` });
    }
    if (alsoWebhook && actionType !== 'send_webhook') {
      actions.push({ type: 'send_webhook' });
    }

    const res = await createTrigger({
      name: name.trim(),
      description: 'Custom Event → Condition → Action workflow',
      event,
      conditions: {
        minScore: minScore ? Number(minScore) : undefined,
        industryContains: industryContains.trim() || undefined,
        replyIntent: event === 'reply.received' ? replyIntent : undefined,
      },
      actions,
      enabled: true,
    });
    if (!res.ok) return toast.error(res.error);
    toast.success('Trigger rule created and active.');
    setName('');
    setShowBuilder(false);
    setVersion((v) => v + 1);
  };

  const handleToggle = async (r: AutomationRule, enabled: boolean) => {
    const res = await updateTrigger(r.id, { enabled });
    if (!res.ok) return toast.error(res.error);
    setVersion((v) => v + 1);
  };

  return (
    <div className="page">
      <PageHeader
        title="Triggers & Workflow Rules"
        subtitle="Event → Condition → Action process automation across leads, replies, WhatsApp, meetings, tasks, and external webhooks."
        actions={
          <div className="crm-card-row">
            <button type="button" className="btn" onClick={() => setTab('playbooks')}>
              Browse 1-click playbooks
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setTab('rules');
                setShowBuilder((b) => !b);
              }}
            >
              {showBuilder ? 'Close builder' : '+ Custom trigger'}
            </button>
          </div>
        }
      />

      <nav className="subtabs" aria-label="Triggers views">
        <button
          type="button"
          className={`subtab${tab === 'rules' ? ' active' : ''}`}
          onClick={() => setTab('rules')}
        >
          Active & Saved Rules ({fmtNumber(rules.data?.length ?? 0)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'playbooks' ? ' active' : ''}`}
          onClick={() => setTab('playbooks')}
        >
          Ready-Made Playbooks ({fmtNumber(templates.data?.length ?? 0)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'logs' ? ' active' : ''}`}
          onClick={() => setTab('logs')}
        >
          Execution Log ({fmtNumber(logs.data?.length ?? 0)})
        </button>
      </nav>

      {tab === 'rules' && (
        <>
          {showBuilder && (
            <section className="panel" style={{ marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>Event → Condition → Action Builder</h3>
              <div className="settings-grid">
                <Field label="Rule name">
                  <input
                    type="text"
                    placeholder="e.g. Interested SaaS reply → LinkedIn + Slack"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field label="WHEN (Trigger event)">
                  <select
                    value={event}
                    onChange={(e) => setEvent(e.target.value as TriggerEvent)}
                  >
                    {EVENTS.map((ev) => (
                      <option key={ev.value} value={ev.value}>
                        {ev.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="IF minimum fit score (optional)">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Any score (e.g. 75)"
                    value={minScore}
                    onChange={(e) => setMinScore(e.target.value)}
                  />
                </Field>
                {event === 'reply.received' ? (
                  <Field label="IF reply intent matches">
                    <select value={replyIntent} onChange={(e) => setReplyIntent(e.target.value)}>
                      <option value="interested">Interested</option>
                      <option value="question">Has a question</option>
                      <option value="any">Any human reply</option>
                    </select>
                  </Field>
                ) : (
                  <Field label="IF industry contains (optional)">
                    <input
                      type="text"
                      placeholder="e.g. logistics, clinic, SaaS"
                      value={industryContains}
                      onChange={(e) => setIndustryContains(e.target.value)}
                    />
                  </Field>
                )}
                <Field label="THEN primary action">
                  <select
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value as TriggerAction['type'])}
                  >
                    {ACTION_OPTIONS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </Field>

                {actionType === 'create_task' && (
                  <Field label="Task channel">
                    <select
                      value={taskChannel}
                      onChange={(e) =>
                        setTaskChannel(e.target.value as 'linkedin' | 'call' | 'whatsapp' | 'note')
                      }
                    >
                      <option value="linkedin">LinkedIn outreach</option>
                      <option value="call">Phone call</option>
                      <option value="whatsapp">WhatsApp link</option>
                      <option value="note">General reminder</option>
                    </select>
                  </Field>
                )}

                {actionType === 'change_deal_stage' && (
                  <Field label="Target deal stage">
                    <select value={dealStage} onChange={(e) => setDealStage(e.target.value)}>
                      <option value="discovery">Discovery</option>
                      <option value="qualified">Qualified</option>
                      <option value="proposal">Proposal</option>
                      <option value="negotiation">Negotiation</option>
                      <option value="won">Won</option>
                    </select>
                  </Field>
                )}
              </div>

              {(actionType === 'create_task' || actionType === 'queue_whatsapp_draft') && (
                <Field label="Task / WhatsApp message ({{company}}, {{website}})">
                  <textarea
                    rows={2}
                    value={actionMessage}
                    onChange={(e) => setActionMessage(e.target.value)}
                  />
                </Field>
              )}

              <div className="crm-card-row" style={{ margin: '12px 0' }}>
                <label className="crm-check-inline">
                  <input
                    type="checkbox"
                    checked={alsoNotify}
                    onChange={(e) => setAlsoNotify(e.target.checked)}
                  />
                  <span>Also create in-app notification</span>
                </label>
                <label className="crm-check-inline">
                  <input
                    type="checkbox"
                    checked={alsoWebhook}
                    onChange={(e) => setAlsoWebhook(e.target.checked)}
                  />
                  <span>Also fire Slack / Teams / n8n webhooks</span>
                </label>
              </div>

              <button type="button" className="btn btn-primary" onClick={() => void handleCreateCustom()}>
                Save & activate rule
              </button>
            </section>
          )}

          <section className="panel">
            {rules.loading && !rules.data ? (
              <Skeleton rows={3} height={64} />
            ) : rules.error ? (
              <LoadError message={rules.error} onRetry={rules.reload} />
            ) : !rules.data?.length ? (
              <EmptyState title="No trigger rules active yet">
                Click Browse 1-click playbooks to install ready-made automations in seconds, or build a custom rule above.
              </EmptyState>
            ) : (
              <div className="crm-list-stack">
                {rules.data.map((r) => (
                  <article key={r.id} className="task-card">
                    <div className="crm-card-row">
                      <strong>{r.name}</strong>
                      <Chip tone="accent">{r.eventLabel || r.event}</Chip>
                      <Chip>{fmtNumber(r.runCount)} runs</Chip>
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
                        <Toggle
                          checked={r.enabled}
                          onChange={(next) => void handleToggle(r, next)}
                          label={`Enable ${r.name}`}
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={async () => {
                            const res = await deleteTrigger(r.id);
                            if (!res.ok) return toast.error(res.error);
                            setVersion((v) => v + 1);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    {r.description && <small className="muted">{r.description}</small>}
                    <div className="crm-card-row" style={{ marginTop: 6 }}>
                      <small className="muted">
                        Actions: {(r.actions ?? []).map((a) => a.type).join(' → ')}
                      </small>
                      {r.lastTriggeredAt && (
                        <small className="muted" style={{ marginLeft: 'auto' }}>
                          Last fired {fmtDateTime(r.lastTriggeredAt)}
                        </small>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'playbooks' && (
        <div className="crm-playbooks-grid">
          {(templates.data ?? []).map((tpl) => (
            <article key={tpl.key} className="panel crm-playbook-card">
              <div className="crm-card-row">
                <Chip tone="accent">{tpl.event}</Chip>
              </div>
              <h3 style={{ margin: '10px 0 6px' }}>{tpl.name}</h3>
              <p className="panel-note" style={{ flex: 1 }}>{tpl.description}</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleInstallTemplate(tpl.key)}
              >
                Enable playbook
              </button>
            </article>
          ))}
        </div>
      )}

      {tab === 'logs' && (
        <section className="panel">
          {logs.loading && !logs.data ? (
            <Skeleton rows={4} height={48} />
          ) : !logs.data?.length ? (
            <EmptyState title="No triggers executed yet">
              Every time an enabled rule matches an event, its action summary is recorded here.
            </EmptyState>
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Rule</th>
                    <th>Event</th>
                    <th>Company</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.data.map((lg) => (
                    <tr key={lg.id}>
                      <td>{fmtDateTime(lg.createdAt)}</td>
                      <td><strong>{lg.ruleName}</strong></td>
                      <td><code>{lg.event}</code></td>
                      <td>{lg.company || '—'}</td>
                      <td>
                        <Chip tone={lg.status === 'ok' ? 'success' : 'warn'}>{lg.status}</Chip>{' '}
                        <small className="muted">{lg.summary}</small>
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
