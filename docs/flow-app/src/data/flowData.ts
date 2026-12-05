export interface EngineNode {
  id: string;
  lane: 'lead' | 'warm' | 'shared';
  label: string;
  sub: string;
  agentTag?: string;
  detail: string;
  screen: string;
  x: number;
  y: number;
}

export const ENGINE_NODES: EngineNode[] = [
  {
    id: 'peer-net',
    lane: 'warm',
    label: 'Peer Inbox Network',
    sub: 'Real workspaces',
    agentTag: 'FastAPI + Celery',
    detail: 'Connected mailboxes exchange realistic business conversations with other verified peer inboxes on a randomized daily schedule.',
    screen: 'Warmup',
    x: 110,
    y: 95,
  },
  {
    id: 'spam-rescue',
    lane: 'warm',
    label: 'Open, Reply & Rescue',
    sub: 'Spam → Primary',
    agentTag: 'IMAP Worker',
    detail: 'Peers open messages, reply in-thread, mark important, and pull any misplaced email out of Spam back into the primary inbox.',
    screen: 'Warmup → Placement',
    x: 330,
    y: 95,
  },
  {
    id: 'mailbox',
    lane: 'shared',
    label: 'Your Connected Mailbox',
    sub: 'Shared reputation',
    agentTag: 'SMTP + IMAP',
    detail: 'One verified mailbox powers both engines: Warmup builds sender trust continuously while the Lead Agent spends that trust on real prospects.',
    screen: 'Settings → Mailboxes / Mail',
    x: 555,
    y: 175,
  },
  {
    id: 'search-vet',
    lane: 'lead',
    label: 'Find & Research',
    sub: 'Web + Maps + Fit score',
    agentTag: 'SEARCH → PROFILE',
    detail: 'Searches web and maps for buyers matching your saved targeting, filters out competitors, scrapes each site, and scores fit.',
    screen: 'Leads',
    x: 110,
    y: 255,
  },
  {
    id: 'copywrite',
    lane: 'lead',
    label: 'Personalize Draft',
    sub: 'Template + AI context',
    agentTag: 'COPYWRITER',
    detail: 'Starts from your template and writes a 1-to-1 cold email referencing concrete details from the prospect company website.',
    screen: 'To do → Approvals',
    x: 330,
    y: 255,
  },
  {
    id: 'approval-gate',
    lane: 'lead',
    label: 'Human Approval Gate',
    sub: 'Web or WhatsApp',
    agentTag: 'REQUIRED',
    detail: 'Zero cold emails leave without your explicit approval. Review, edit, approve, or reject in the web queue or via WhatsApp.',
    screen: 'To do → Approvals',
    x: 775,
    y: 255,
  },
  {
    id: 'inbox-land',
    lane: 'shared',
    label: 'Customer Primary Inbox',
    sub: 'Paced send + Replies',
    agentTag: 'OUTBOX → RESPONDER',
    detail: 'Approved emails trickle out during business hours. Incoming replies are classified automatically, while quiet leads enter follow-ups.',
    screen: 'Activity & To do → Replies',
    x: 965,
    y: 175,
  },
];

export interface PipelineStepData {
  step: number;
  id: string;
  title: string;
  agent: string;
  where: string;
  headline: string;
  summary: string;
  bullets: string[];
}

export const PIPELINE_STEPS: PipelineStepData[] = [
  {
    step: 1,
    id: 'find',
    title: 'Find buyers',
    agent: 'ORCHESTRATOR → SEARCH',
    where: 'Top bar · Find new customers',
    headline: 'Multi-engine discovery sweep without competitor noise',
    summary: 'WarmPulse builds search queries from who you sell to, sweeps web and map listings, skips duplicates already in your CRM, and strips peer/competitor domains automatically.',
    bullets: [
      'Gated by your saved business profile so blank accounts never pull random leads',
      'Filters out peers and competitors selling the same service as you',
      'Respects search engine cooldowns automatically if rate-limited',
    ],
  },
  {
    step: 2,
    id: 'research',
    title: 'Research & score',
    agent: 'PROFILE AGENT',
    where: 'Sidebar → Leads',
    headline: 'Reads every company website before writing a single word',
    summary: 'For every discovered company, WarmPulse fetches its pages, extracts public contact emails and phone numbers, summarizes what they actually do, and calculates an ICP fit score.',
    bullets: [
      'High-scoring companies promote automatically to your Potential deals board',
      'Extracts public email, phone number, city, and business summary',
      'Rejects parked domains, directories, and irrelevant industries',
    ],
  },
  {
    step: 3,
    id: 'write',
    title: 'Write personal draft',
    agent: 'COPYWRITER AGENT',
    where: 'Settings → Email templates',
    headline: 'Your base template, tailored to each company',
    summary: 'Using your workspace AI (built-in or your own key), WarmPulse adapts your template to reference real specifics from the prospect website—never generic mail-merge.',
    bullets: [
      'Uses your saved offer, tone, and custom AI instructions',
      'Falls back cleanly to your exact template if AI is turned off',
      'Attaches one-click unsubscribe headers for compliance',
    ],
  },
  {
    step: 4,
    id: 'approve',
    title: 'You approve',
    agent: 'HUMAN GATE',
    where: 'To do → Approvals (or WhatsApp)',
    headline: 'Nothing is ever sent behind your back',
    summary: 'Every cold draft lands in Approvals first. Read it, tweak a line if you want, and click Approve—or approve straight from your phone via WhatsApp.',
    bullets: [
      'Edit subject or body inline right before approving',
      'Approve or reject individually or work through the batch',
      'Optional WhatsApp sidecar lets owners approve drafts from their phone',
    ],
  },
  {
    step: 5,
    id: 'send',
    title: 'Paced send',
    agent: 'OUTBOX WORKER',
    where: 'Sidebar → Activity',
    headline: 'Spaced naturally through your mailbox business hours',
    summary: 'Approved drafts enter the Outbox queue and leave from your connected mailbox one by one with human-like spacing, respecting daily caps and mailbox health.',
    bullets: [
      'Rotates across active workspace mailboxes within daily send caps',
      'Auto-pauses a mailbox for 24h if SMTP/IMAP becomes unreachable',
      'Enrolls the lead into your follow-up sequence the moment the email sends',
    ],
  },
];

export interface WorkspaceScreenItem {
  key: string;
  name: string;
  group: string;
  tagline: string;
  whatHappens: string[];
  connectsTo: string;
}

export const WORKSPACE_SCREENS: WorkspaceScreenItem[] = [
  {
    key: 'home',
    name: 'Home',
    group: 'Command',
    tagline: 'Your daily pulse, setup checklist, and one-click search trigger.',
    whatHappens: [
      'Shows live setup progress and unlocks lead search once business + audience are saved',
      'Displays waiting approvals, unread replies, and recent search results at a glance',
      'Lets you kick off a manual discovery sweep anytime',
    ],
    connectsTo: 'Feeds into Settings and To do',
  },
  {
    key: 'todo',
    name: 'To do',
    group: 'Action Queue',
    tagline: 'One unified action queue with three focused tabs: Approvals, Replies, and Tasks.',
    whatHappens: [
      'Approvals: review, edit, and approve outgoing cold emails and WhatsApp drafts',
      'Replies: read sorted prospect responses and approve suggested AI answers',
      'Tasks: copy prepared notes and click straight into LinkedIn, WhatsApp, or phone calls',
    ],
    connectsTo: 'Moves items to Outbox & Activity',
  },
  {
    key: 'leads',
    name: 'Leads',
    group: 'CRM',
    tagline: 'Every discovered company, its website summary, fit score, and deal stage.',
    whatHappens: [
      'Browse all researched leads or switch to the Kanban deal board (Won / Lost / Active)',
      'Open any lead drawer to inspect contact info, thread history, and sequence status',
      'Mark a company Do Not Contact to immediately halt all outreach',
    ],
    connectsTo: 'Populated by Search & Profile agents',
  },
  {
    key: 'activity',
    name: 'Activity',
    group: 'Telemetry',
    tagline: 'Transparent log of every search run, draft written, and email queued or sent.',
    whatHappens: [
      'Tracks each search run with companies found, vetted, and drafted',
      'Shows live Outbox queue pacing and delivery timestamps',
      'Surfaces rate-limit cooldowns or paused mailbox notices clearly',
    ],
    connectsTo: 'Mirrors the 8 PM IST daily email report',
  },
  {
    key: 'assistant',
    name: 'Assistant',
    group: 'Conversational Ops',
    tagline: 'Control your workspace and ask live CRM questions in plain English.',
    whatHappens: [
      'Ask "how many replies came in today?" or "who should I follow up with?"',
      'Run commands like "find new customers" or "pause automatic searches"',
      'Grounded strictly in live workspace state—never invents actions it did not run',
    ],
    connectsTo: 'Reads live CRM, Outbox, and Settings state',
  },
  {
    key: 'warmup',
    name: 'Warmup',
    group: 'Deliverability',
    tagline: 'Sender reputation score, inbox-vs-spam placement, and peer network activity.',
    whatHappens: [
      'Monitors per-mailbox health score, daily warmup volume, and spam rescues',
      'Shows live feed of peer sends, opens, and thread replies',
      'Exports deliverable PDF warmup reports and surfaces deliverability alerts',
    ],
    connectsTo: 'Powered by FastAPI peer-inbox network',
  },
  {
    key: 'mail',
    name: 'Mail',
    group: 'Webmail',
    tagline: 'Built-in IMAP webmail client for your connected outreach mailboxes.',
    whatHappens: [
      'Read folders, inspect full threads, and send manual replies without leaving WarmPulse',
      'Renders emails inside a sandboxed frame that blocks tracking pixels',
      'Strictly isolated per workspace so tenant mail never crosses boundaries',
    ],
    connectsTo: 'Uses connected SMTP/IMAP mailboxes',
  },
  {
    key: 'settings',
    name: 'Settings',
    group: 'Configuration',
    tagline: 'Business profile, buyer targeting, mailboxes, templates, sequences, and security.',
    whatHappens: [
      'Website Fetch button reads your site and auto-fills what you sell and who to target',
      'Configure multi-step follow-up delays, optional WhatsApp sidecar, and 8 PM IST reports',
      'Manage Indian/US/GB number & date formats, optional TOTP 2FA, and plan billing',
    ],
    connectsTo: 'Governs every agent and schedule',
  },
];
