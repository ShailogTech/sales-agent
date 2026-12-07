"""Process Automation — Event -> Condition -> Action trigger rules engine."""

import logging
from django.db.models import F
from django.utils import timezone

from .models import (AppSettings, AutomationLog, AutomationRule, Enrollment,
                     OutreachTask, Potential, WhatsAppMessage, WorkspaceNotification)

log = logging.getLogger(__name__)

# Ready-made one-click playbook templates for Process Automation -> Triggers
RULE_TEMPLATES = [
    {
        'key': 'high-score-linkedin-crm',
        'name': 'High-fit lead (≥ 80) → Create LinkedIn task & push to CRM',
        'description': 'Whenever a newly researched lead scores 80+, queue a LinkedIn connection task and sync to connected CRMs.',
        'event': AutomationRule.Events.LEAD_HIGH_SCORE,
        'conditions': {'minScore': 80},
        'actions': [
            {'type': 'create_task', 'channel': 'linkedin', 'priority': 'high',
             'title': 'Connect on LinkedIn · {{company}}',
             'message': 'Hi, came across {{company}} and shared a few tailored ideas by email—happy to connect here.'},
            {'type': 'push_crm'},
            {'type': 'notify', 'title': 'High-fit buyer found: {{company}}'},
        ],
    },
    {
        'key': 'interested-reply-playbook',
        'name': 'Interested email reply → Move deal to Qualified & alert team',
        'description': 'Promotes interested replies on your deal board, creates a high-priority follow-up task, and fires webhooks/Slack.',
        'event': AutomationRule.Events.REPLY_RECEIVED,
        'conditions': {'replyIntent': 'interested'},
        'actions': [
            {'type': 'change_deal_stage', 'stage': 'qualified'},
            {'type': 'create_task', 'channel': 'call', 'priority': 'high',
             'title': 'Call interested prospect · {{company}}',
             'message': 'Prospect replied positively — follow up quickly while warm.'},
            {'type': 'send_webhook'},
            {'type': 'notify', 'title': 'Interested reply from {{company}}'},
        ],
    },
    {
        'key': 'whatsapp-reply-alert',
        'name': 'Inbound WhatsApp message → Notify workspace & fire webhook',
        'description': 'Alerts your team immediately when a prospect messages your linked OpenWA number.',
        'event': AutomationRule.Events.WHATSAPP_RECEIVED,
        'conditions': {},
        'actions': [
            {'type': 'change_deal_stage', 'stage': 'qualified'},
            {'type': 'send_webhook'},
        ],
    },
    {
        'key': 'meeting-booked-stop',
        'name': 'Meeting booked → Stop sequences & advance deal to Negotiation',
        'description': 'Halts remaining cold follow-ups automatically and moves the deal into Negotiation.',
        'event': AutomationRule.Events.MEETING_BOOKED,
        'conditions': {},
        'actions': [
            {'type': 'stop_sequences'},
            {'type': 'change_deal_stage', 'stage': 'negotiation'},
            {'type': 'send_webhook'},
        ],
    },
    {
        'key': 'deal-won-celebrate',
        'name': 'Deal marked Won → Stop outreach, push to CRM & notify Slack',
        'description': 'Cleans up any open tasks/sequences and broadcasts closed-won deals to Slack/Teams/CRM.',
        'event': AutomationRule.Events.DEAL_STAGE_CHANGED,
        'conditions': {'dealStage': 'won'},
        'actions': [
            {'type': 'stop_sequences'},
            {'type': 'push_crm'},
            {'type': 'send_webhook'},
            {'type': 'notify', 'title': 'Deal Won: {{company}}!'},
        ],
    },
    {
        'key': 'email-sent-whatsapp-draft',
        'name': 'Cold email sent (score ≥ 85) → Queue WhatsApp draft for approval',
        'description': 'Prepares a companion WhatsApp draft (still requiring your human approval) for top-scoring leads.',
        'event': AutomationRule.Events.EMAIL_SENT,
        'conditions': {'minScore': 85},
        'actions': [
            {'type': 'queue_whatsapp_draft',
             'message': 'Hi {{company}} team, just sent over a short note via email—let me know if sharing here is easier. Reply STOP anytime.'},
        ],
    },
    {
        'key': 'call-completed-twenty-crm',
        'name': 'Call completed → Push to Twenty CRM & notify team',
        'description': 'Syncs completed Asterisk/FreePBX or carrier calls to connected CRMs and triggers downstream webhooks.',
        'event': AutomationRule.Events.CALL_COMPLETED,
        'conditions': {},
        'actions': [
            {'type': 'push_crm'},
            {'type': 'send_webhook'},
            {'type': 'notify', 'title': 'Call logged with {{company}}'},
        ],
    },
]


def _render_vars(template_str, lead, extra):
    company = (lead.company if lead else '') or extra.get('company') or 'Company'
    website = (lead.website if lead else '') or extra.get('website') or 'your site'
    s = AppSettings.load()
    sender = (getattr(s, 'company_name', '') or getattr(s, 'from_email', '') or 'our team').strip()
    return (
        (template_str or '')
        .replace('{{company}}', company)
        .replace('{{website}}', website)
        .replace('{{sender_name}}', sender)
    )


def matches_conditions(conditions, lead=None, extra=None):
    cond = conditions or {}
    extra = extra or {}
    min_score = cond.get('minScore')
    if min_score not in (None, '', 0):
        score = lead.score if lead is not None else int(extra.get('score') or 0)
        if score < int(min_score):
            return False

    ind = (cond.get('industryContains') or '').strip().lower()
    if ind:
        lead_ind = ((lead.industry if lead else '') or extra.get('industry') or '').lower()
        if ind not in lead_ind:
            return False

    country = (cond.get('country') or '').strip().lower()
    if country:
        lead_country = ((lead.country if lead else '') or extra.get('country') or '').lower()
        if country not in lead_country:
            return False

    intent = (cond.get('replyIntent') or '').strip().lower()
    if intent and intent != 'any':
        actual_intent = (extra.get('classification') or extra.get('replyIntent') or '').strip().lower()
        if actual_intent != intent:
            return False

    stage = (cond.get('dealStage') or '').strip().lower()
    if stage and stage != 'any':
        actual_stage = (extra.get('dealStage') or extra.get('stage') or '').strip().lower()
        if actual_stage != stage:
            return False

    return True


def _execute_action(action, rule, lead, extra):
    kind = (action or {}).get('type') or ''
    company = (lead.company if lead else '') or extra.get('company') or ''

    if kind == 'create_task':
        from .integrations import build_linkedin_url
        from .whatsapp import normalize_phone, wa_me_link
        ch = action.get('channel') or OutreachTask.Channels.NOTE
        if ch not in dict(OutreachTask.Channels.choices):
            ch = OutreachTask.Channels.NOTE
        msg = _render_vars(action.get('message') or '', lead, extra)
        title = _render_vars(action.get('title') or f'{ch.title()} follow-up · {company}', lead, extra)
        phone = (lead.contact_phone if lead else '') or extra.get('phone') or ''
        url = ''
        if ch == OutreachTask.Channels.LINKEDIN and lead:
            url = build_linkedin_url(lead)
            msg = msg[:300]
        elif ch == OutreachTask.Channels.WHATSAPP and phone:
            norm = normalize_phone(phone, lead.country if lead else '', lead.state if lead else '')
            if norm:
                url = wa_me_link(norm, msg)
        elif ch == OutreachTask.Channels.CALL and phone:
            digits = ''.join(c for c in phone if c.isdigit() or c == '+')
            url = f'tel:{digits}' if digits else ''
        OutreachTask.objects.create(
            lead=lead,
            title=title[:240],
            channel=ch,
            priority=action.get('priority') or OutreachTask.Priorities.MEDIUM,
            message=msg,
            phone=phone[:40],
            url=url[:1000],
            due_at=timezone.now(),
        )
        return f'created {ch} task'

    if kind == 'queue_whatsapp_draft':
        if not lead or not lead.contact_phone:
            return 'skipped WhatsApp draft (no phone)'
        from .whatsapp import normalize_phone
        phone = normalize_phone(lead.contact_phone, lead.country, lead.state)
        if not phone:
            return 'skipped WhatsApp draft (invalid phone)'
        text = _render_vars(action.get('message') or 'Hi {{company}} team, following up on my email.', lead, extra)
        WhatsAppMessage.objects.create(
            lead=lead,
            direction=WhatsAppMessage.Directions.OUTBOUND,
            company=lead.company[:200],
            to_phone=phone,
            text=text,
            status=WhatsAppMessage.Statuses.DRAFT,
        )
        return 'created WhatsApp draft (awaiting approval)'

    if kind == 'enroll_sequence':
        if not lead:
            return 'skipped sequence (no lead)'
        from . import sequences
        seq = sequences.ensure_default_sequence()
        if not Enrollment.objects.filter(lead=lead, status__in=['active', 'paused']).exists():
            enr = Enrollment.objects.create(lead=lead, sequence=seq, current_step=0)
            sequences.schedule_next(enr, timezone.now())
            return f'enrolled in {seq.name}'
        return 'already enrolled'

    if kind == 'stop_sequences':
        if lead:
            from . import sequences
            n = sequences.stop_for_lead(lead.pk, f'Trigger: {rule.name}')
            return f'stopped {n} sequence(s)'
        return 'no active sequence'

    if kind == 'change_deal_stage':
        target_stage = (action.get('stage') or Potential.Stages.QUALIFIED).lower()
        if target_stage not in dict(Potential.Stages.choices):
            target_stage = Potential.Stages.QUALIFIED
        if lead:
            deal = Potential.objects.filter(lead=lead).first()
            if deal:
                deal.stage = target_stage
                deal.save(update_fields=['stage', 'updated_at'])
            else:
                Potential.objects.create(
                    lead=lead,
                    company=lead.company,
                    opportunity=f'Trigger: {rule.name}',
                    stage=target_stage,
                    owner_agent='Process Automation',
                )
            return f'deal → {target_stage}'
        return 'skipped deal update (no lead)'

    if kind == 'notify':
        title = _render_vars(action.get('title') or f'Trigger fired: {rule.name}', lead, extra)
        body = _render_vars(action.get('body') or f'Event {rule.event} matched for {company or "workspace"}.', lead, extra)
        WorkspaceNotification.objects.create(
            kind=WorkspaceNotification.Kinds.TRIGGER,
            title=title[:240],
            body=body[:500],
            link_page='leads' if lead else 'triggers',
            lead=lead,
        )
        return 'notified workspace'

    if kind == 'send_webhook':
        from .integrations import dispatch_outbound_webhooks
        n = dispatch_outbound_webhooks(rule.event, {
            'rule': rule.name,
            'company': company,
            'leadId': lead.pk if lead else None,
            **(extra or {}),
        })
        return f'dispatched {n} webhook(s)'

    if kind == 'push_crm':
        from .integrations import push_lead_to_crm
        res = push_lead_to_crm(lead)
        return f'pushed to {res["pushed"]} CRM(s)'

    return f'unknown action {kind}'


def emit_event(event_name, lead=None, extra=None):
    """Evaluate all enabled AutomationRules for event_name in the active workspace
    and also fan out direct outbound webhooks subscribed to event_name. Never raises."""
    extra = extra or {}
    company = (lead.company if lead else '') or extra.get('company') or ''

    # Direct webhook subscribers for raw events
    try:
        from .integrations import dispatch_outbound_webhooks
        dispatch_outbound_webhooks(event_name, {
            'company': company,
            'leadId': lead.pk if lead else None,
            **extra,
        })
    except Exception as exc:
        log.warning('Outbound webhook fan-out failed (%s): %s', event_name, exc)

    fired = 0
    rules = list(AutomationRule.objects.filter(enabled=True, event=event_name))
    for rule in rules:
        try:
            if not matches_conditions(rule.conditions, lead=lead, extra=extra):
                continue
            outcomes = []
            status = 'ok'
            for act in (rule.actions or []):
                try:
                    outcomes.append(_execute_action(act, rule, lead, extra))
                except Exception as act_exc:
                    status = 'partial'
                    outcomes.append(f'error: {act_exc}')
            now = timezone.now()
            AutomationRule.objects.filter(pk=rule.pk).update(
                run_count=F('run_count') + 1, last_triggered_at=now, updated_at=now,
            )
            AutomationLog.objects.create(
                rule=rule,
                rule_name=rule.name,
                event=event_name,
                lead=lead,
                company=company[:200],
                status=status,
                summary='; '.join(outcomes)[:500],
            )
            fired += 1
        except Exception as exc:
            log.warning('AutomationRule %s failed: %s', rule.pk, exc)
            AutomationLog.objects.create(
                rule=rule,
                rule_name=rule.name,
                event=event_name,
                lead=lead,
                company=company[:200],
                status='failed',
                summary=str(exc)[:500],
            )
    return fired
