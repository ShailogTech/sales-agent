import { useState } from 'react';
import { Chip, Field, PageHeader } from '../components/ui';
import { navigate } from '../lib/router';

const PROVIDERS = [
  { id: 'exotel', name: 'Exotel (India PSTN Bridge)', note: 'Under evaluation for Indian TRAI/DLT voice compliance & call recording.' },
  { id: 'twilio', name: 'Twilio Voice WebRTC', note: 'Under evaluation for global browser softphone & US/UK/UAE caller ID.' },
  { id: 'plivo', name: 'Plivo Cloud Voice', note: 'Under evaluation for multi-region SIP trunking & call cost per minute.' },
];

const DISPOSITIONS = ['Connected · Interested', 'Left Voicemail', 'Callback Requested', 'Gatekeeper / Busy', 'Not a Fit'];

/**
 * CALL INTEGRATION — Frontend-only UI preview.
 * Explicitly marked INCOMPLETE per roadmap until telecom provider research is finalized.
 */
export function CallsPage() {
  const [selectedProvider, setSelectedProvider] = useState('exotel');
  const [dialInput, setDialInput] = useState('+91 ');
  const [selectedDisposition, setSelectedDisposition] = useState(DISPOSITIONS[0]);

  return (
    <div className="page">
      <PageHeader
        title="Call Integration"
        subtitle="Browser click-to-call dialer, live call scripts, recording playback, and disposition logging."
        actions={
          <div className="crm-card-row">
            <Chip tone="warn">Incomplete · In Research</Chip>
            <button type="button" className="btn btn-sm" onClick={() => navigate('tasks')}>
              Open active Call tasks
            </button>
          </div>
        }
      />

      {/* Explicit Incomplete / Frontend-Only Notice */}
      <div className="crm-incomplete-banner" role="status">
        <div>
          <strong>Incomplete feature · Frontend preview only</strong>
          <p>
            Live telecom backend wiring (WebRTC softphone, PSTN call bridging, and automatic call recording) is intentionally paused pending provider & regulatory research. Today, scheduled call steps queue into <strong>Sales Automation → Tasks</strong> with 1-click <code>tel:</code> dialer handoff.
          </p>
        </div>
      </div>

      <div className="crm-split-grid">
        <section className="panel">
          <div className="crm-card-row" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Dialer & Script Studio (UI Preview)</h3>
            <Chip tone="warn">Frontend Preview</Chip>
          </div>

          <Field label="Prospect number">
            <input
              type="text"
              value={dialInput}
              onChange={(e) => setDialInput(e.target.value)}
              placeholder="+91 98765 43210"
            />
          </Field>

          <div className="crm-dialpad-grid" aria-label="Preview dialpad">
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

          <Field label="Live call talking points">
            <textarea
              rows={3}
              readOnly
              value="Hi {{company}} team — following up on the tailored audit we emailed earlier this week. Do you have 2 minutes to see where we spotted quick wins?"
            />
          </Field>

          <div className="crm-card-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled
              title="Incomplete — telecom backend will be enabled after provider research"
            >
              Start browser call (Incomplete)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setDialInput('+91 ')}
            >
              Clear number
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="crm-card-row" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Provider Research & Disposition Preview</h3>
            <Chip>Planned</Chip>
          </div>

          <div className="crm-list-stack" style={{ marginBottom: 18 }}>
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

          <Field label="Post-call outcome disposition (preview)">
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

          <p className="panel-note" style={{ marginTop: 14 }}>
            Once finalized, logging <strong>Connected · Interested</strong> here will fire <code>call.completed</code> into <strong>Process Automation → Triggers</strong> automatically.
          </p>
        </section>
      </div>
    </div>
  );
}
