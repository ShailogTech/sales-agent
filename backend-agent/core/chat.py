"""
Responder (Chatbot) reply generation.

When the AI provider is configured (Settings → AI Key), the Responder
makes a real LLM call using the Responder AgentConfig prompts + model
and injects live CRM context so the answers are grounded.

Replies are humanized (chat-style, no markdown) and match the user's
language — Tanglish (Tamil in English letters) gets Tanglish back,
Tamil script gets Tamil, English gets English.

Falls back to keyword-based replies when no key is set, so the system
always works without an external API.
"""

import json
import logging
import re

from .ai import llm_available, llm_complete
from .models import (AgentConfig, AppSettings, ChatMessage, EmailDraft, Lead, Mailbox,
                     OutreachTask, PipelineRun, Potential, Reply, WhatsAppMessage)

log = logging.getLogger(__name__)

FALLBACK_REPLIES = [
    'Got it — noted for the next pipeline run 👍',
    'Okay, I\'ll keep that in mind for the next cycle.',
    'Sure thing. Anything else you want me to look at?',
]

# ------------------------------------------------------------------
# Language detection — Tanglish / Tamil / English
# ------------------------------------------------------------------

TAMIL_SCRIPT = re.compile(r'[\u0B80-\u0BFF]')

# one distinctive hit is enough to switch to Tanglish
_TANGLISH_STRONG = {
    'machan', 'machi', 'machu', 'anna', 'akka', 'thambi', 'thala', 'mama',
    'vanakkam', 'vanakam', 'epdi', 'eppadi', 'eppdi', 'irukka', 'iruke',
    'iruku', 'irukken', 'irunthu', 'illana', 'illai', 'panra', 'pannra',
    'panren', 'panni', 'pannitu', 'pannutu', 'pannalama', 'pannanum',
    'semma', 'romba', 'konjam', 'innum', 'ippo', 'ipo', 'sollu', 'sollunga',
    'nanri', 'nandri', 'apdi', 'appadi', 'ipdi', 'indha', 'intha',
    'kandippa', 'vandha', 'yeppo', 'eppo', 'enna', 'yen', 'yenna',
    'poganum', 'venum', 'vendam', 'irukum', 'varala', 'pothum', 'kashtam',
    'seriya', 'vapla', 'yeppothu', 'innum',
}

# chat-style particles — need two different ones so plain English doesn't trip it
_TANGLISH_WEAK = {'da', 'di', 'pa', 'ba', 'va', 'vaa', 'po', 'ya', 'u', 'dhan', 'than', 'la'}


def detect_language_style(text):
    """'tamil' | 'tanglish' | 'english' — drives the reply language."""
    if TAMIL_SCRIPT.search(text):
        return 'tamil'
    tokens = set(re.findall(r"[a-z']+", text.lower()))
    if tokens & _TANGLISH_STRONG:
        return 'tanglish'
    if len(tokens & _TANGLISH_WEAK) >= 2:
        return 'tanglish'
    return 'english'


LANGUAGE_RULES = {
    'tanglish': (
        'The user writes in Tanglish — Tamil typed in English letters mixed with English '
        '(like "machan, epdi irukka" or "ena da panrom"). Reply in the SAME natural Tanglish: '
        'warm, casual, WhatsApp-style. Keep business words (leads, pipeline, email, draft, score) '
        'in English inside the Tamil flow, exactly how Chennai folks actually type.'
    ),
    'tamil': (
        'The user writes in Tamil script. Reply in Tamil script, friendly and conversational. '
        'Keep business words (leads, pipeline, email, draft, score) in English.'
    ),
    'english': (
        'Reply in friendly, natural English — casual like a colleague on chat, not a manual.'
    ),
}


def _humanize(text):
    """Strip the bot tells: 'REPLY:' prefixes, markdown bold/headings."""
    if not text:
        return text
    t = text.strip()
    t = re.sub(r'^\s*(reply|answer|response|responder)\s*[:\-–]\s*', '', t, flags=re.I)
    t = t.replace('**', '').replace('__', '').replace('###', '')
    t = re.sub(r'^\s*#\s+', '', t, flags=re.M)
    return t.strip()


def _crm_snapshot():
    """Build a compact CRM context string for the LLM."""
    leads = Lead.objects.order_by('-created_at')[:5]
    potentials = Potential.objects.order_by('-created_at')[:5]
    drafts_pending_qs = EmailDraft.objects.filter(status=EmailDraft.Statuses.DRAFT)
    drafts_pending = drafts_pending_qs.count()
    drafts_sent = EmailDraft.objects.filter(status=EmailDraft.Statuses.SENT).count()
    pending_names = list(drafts_pending_qs.values_list('company', 'to_email')[:10])

    lead_lines = [f'  - {l.company} ({l.industry}, score {l.score}, {"website" if l.has_website else "NO website"})' for l in leads]
    pot_lines = [f'  - {p.company}: {p.opportunity} ({p.value}, {p.get_stage_display()})' for p in potentials]
    from .inbox import replies_digest

    return (
        f'CRM SNAPSHOT:\n'
        f'Total: {Lead.objects.count()} leads, {Potential.objects.count()} potentials, '
        f'{Reply.objects.count()} replies, {drafts_pending} draft(s) pending, {drafts_sent} sent.\n'
        f'Recent leads:\n' + '\n'.join(lead_lines or ['  (none)']) + '\n'
        f'Recent potentials:\n' + '\n'.join(pot_lines or ['  (none)']) + '\n'
        f'Prospect replies (read from the mailboxes; an answer goes out only after the user '
        f'approves it on the Replies page):\n{replies_digest()}\n'
        f'Outreach: {drafts_pending} cold email(s) awaiting approval, {drafts_sent} sent.\n'
        f'Drafts awaiting approval (company <email>): '
        + (', '.join(f'{c} <{e}>' for c, e in pending_names) if pending_names else '(none)')
    )


def _responder_config():
    """Load the Responder agent's config (prompts + model)."""
    return AgentConfig.objects.filter(agent='responder').first()


def _workspace_snapshot():
    """Compact live workspace state (targeting, schedule, mailboxes, outbox, tasks)."""
    from . import outbox
    s = AppSettings.load()
    now = outbox.timezone.now()
    mbs = list(Mailbox.objects.all())
    mb_lines = []
    for mb in mbs:
        state = 'paused' if outbox.is_paused(mb, now) else ('active' if mb.is_active else 'inactive')
        reason = f' ({mb.paused_reason})' if state == 'paused' and mb.paused_reason else ''
        mb_lines.append(f'{mb.from_email or mb.smtp_user}: {state}{reason}')
    queued = EmailDraft.objects.filter(status=EmailDraft.Statuses.QUEUED).count()
    open_tasks = OutreachTask.objects.filter(status='open').count()
    wa_drafts = WhatsAppMessage.objects.filter(status='draft').count()
    last_run = PipelineRun.objects.order_by('-id').first()
    last_run_str = (
        f'Search #{last_run.id} ({last_run.leads_created} leads, {last_run.replies_created} drafts)'
        if last_run else 'none yet'
    )
    sched = f'automatic ({s.run_frequency})' if s.runs_enabled else 'manual only'
    return (
        'WORKSPACE STATE:\n'
        f'Targeting: industries={s.target_industries or "default"} | '
        f'cities={s.target_cities or "any"} | countries={s.target_countries or "worldwide"} | mode={s.icp_mode or "buyer"}\n'
        f'Search schedule: {sched} | Last search: {last_run_str}\n'
        f'Mailboxes ({len(mbs)}): {", ".join(mb_lines) if mb_lines else "none connected"}\n'
        f'Outbox queued: {queued} | Open manual tasks: {open_tasks} | Pending WhatsApp approvals: {wa_drafts}'
    )


def _recent_history(user, current_text, limit=10):
    """Prior conversation turns for multi-turn LLM context."""
    if user is None or getattr(user, 'is_anonymous', True):
        return []
    rows = list(ChatMessage.objects.filter(user=user).order_by('-id')[:limit + 1])
    rows.reverse()
    # views.chat saves the incoming user_msg before calling responder_reply; drop it so it isn't sent twice
    if rows and rows[-1].role == 'user' and rows[-1].text == current_text:
        rows = rows[:-1]
    return [{'role': r.role, 'content': r.text} for r in rows[-limit:]]


def _llm_reply(text, turn=0, user=None):
    """Generate a Responder answer via the configured LLM provider."""
    from .guide import PRODUCT_KB
    cfg = _responder_config()
    settings = AppSettings.load()

    system = (cfg.system_prompt if cfg and cfg.system_prompt else
              'You are the Chatbot assistant for the '
              f'{settings.company_name or "WarmPulse"} workspace.')
    negative = cfg.negative_prompt if cfg else ''

    style = (
        'Answer any question the owner asks clearly, accurately, and naturally like a helpful '
        'teammate. Keep replies concise unless they ask for detail, use plain text (no **bold** '
        'or # headings; simple "•" bullets are fine when listing items). '
        'Never start with "REPLY:" or similar labels. '
        'CRITICAL HONESTY RULE: this reply is CONVERSATIONAL ONLY — you have NOT executed '
        'anything. Never claim you changed, saved, or sent anything unless the action layer '
        'already did it before this reply. If they want to trigger an action, tell them the exact '
        'command or where to click. '
        f'{LANGUAGE_RULES[detect_language_style(text)]}'
    )
    system = (
        f'{system}\n\nSTYLE RULES: {style}\n\n'
        f'PRODUCT GUIDE (use this to answer "how do I..." questions):\n{PRODUCT_KB[:3500]}'
    )

    crm_context = _crm_snapshot()
    ws_context = _workspace_snapshot()
    history = _recent_history(user, text)

    prompt = (
        f'{crm_context}\n\n{ws_context}\n\n'
        f'Company: {settings.company_name or "the team"}\n'
        f'Services: {", ".join(settings.services or []) or "not set yet"}\n\n'
        f'{("RULES TO AVOID: " + negative + chr(10)) if negative else ""}'
        f'OWNER QUESTION: {text}\n\n'
        f'Respond in the user\'s own language and style (see STYLE RULES).'
    )

    model = cfg.model if cfg else ''
    result = llm_complete(prompt, system=system, model=model, history=history)
    if result:
        return _humanize(result)

    # LLM call failed — fall through to keyword logic
    return None


def _keyword_reply(text, turn=0):
    """Keyword-based fallback when the LLM is unavailable."""
    q = text.lower()
    settings = AppSettings.load()
    style = detect_language_style(text)

    def n(items):
        return len(items)

    if re.search(r'\b(hi|hello|hey|vanakkam)\b', q):
        leads, potentials, replies = n(Lead.objects.all()), n(Potential.objects.all()), n(Reply.objects.all())
        if style == 'tanglish':
            return (
                f'Vanakkam! 😄 Pipeline nalla run aguthu — CRM la {leads} leads, '
                f'{potentials} potentials iruku. Enna venum, sollu!'
            )
        if style == 'tamil':
            return (
                f'வணக்கம்! பைப்லைன் நன்றாக இயங்குகிறது — CRM-ல் {leads} leads, '
                f'{potentials} potentials உள்ளன. என்ன வேண்டும்?'
            )
        return (
            f'Hey! Pipeline\'s running nicely — {leads} leads and {potentials} potentials '
            f'in the CRM right now. What\'s up?'
    )

    if any(w in q for w in ('lead', 'company', 'search', 'scrape', 'discover')):
        recent = list(Lead.objects.order_by('-created_at')[:3])
        if recent:
            names = ', '.join(f'{l.company} ({l.score})' for l in recent)
            return (
                f'Latest {len(recent)} leads: {names}. They\'re scored and queued for email drafting.'
            )
        return 'No leads yet — trigger a pipeline run and I\'ll go find some companies.'

    if any(w in q for w in ('approval', 'approvals', 'pending', 'waiting', 'approve', 'queue')):
        pending = list(EmailDraft.objects.filter(status=EmailDraft.Statuses.DRAFT)
                       .values_list('company', 'to_email')[:8])
        if pending:
            names = ', '.join(f'{c} <{e}>' for c, e in pending)
            more = EmailDraft.objects.filter(status=EmailDraft.Statuses.DRAFT).count() - len(pending)
            extra = f' (+{more} more)' if more > 0 else ''
            return (f'{len(pending)} draft(s) waiting for your approval{extra}: {names}. '
                    'Say "approve all drafts" to send everything, or name one company.')
        return 'Nothing is waiting — the approval queue is empty. Run a cycle and I\'ll draft the next batch.'

    if any(w in q for w in ('email', 'copy', 'pitch', 'draft', 'message')):
        latest = Lead.objects.filter(profiled=True).order_by('-created_at').first()
        if latest:
            return (
                f'Copywright drafts personalized first-touch emails for every profiled lead. '
                f'Latest target: {latest.company} ({latest.industry}). One value proposition, one CTA, under 120 words.'
            )
        return 'Copywright has no profiled leads yet — run the pipeline first.'

    if 'reply' in q or 'repl' in q or 'respond' in q or 'answer' in q:
        from .inbox import replies_digest
        return (replies_digest() + '\nOpen the Replies page to read them and approve the '
                'suggested answers — nothing is sent to a prospect until you approve it.')

    if any(w in q for w in ('run', 'schedule', 'frequent', 'next')):
        freq = settings.get_run_frequency_display()
        state = 'running' if settings.runs_enabled else 'paused'
        return f'The pipeline runs {freq.lower()} and it\'s currently {state}. You can also fire a cycle right now from the dashboard\'s Run button.'

    if any(w in q for w in ('potential', 'opportunit', 'deal', 'value', 'pipeline')):
        potentials = Potential.objects.all()
        total = 0
        for p in potentials:
            digits = ''.join(ch for ch in p.value if ch.isdigit())
            total += int(digits) if digits else 0
        if potentials.exists():
            biggest = potentials.order_by('-created_at').first()
            return (
                f'POTENTIAL currently holds {potentials.count()} opportunities worth '
                f'${total:,} combined. Latest: {biggest.company} — {biggest.opportunity} ({biggest.value}).'
            )
        return 'No potential opportunities yet — Profile flags them once leads score above 78.'

    return FALLBACK_REPLIES[turn % len(FALLBACK_REPLIES)]


def responder_reply(text, turn=0, user=None):
    """Return the Responder's answer for a user message.

    Agentic: first tries to detect + execute an action (run cycle, approve/
    reject draft, delete lead, set cadence, send report), then phrases the
    result in the user's language.  Risky actions wait for an explicit "yes". Falls back to conversation, then keywords.
    """
    from .actions import handle_command  # late import — pipeline is heavy

    try:
        result = handle_command(text, user)
    except Exception as exc:
        log.warning('chat action failed (%s): %s', text, exc)
        result = 'That action failed on the server — check the logs.'
    if result:
        if 'Reply "yes"' in result:
            return result  # confirmation prompts go out verbatim
        return _phrase_reply(text, result)

    if llm_available():
        try:
            result = _llm_reply(text, turn, user=user)
            if result:
                return result
        except Exception as exc:
            log.warning('LLM Responder failed, falling back to keywords: %s', exc)

    return _keyword_reply(text, turn)


def _phrase_reply(text, action_result):
    """Have Gemini phrase the action result in the user's language/style;
    plain result text when no AI key is set."""
    if not llm_available():
        return action_result
    system = (
        'You executed an action in a sales-agent app on the user\'s request. '
        'Tell them what happened, in ONE or TWO short friendly sentences, plain text, '
        'no markdown. Stay exactly faithful to the result — add no new claims. '
        f'{LANGUAGE_RULES[detect_language_style(text)]}'
    )
    try:
        phrased = llm_complete(
            f'USER ASKED: {text}\n\nACTION RESULT: {action_result}\n\n'
            f'Tell the user the outcome briefly.',
            system=system, timeout=45)
        return _humanize(phrased) or action_result
    except Exception:
        return action_result
