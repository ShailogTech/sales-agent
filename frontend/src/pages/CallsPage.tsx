import { useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader } from '../components/ui';
import { disposeCall, getCalls, getIntegrations, getLeads, originateCall } from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import type { CallLog } from '../lib/types';

const PROVIDERS = [
  {
    id: 'asterisk_freepbx',
    name: 'Asterisk 22 + FreePBX 17 (Merged AMI/ARI)',
    note: 'One server gives both: FreePBX 17 web UI on top of Asterisk 22. WarmPulse controls calls via AMI/ARI without touching FreePBX-generated .conf files.',
  },
  {
    id: 'exotel',
    name: 'Exotel (India PSTN)',
    note: 'Indian numbers & TRAI/DLT-compliant PSTN bridging.',
  },
  {
    id: 'vobiz',
    name: 'Vobiz (India SIP/PSTN)',
    note: 'Indian DIDs & SIP trunking.',
  },
  {
    id: 'telnyx',
    name: 'Telnyx SIP (Global)',
    note: 'Global SIP trunking & Call Control.',
  },
  {
    id: 'plivo',
    name: 'Plivo SIP (Global)',
    note: 'Multi-region SIP & voice API.',
  },
];

const DISPOSITIONS = [
  'Connected · Interested',
  'Left Voicemail',
  'Callback Requested',
  'Gatekeeper / Busy',
  'Not a Fit',
];

export function CallsPage() {
  const [version, setVersion] = useState(0);
  const [selectedProvider, setSelectedProvider] = useState('asterisk_freepbx');
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [dialInput, setDialInput] = useState('+91 ');
  const [extension, setExtension] = useState('100');
  const [aiVoiceEngine, setAiVoiceEngine] = useState('');
  const [recordingNotice, setRecordingNotice] = useState(true);
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [selectedDisposition, setSelectedDisposition] = useState(DISPOSITIONS[0]);
  const [durationSec, setDurationSec] = useState('60');
  const [callNotes, setCallNotes] = useState('');
  const [transcript, setTranscript] = useState('');
  const [activeCallId, setActiveCallId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const calls = useAsync(() => getCalls(), [version]);
  const leads = useAsync(() => getLeads(), [version]);
  const integrations = useAsync(() => getIntegrations(), [version]);

  const activePbxConn = (integrations.data ?? []).find(
    (c) => c.provider === selectedProvider && c.enabled,
  );
  const twentyConn = (integrations.data ?? []).find(
    (c) => c.provider === 'twenty_crm' && c.enabled,
  );

  const isUkDial = dialInput.replace(/[^\d+]/g, '').startsWith('+44');
  const ukAiBlocked = isUkDial && (aiVoiceEngine === 'pipecat' || aiVoiceEngine === 'livekit');

  const handleStartCall = async () => {
    setBusy(true);
    const res = await originateCall({
      leadId: selectedLeadId ? Number(selectedLeadId) : null,
      toNumber: dialInput,
      provider: selectedProvider,
      extension,
      aiVoiceEngine,
      recordingNoticePlayed: recordingNotice,
      notes: callNotes,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      setVersion((v) => v + 1);
      return;
    }
    setActiveCallId(res.data.id);
    setVersion((v) => v + 1);
    toast.success(`Call ${res.data.status === 'ringing' ? 'originated via PBX' : 'queued'} (${res.data.toNumber}).`);
  };

  const handleLogDisposition = async () => {
    const targetId = activeCallId ?? calls.data?.[0]?.id ?? null;
    if (!targetId) {
      toast.info('Start or queue a call first before logging its disposition.');
      return;
    }
    setBusy(true);
    const res = await disposeCall(targetId, {
      disposition: selectedDisposition,
      durationSec: Number(durationSec) || 0,
      notes: callNotes,
      transcript,
      recordingConsent,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(
      twentyConn
        ? 'Call logged, trigger fired, and synced to Twenty CRM.'
        : 'Call logged and call.completed trigger fired.',
    );
    setActiveCallId(null);
    setCallNotes('');
    setTranscript('');
    setVersion((v) => v + 1);
  };

  return (
    <div className="page">
      <PageHeader
        title="Call Center · Asterisk + FreePBX"
        subtitle="Merged Asterisk 22 + FreePBX 17 (AMI/ARI), Exotel/Vobiz/Telnyx/Plivo SIP, Pipecat/LiveKit AI voice, Deepgram transcripts, and Twenty CRM note sync."
        actions={
          <div className="crm-card-row">
            <Chip tone={activePbxConn ? 'success' : 'neutral'}>
              {activePbxConn ? `${activePbxConn.providerLabel || selectedProvider} Connected` : 'PBX Config Optional'}
            </Chip>
            <Chip tone={twentyConn ? 'success' : 'neutral'}>
              {twentyConn ? 'Twenty CRM Sync On' : 'Twenty CRM Off'}
            </Chip>
            <button type="button" className="btn btn-sm" onClick={() => navigate('integrations')}>
              Configure PBX &amp; Twenty CRM
            </button>
          </div>
        }
      />

      <div className="crm-split-grid">
        <section className="panel">
          <div className="crm-card-row" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Dialer &amp; Compliance Guard</h3>
            <Chip tone="accent">AMI / ARI</Chip>
          </div>

          <Field label="Prospect / Lead (optional)">
            <select
              value={selectedLeadId}
              onChange={(e) => {
                setSelectedLeadId(e.target.value);
                const found = (leads.data ?? []).find((l) => String(l.id) === e.target.value);
                if (found?.contactPhone) setDialInput(found.contactPhone);
              }}
            >
              <option value="">Manual number…</option>
              {(leads.data ?? []).slice(0, 120).map((l) => (
                <option key={String(l.id)} value={String(l.id)}>
                  {l.company} {l.contactPhone ? `(${l.contactPhone})` : ''}
                </option>
              ))}
            </select>
          </Field>

          <div className="crm-split-grid" style={{ gap: 10 }}>
            <Field label="Destination number">
              <input
                type="text"
                value={dialInput}
                onChange={(e) => setDialInput(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </Field>
            <Field label="SIP Extension (FreePBX / Asterisk)">
              <input
                type="text"
                value={extension}
                onChange={(e) => setExtension(e.target.value)}
                placeholder="100"
              />
            </Field>
          </div>

          <div className="crm-dialpad-grid" aria-label="Dialpad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', '#'].map((digit) => (
              <button
                key={digit}
                type="button"
                className="crm-dial-key"
                onClick={() => setDialInput((d) => d + digit)}
              >
                {digit}
              </button>
            ))}
          </div>

          <Field label="Voice Engine">
            <select value={aiVoiceEngine} onChange={(e) => setAiVoiceEngine(e.target.value)}>
              <option value="">Human Agent (Asterisk / FreePBX SIP)</option>
              <option value="pipecat">Pipecat AI Voice (~₹2–3/min)</option>
              <option value="livekit">LiveKit AI Voice (~₹2–3/min)</option>
            </select>
          </Field>

          <label className="crm-card-row" style={{ marginTop: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={recordingNotice}
              onChange={(e) => setRecordingNotice(e.target.checked)}
            />
            <small>Play recording disclosure notice at call start (GDPR / DPDPA / All-party consent)</small>
          </label>

          {ukAiBlocked && (
            <p className="danger-text" style={{ marginTop: 8 }}>
              Blocked by UK PECR Reg. 19: automated AI voice calls to UK (+44) numbers are not permitted.
            </p>
          )}

          <div className="crm-card-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || ukAiBlocked || !recordingNotice}
              onClick={() => void handleStartCall()}
            >
              {busy ? 'Dialing…' : activePbxConn ? 'Originate via PBX' : 'Queue & Log Call'}
            </button>
            <a className="btn" href={`tel:${dialInput.replace(/[^\d+]/g, '')}`}>
              Open tel: Dialer
            </a>
            <button type="button" className="btn btn-ghost" onClick={() => setDialInput('+91 ')}>
              Clear
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="crm-card-row" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Asterisk vs FreePBX · Carrier &amp; Disposition</h3>
            <Chip tone="success">Merged Engine</Chip>
          </div>

          <div className="crm-list-stack" style={{ marginBottom: 14 }}>
            {PROVIDERS.map((p) => (
              <label
                key={p.id}
                className={`crm-select-card${selectedProvider === p.id ? ' is-selected' : ''}`}
              >
                <div className="crm-card-row">
                  <input
                    type="radio"
                    name="voip-provider"
                    checked={selectedProvider === p.id}
                    onChange={() => setSelectedProvider(p.id)}
                  />
                  <strong>{p.name}</strong>
                </div>
                <small className="muted">{p.note}</small>
              </label>
            ))}
          </div>

          <Field label="Post-call disposition">
            <div className="crm-filter-pills">
              {DISPOSITIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`btn btn-sm${selectedDisposition === d ? ' btn-primary' : ' btn-ghost'}`}
                  onClick={() => setSelectedDisposition(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </Field>

          <div className="crm-split-grid" style={{ gap: 10, marginTop: 10 }}>
            <Field label="Duration (seconds)">
              <input
                type="number"
                min={0}
                value={durationSec}
                onChange={(e) => setDurationSec(e.target.value)}
              />
            </Field>
            <Field label="Target Call ID (latest if blank)">
              <input
                type="text"
                value={activeCallId ?? ''}
                onChange={(e) => setActiveCallId(e.target.value ? Number(e.target.value) : null)}
                placeholder={calls.data?.[0] ? `#${calls.data[0].id}` : 'Auto'}
              />
            </Field>
          </div>

          <Field label="Call notes">
            <textarea
              rows={2}
              value={callNotes}
              onChange={(e) => setCallNotes(e.target.value)}
              placeholder="Key objections, next steps, pricing discussed…"
            />
          </Field>

          <Field label="Deepgram transcript (auto-filled via webhook or paste)">
            <textarea
              rows={2}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Deepgram transcript text…"
            />
          </Field>

          <label className="crm-card-row" style={{ marginTop: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={recordingConsent}
              onChange={(e) => setRecordingConsent(e.target.checked)}
            />
            <small>Prospect consented to recording</small>
          </label>

          <div className="crm-card-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleLogDisposition()}
            >
              Log Disposition &amp; Sync Twenty CRM
            </button>
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="crm-toolbar-row" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Recent Calls ({fmtNumber(calls.data?.length ?? 0)})</h3>
        </div>
        {calls.loading && !calls.data ? (
          <Skeleton rows={3} height={48} />
        ) : calls.error ? (
          <LoadError message={calls.error} onRetry={calls.reload} />
        ) : !calls.data?.length ? (
          <EmptyState title="No calls logged yet">
            Originate or queue a call above to test Asterisk/FreePBX routing, compliance guards, and Twenty CRM note sync.
          </EmptyState>
        ) : (
          <div className="crm-list-stack">
            {(calls.data as CallLog[]).map((c) => (
              <article key={c.id} className="task-card">
                <div className="crm-card-row">
                  <strong>#{c.id} · {c.company || c.toNumber}</strong>
                  <Chip
                    tone={
                      c.status === 'completed'
                        ? 'success'
                        : c.status === 'blocked_compliance' || c.status === 'failed'
                          ? 'warn'
                          : 'accent'
                    }
                  >
                    {c.status}
                  </Chip>
                  <small className="muted">{c.providerLabel || c.provider}</small>
                  {c.disposition && <Chip>{c.disposition}</Chip>}
                  <small className="muted" style={{ marginLeft: 'auto' }}>
                    {fmtDateTime(c.createdAt)} · {fmtNumber(c.durationSec)}s
                  </small>
                </div>
                {c.notes && <p style={{ margin: '6px 0 0' }}>{c.notes}</p>}
                {c.error && <small className="danger-text">{c.error}</small>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
