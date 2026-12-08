import { useEffect, useState } from 'react';
import { promptConfigure, SetupPromptCard } from '../components/ConfigGate';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader, Toggle } from '../components/ui';
import {
  createIntegration,
  deleteIntegration,
  disposeCall,
  getCalls,
  getIntegrations,
  getLeads,
  originateCall,
  testIntegration,
  updateIntegration,
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import type { CallLog, IntegrationConnection, IntegrationProvider } from '../lib/types';

type CallingProviderId = 'asterisk_freepbx' | 'exotel' | 'vobiz' | 'telnyx' | 'plivo';

const PROVIDERS: { id: CallingProviderId; name: string; note: string }[] = [
  {
    id: 'asterisk_freepbx',
    name: 'Asterisk 22 + FreePBX 17 (Merged AMI/ARI)',
    note: 'One server gives both: FreePBX 17 web UI on top of Asterisk 22. WarmPulse controls calls via AMI/ARI without touching FreePBX-generated .conf files.',
  },
  {
    id: 'exotel',
    name: 'Exotel (India PSTN)',
    note: 'Indian numbers & TRAI/DLT-compliant PSTN bridging via Exotel Connect API.',
  },
  {
    id: 'vobiz',
    name: 'Vobiz (India SIP/PSTN)',
    note: 'Indian DIDs & SIP trunking via webhook / voice bridge.',
  },
  {
    id: 'telnyx',
    name: 'Telnyx SIP (Global)',
    note: 'Global SIP trunking & Call Control v2 API.',
  },
  {
    id: 'plivo',
    name: 'Plivo SIP (Global)',
    note: 'Multi-region SIP & Plivo Voice API.',
  },
];

const CALLING_PROVIDER_IDS = new Set<string>(PROVIDERS.map((p) => p.id));

const DISPOSITIONS = [
  'Connected · Interested',
  'Left Voicemail',
  'Callback Requested',
  'Gatekeeper / Busy',
  'Not a Fit',
];

export function CallsPage({ sub = '' }: { sub?: string }) {
  const [tab, setTab] = useState<'dialer' | 'setup'>(sub === 'setup' ? 'setup' : 'dialer');

  useEffect(() => {
    setTab(sub === 'setup' ? 'setup' : 'dialer');
  }, [sub]);
  const [version, setVersion] = useState(0);
  const [selectedProvider, setSelectedProvider] = useState<CallingProviderId>('asterisk_freepbx');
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

  // Calling Setup form state
  const [setupProvider, setSetupProvider] = useState<CallingProviderId>('asterisk_freepbx');
  const [connName, setConnName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [callerId, setCallerId] = useState('');
  const [defaultExt, setDefaultExt] = useState('100');
  // Asterisk / FreePBX fields
  const [ariUser, setAriUser] = useState('');
  const [amiHost, setAmiHost] = useState('');
  const [amiPort, setAmiPort] = useState('5038');
  const [amiUser, setAmiUser] = useState('');
  const [sipContext, setSipContext] = useState('from-internal');
  const [endpointPrefix, setEndpointPrefix] = useState('PJSIP/');
  // Carrier-specific fields
  const [accountSid, setAccountSid] = useState('');
  const [exotelApiKey, setExotelApiKey] = useState('');
  const [exotelSubdomain, setExotelSubdomain] = useState('api.in.exotel.com');
  const [agentPhone, setAgentPhone] = useState('');
  const [connectionId, setConnectionId] = useState('');
  const [authId, setAuthId] = useState('');
  const [answerUrl, setAnswerUrl] = useState('');
  // Optional AI voice / transcription endpoints
  const [pipecatUrl, setPipecatUrl] = useState('');
  const [livekitUrl, setLivekitUrl] = useState('');
  const [busyConnId, setBusyConnId] = useState<number | null>(null);

  const calls = useAsync(() => getCalls(), [version]);
  const leads = useAsync(() => getLeads(), [version]);
  const integrations = useAsync(() => getIntegrations(), [version]);

  const callingConns = (integrations.data ?? []).filter((c) => CALLING_PROVIDER_IDS.has(c.provider));
  const activePbxConn = callingConns.find((c) => c.provider === selectedProvider && c.enabled);
  const twentyConn = (integrations.data ?? []).find(
    (c) => c.provider === 'twenty_crm' && c.enabled,
  );

  const isUkDial = dialInput.replace(/[^\d+]/g, '').startsWith('+44');
  const ukAiBlocked = isUkDial && (aiVoiceEngine === 'pipecat' || aiVoiceEngine === 'livekit');

  const executeOriginate = async () => {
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
    toast.success(`Call ${res.data.status === 'ringing' ? 'originated via PBX/Carrier' : 'logged manually'} (${res.data.toNumber}).`);
  };

  const handleStartCall = () => {
    if (!activePbxConn) {
      const provName = PROVIDERS.find((p) => p.id === selectedProvider)?.name || 'Calling provider';
      promptConfigure({
        title: `${provName} is not configured yet`,
        description: 'Connect your Asterisk 22 + FreePBX 17 server or SIP/PSTN carrier (Exotel, Vobiz, Telnyx, Plivo) to ring phones directly from WarmPulse.',
        ctaLabel: 'Configure calling now →',
        onConfigure: () => {
          setSetupProvider(selectedProvider);
          navigate('calls', 'setup');
        },
        secondaryLabel: 'Log manual call without PBX',
        onSecondary: () => void executeOriginate(),
      });
      return;
    }
    void executeOriginate();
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

  const handleSaveCallingConfig = async () => {
    const provMeta = PROVIDERS.find((p) => p.id === setupProvider)!;
    const config: Record<string, unknown> = {
      callerId: callerId.trim(),
      defaultExtension: defaultExt.trim() || '100',
    };
    if (pipecatUrl.trim()) config.pipecatUrl = pipecatUrl.trim();
    if (livekitUrl.trim()) config.livekitUrl = livekitUrl.trim();

    if (setupProvider === 'asterisk_freepbx') {
      if (targetUrl.trim()) config.ariUrl = targetUrl.trim();
      if (ariUser.trim()) config.ariUser = ariUser.trim();
      if (amiHost.trim()) config.amiHost = amiHost.trim();
      if (amiPort.trim()) config.amiPort = Number(amiPort) || 5038;
      if (amiUser.trim()) config.amiUser = amiUser.trim();
      config.sipContext = sipContext.trim() || 'from-internal';
      config.endpointPrefix = endpointPrefix.trim() || 'PJSIP/';
    } else if (setupProvider === 'exotel') {
      if (accountSid.trim()) config.accountSid = accountSid.trim();
      if (exotelApiKey.trim()) config.apiKey = exotelApiKey.trim();
      if (exotelSubdomain.trim()) config.subdomain = exotelSubdomain.trim();
      if (agentPhone.trim()) config.agentPhone = agentPhone.trim();
    } else if (setupProvider === 'telnyx') {
      if (connectionId.trim()) config.connectionId = connectionId.trim();
    } else if (setupProvider === 'plivo') {
      if (authId.trim()) config.authId = authId.trim();
      if (answerUrl.trim()) config.answerUrl = answerUrl.trim();
    }

    if (
      !targetUrl.trim() &&
      !apiKey.trim() &&
      !amiHost.trim() &&
      !accountSid.trim() &&
      !connectionId.trim() &&
      !authId.trim()
    ) {
      toast.error('Enter at least a server URL, AMI host, or carrier credentials first.');
      return;
    }

    setBusy(true);
    const res = await createIntegration({
      provider: setupProvider as IntegrationProvider,
      name: connName.trim() || provMeta.name,
      enabled: true,
      targetUrl: targetUrl.trim(),
      apiKey: apiKey.trim(),
      events: [],
      config,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${provMeta.name} saved! Copy your inbound webhook URL or click Test.`);
    setConnName('');
    setTargetUrl('');
    setApiKey('');
    setSelectedProvider(setupProvider);
    setVersion((v) => v + 1);
  };

  const handleTestConn = async (c: IntegrationConnection) => {
    setBusyConnId(c.id);
    const res = await testIntegration(c.id);
    setBusyConnId(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(res.data.detail);
    setVersion((v) => v + 1);
  };

  const handleToggleConn = async (c: IntegrationConnection, enabled: boolean) => {
    const res = await updateIntegration(c.id, { enabled });
    if (!res.ok) return toast.error(res.error);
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
              {activePbxConn ? `${activePbxConn.providerLabel || selectedProvider} Connected` : 'No Live PBX Yet'}
            </Chip>
            <Chip tone={twentyConn ? 'success' : 'neutral'}>
              {twentyConn ? 'Twenty CRM Sync On' : 'Twenty CRM Off'}
            </Chip>
            <button
              type="button"
              className={`btn btn-sm${tab === 'setup' ? ' btn-primary' : ''}`}
              onClick={() => navigate('calls', tab === 'setup' ? '' : 'setup')}
            >
              {tab === 'setup' ? 'Back to Dialer' : 'Configure Calling'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => navigate('integrations', 'crms')}
            >
              {twentyConn ? 'Twenty CRM Active' : 'Setup Twenty CRM →'}
            </button>
          </div>
        }
      />

      <nav className="subtabs" aria-label="Call center views">
        <button
          type="button"
          className={`subtab${tab === 'dialer' ? ' active' : ''}`}
          onClick={() => navigate('calls')}
        >
          Dialer &amp; Call Log ({fmtNumber(calls.data?.length ?? 0)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'setup' ? ' active' : ''}`}
          onClick={() => navigate('calls', 'setup')}
        >
          Calling Setup &amp; Webhooks ({fmtNumber(callingConns.length)})
        </button>
      </nav>

      {tab === 'dialer' && !activePbxConn && (
        <SetupPromptCard
          title={`${PROVIDERS.find((p) => p.id === selectedProvider)?.name || 'Calling provider'} is not configured`}
          description="Set up your PBX or PSTN/SIP carrier credentials so calls ring live instead of staying in manual queue mode."
          ctaLabel="Configure provider →"
          onConfigure={() => {
            setSetupProvider(selectedProvider);
            navigate('calls', 'setup');
          }}
        />
      )}

      {tab === 'setup' ? (
        <div className="crm-split-grid">
          <section className="panel">
            <div className="crm-card-row" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Configure PBX or SIP Carrier</h3>
              <Chip tone="accent">Live API</Chip>
            </div>

            <Field label="Calling provider">
              <select
                value={setupProvider}
                onChange={(e) => setSetupProvider(e.target.value as CallingProviderId)}
              >
                {PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Connection label (optional)">
              <input
                type="text"
                placeholder={PROVIDERS.find((p) => p.id === setupProvider)?.name}
                value={connName}
                onChange={(e) => setConnName(e.target.value)}
              />
            </Field>

            {setupProvider === 'asterisk_freepbx' && (
              <>
                <Field label="Asterisk ARI URL (optional if using AMI)">
                  <input
                    type="url"
                    placeholder="https://pbx.yourdomain.com:8089"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                  />
                </Field>
                <div className="crm-split-grid" style={{ gap: 10 }}>
                  <Field label="ARI Username">
                    <input
                      type="text"
                      placeholder="warmpulse_ari"
                      value={ariUser}
                      onChange={(e) => setAriUser(e.target.value)}
                    />
                  </Field>
                  <Field label="ARI Password / AMI Secret">
                    <input
                      type="password"
                      placeholder="Secret password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="crm-split-grid" style={{ gap: 10 }}>
                  <Field label="AMI Host (if using TCP AMI)">
                    <input
                      type="text"
                      placeholder="pbx.yourdomain.com"
                      value={amiHost}
                      onChange={(e) => setAmiHost(e.target.value)}
                    />
                  </Field>
                  <Field label="AMI Port / Username">
                    <div className="crm-card-row" style={{ gap: 6 }}>
                      <input
                        type="number"
                        style={{ width: 90 }}
                        value={amiPort}
                        onChange={(e) => setAmiPort(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="warmpulse_ami"
                        value={amiUser}
                        onChange={(e) => setAmiUser(e.target.value)}
                      />
                    </div>
                  </Field>
                </div>
                <div className="crm-split-grid" style={{ gap: 10 }}>
                  <Field label="SIP Context">
                    <input
                      type="text"
                      value={sipContext}
                      onChange={(e) => setSipContext(e.target.value)}
                      placeholder="from-internal"
                    />
                  </Field>
                  <Field label="Endpoint Prefix">
                    <input
                      type="text"
                      value={endpointPrefix}
                      onChange={(e) => setEndpointPrefix(e.target.value)}
                      placeholder="PJSIP/"
                    />
                  </Field>
                </div>
              </>
            )}

            {setupProvider === 'exotel' && (
              <>
                <div className="crm-split-grid" style={{ gap: 10 }}>
                  <Field label="Exotel Account SID">
                    <input
                      type="text"
                      placeholder="yourcompany1"
                      value={accountSid}
                      onChange={(e) => setAccountSid(e.target.value)}
                    />
                  </Field>
                  <Field label="API Subdomain">
                    <input
                      type="text"
                      placeholder="api.in.exotel.com"
                      value={exotelSubdomain}
                      onChange={(e) => setExotelSubdomain(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="crm-split-grid" style={{ gap: 10 }}>
                  <Field label="Exotel API Key">
                    <input
                      type="text"
                      placeholder="API Key"
                      value={exotelApiKey}
                      onChange={(e) => setExotelApiKey(e.target.value)}
                    />
                  </Field>
                  <Field label="Exotel API Token">
                    <input
                      type="password"
                      placeholder="API Token"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Agent Phone Number (rings your rep first)">
                  <input
                    type="text"
                    placeholder="+919876543210"
                    value={agentPhone}
                    onChange={(e) => setAgentPhone(e.target.value)}
                  />
                </Field>
              </>
            )}

            {setupProvider === 'telnyx' && (
              <>
                <Field label="Telnyx API v2 Key">
                  <input
                    type="password"
                    placeholder="KEY01..."
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </Field>
                <Field label="Call Control Connection ID">
                  <input
                    type="text"
                    placeholder="1234567890123456789"
                    value={connectionId}
                    onChange={(e) => setConnectionId(e.target.value)}
                  />
                </Field>
              </>
            )}

            {setupProvider === 'plivo' && (
              <>
                <div className="crm-split-grid" style={{ gap: 10 }}>
                  <Field label="Plivo Auth ID">
                    <input
                      type="text"
                      placeholder="MA..."
                      value={authId}
                      onChange={(e) => setAuthId(e.target.value)}
                    />
                  </Field>
                  <Field label="Plivo Auth Token">
                    <input
                      type="password"
                      placeholder="Auth Token"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Answer XML URL (optional)">
                  <input
                    type="url"
                    placeholder="https://warmpulse.tech/api/webhooks/calls/..."
                    value={answerUrl}
                    onChange={(e) => setAnswerUrl(e.target.value)}
                  />
                </Field>
              </>
            )}

            {setupProvider === 'vobiz' && (
              <>
                <Field label="Vobiz Voice Bridge URL">
                  <input
                    type="url"
                    placeholder="https://api.vobiz.in/v1/calls"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                  />
                </Field>
                <Field label="Vobiz API Key / Secret">
                  <input
                    type="password"
                    placeholder="API Key"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </Field>
              </>
            )}

            <div className="crm-split-grid" style={{ gap: 10 }}>
              <Field label="Caller ID / ExoPhone / DID">
                <input
                  type="text"
                  placeholder="+9180XXXXXXXX"
                  value={callerId}
                  onChange={(e) => setCallerId(e.target.value)}
                />
              </Field>
              <Field label="Default SIP Extension">
                <input
                  type="text"
                  placeholder="100"
                  value={defaultExt}
                  onChange={(e) => setDefaultExt(e.target.value)}
                />
              </Field>
            </div>

            <div className="crm-split-grid" style={{ gap: 10 }}>
              <Field label="Pipecat AI Voice URL (optional)">
                <input
                  type="url"
                  placeholder="https://voice.yourdomain.com/pipecat"
                  value={pipecatUrl}
                  onChange={(e) => setPipecatUrl(e.target.value)}
                />
              </Field>
              <Field label="LiveKit Voice URL (optional)">
                <input
                  type="url"
                  placeholder="wss://livekit.yourdomain.com"
                  value={livekitUrl}
                  onChange={(e) => setLivekitUrl(e.target.value)}
                />
              </Field>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleSaveCallingConfig()}
            >
              {busy ? 'Saving…' : 'Save Calling Provider'}
            </button>
          </section>

          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Configured Calling Providers ({fmtNumber(callingConns.length)})</h3>
            {integrations.loading && !integrations.data ? (
              <Skeleton rows={3} height={60} />
            ) : !callingConns.length ? (
              <EmptyState title="No calling provider connected yet">
                Add Asterisk 22 + FreePBX 17, Exotel, Vobiz, Telnyx, or Plivo on the left to enable live origination and get your inbound Deepgram / ARI webhook URL.
              </EmptyState>
            ) : (
              <div className="crm-list-stack">
                {callingConns.map((c) => {
                  const webhookUrl = c.webhookToken
                    ? `${window.location.origin}/api/webhooks/calls/${c.webhookToken}/`
                    : '';
                  const cfg = (c.config || {}) as Record<string, unknown>;
                  return (
                    <article key={c.id} className="task-card">
                      <div className="crm-card-row">
                        <strong>{c.name || c.providerLabel || c.provider}</strong>
                        <Chip tone={c.enabled ? 'success' : 'neutral'}>
                          {c.enabled ? 'Active' : 'Paused'}
                        </Chip>
                        {c.apiKeyMasked && <small className="muted">Key: {c.apiKeyMasked}</small>}
                        <div style={{ marginLeft: 'auto' }}>
                          <Toggle
                            checked={c.enabled}
                            onChange={(next) => void handleToggleConn(c, next)}
                            label={`Enable ${c.name}`}
                          />
                        </div>
                      </div>
                      {(c.targetUrl || Boolean(cfg.amiHost) || Boolean(cfg.accountSid) || Boolean(cfg.callerId)) && (
                        <small className="muted">
                          {[
                            c.targetUrl,
                            cfg.amiHost ? `AMI: ${String(cfg.amiHost)}:${String(cfg.amiPort || 5038)}` : '',
                            cfg.accountSid ? `SID: ${String(cfg.accountSid)}` : '',
                            cfg.callerId ? `Caller ID: ${String(cfg.callerId)}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      )}
                      {webhookUrl && (
                        <div className="crm-webhook-copy">
                          <code>{webhookUrl}</code>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(webhookUrl);
                              toast.success('Copied inbound Call / Deepgram webhook URL.');
                            }}
                          >
                            Copy webhook
                          </button>
                        </div>
                      )}
                      {c.lastSyncedAt && (
                        <small className="muted">Last verified: {fmtDateTime(c.lastSyncedAt)}</small>
                      )}
                      {c.lastError && <small className="danger-text">Error: {c.lastError}</small>}
                      <div className="task-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busyConnId === c.id}
                          onClick={() => void handleTestConn(c)}
                        >
                          {busyConnId === c.id ? 'Testing…' : 'Test Connection'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={async () => {
                            const r = await deleteIntegration(c.id);
                            if (!r.ok) return toast.error(r.error);
                            setVersion((v) => v + 1);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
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
                  onClick={handleStartCall}
                >
                  {busy ? 'Dialing…' : activePbxConn ? 'Originate via PBX / Carrier' : 'Configure & Start Call'}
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
                {PROVIDERS.map((p) => {
                  const connected = callingConns.some((c) => c.provider === p.id && c.enabled);
                  return (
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
                        {connected && <Chip tone="success">Connected</Chip>}
                      </div>
                      <small className="muted">{p.note}</small>
                    </label>
                  );
                })}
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
                    {c.transcript && (
                      <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                        Transcript: {c.transcript.slice(0, 220)}
                        {c.transcript.length > 220 ? '…' : ''}
                      </small>
                    )}
                    {c.error && <small className="danger-text">{c.error}</small>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
