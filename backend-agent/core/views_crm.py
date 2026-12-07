"""CRM Sales & Process Automation APIs:
  * Unified Conversations (/api/conversations/, /api/conversations/<lead_id>/)
  * Persisted Notifications Center (/api/notifications/, /api/notifications/read_all/)
  * Triggers & Workflow Rules (/api/triggers/, /api/triggers/templates/, /api/triggers/logs/)
  * Business Software Integrations (/api/integrations/, test, sync, LinkedIn task, CSV import)
  * Public Inbound Webhooks (/api/webhooks/calendar/<token>/, /api/webhooks/openwa/)
"""

import os
import re
from django.db.models import Count, Max, Q
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import automation, calling, integrations, whatsapp
from .models import (AutomationLog, AutomationRule, CallLog, EmailDraft, IntegrationConnection,
                     Lead, OutreachTask, Potential, Reply, WhatsAppMessage, Workspace,
                     WorkspaceNotification)
from .permissions import IsWorkspaceAdmin, IsWorkspaceAdminOrReadOnly
from .serializers import (AutomationLogSerializer, AutomationRuleSerializer, CallLogSerializer,
                          IntegrationConnectionSerializer, OutreachTaskSerializer,
                          WorkspaceNotificationSerializer)
from .tenancy import workspace_context


# ------------------------------------------------------------------
# 1. Unified Omni-Channel Conversations
# ------------------------------------------------------------------

@api_view(['GET'])
def conversations_list(request):
    """Return leads that have at least one interaction (email draft/sent, reply,
    WhatsApp message, or task), ordered by most recent touch."""
    search = (request.query_params.get('q') or '').strip()
    channel = (request.query_params.get('channel') or '').strip()

    qs = Lead.objects.annotate(
        email_count=Count('drafts', distinct=True),
        reply_count=Count('replies', distinct=True),
        wa_count=Count('whatsapp_messages', distinct=True),
        task_count=Count('tasks', distinct=True),
        last_email=Max('drafts__updated_at'),
        last_reply=Max('replies__received_at'),
        last_wa=Max('whatsapp_messages__updated_at'),
        last_task=Max('tasks__updated_at'),
    ).filter(
        Q(email_count__gt=0) | Q(reply_count__gt=0) | Q(wa_count__gt=0) | Q(task_count__gt=0)
    )

    if search:
        qs = qs.filter(
            Q(company__icontains=search)
            | Q(contact_email__icontains=search)
            | Q(contact_phone__icontains=search)
        )
    if channel == 'email':
        qs = qs.filter(Q(email_count__gt=0) | Q(reply_count__gt=0))
    elif channel == 'whatsapp':
        qs = qs.filter(wa_count__gt=0)
    elif channel == 'tasks':
        qs = qs.filter(task_count__gt=0)

    leads = list(qs[:120])
    deals_by_lead = {
        p.lead_id: p.stage
        for p in Potential.objects.filter(lead_id__in=[l.pk for l in leads])
    }

    rows = []
    for l in leads:
        times = [t for t in (l.last_email, l.last_reply, l.last_wa, l.last_task, l.updated_at) if t]
        latest = max(times) if times else l.created_at
        rows.append({
            'leadId': l.pk,
            'company': l.company,
            'industry': l.industry,
            'website': l.website,
            'contactEmail': l.contact_email,
            'contactPhone': l.contact_phone,
            'linkedinUrl': l.linkedin_url,
            'score': l.score,
            'dealStage': deals_by_lead.get(l.pk, ''),
            'counts': {
                'emails': l.email_count,
                'replies': l.reply_count,
                'whatsapp': l.wa_count,
                'tasks': l.task_count,
            },
            'lastActivityAt': latest.isoformat() if latest else None,
        })

    rows.sort(key=lambda r: r['lastActivityAt'] or '', reverse=True)
    return Response(rows)


@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def conversation_detail(request, lead_id):
    """GET: chronological omni-channel timeline for one lead.
    POST: add a quick note/task, email draft, or WhatsApp draft right in the thread."""
    lead = Lead.objects.filter(pk=lead_id).first()
    if lead is None:
        return Response({'detail': 'Lead not found.'}, status=404)

    if request.method == 'POST':
        channel = (request.data.get('channel') or 'note').strip().lower()
        body = (request.data.get('body') or '').strip()
        subject = (request.data.get('subject') or f'Following up with {lead.company}').strip()
        if not body:
            return Response({'detail': 'Write a message or note first.'}, status=400)

        if channel == 'email':
            if not lead.contact_email:
                return Response({'detail': 'This lead has no contact email saved.'}, status=400)
            draft = EmailDraft.objects.create(
                lead=lead,
                company=lead.company,
                to_email=lead.contact_email,
                subject=subject[:300],
                body=body,
                status=EmailDraft.Statuses.DRAFT,
            )
            if request.data.get('approveNow'):
                from .outbox import enqueue_draft
                enqueue_draft(draft.pk)
            return Response({'ok': True, 'kind': 'email', 'id': draft.pk}, status=201)

        if channel == 'whatsapp':
            phone = whatsapp.normalize_phone(lead.contact_phone, lead.country, lead.state)
            if not phone:
                return Response({'detail': 'This lead has no valid WhatsApp phone number.'}, status=400)
            msg = WhatsAppMessage.objects.create(
                lead=lead,
                direction=WhatsAppMessage.Directions.OUTBOUND,
                company=lead.company[:200],
                to_phone=phone,
                text=body,
                status=WhatsAppMessage.Statuses.DRAFT,
            )
            return Response({'ok': True, 'kind': 'whatsapp', 'id': msg.pk}, status=201)

        task = OutreachTask.objects.create(
            lead=lead,
            title=subject[:240] if request.data.get('subject') else f'Note · {lead.company}',
            channel=OutreachTask.Channels.NOTE,
            message=body,
            status=OutreachTask.Statuses.DONE if request.data.get('markDone', True) else OutreachTask.Statuses.OPEN,
            completed_at=timezone.now() if request.data.get('markDone', True) else None,
            due_at=timezone.now(),
        )
        return Response({'ok': True, 'kind': 'note', 'id': task.pk}, status=201)

    events = []
    for d in EmailDraft.objects.filter(lead=lead).order_by('created_at'):
        ts = d.sent_at or d.updated_at or d.created_at
        events.append({
            'id': f'email-{d.pk}',
            'kind': 'email_outbound',
            'direction': 'outbound',
            'channel': 'email',
            'status': d.get_status_display(),
            'title': d.subject or '(no subject)',
            'body': d.body,
            'meta': d.to_email,
            'timestamp': ts.isoformat() if ts else None,
        })

    for r in Reply.objects.filter(lead=lead).order_by('received_at', 'created_at'):
        ts = r.received_at or r.created_at
        events.append({
            'id': f'reply-{r.pk}',
            'kind': 'email_inbound',
            'direction': 'inbound',
            'channel': 'email',
            'status': r.classification or 'reply',
            'title': r.subject or f'Reply from {r.from_email or lead.company}',
            'body': r.body_text or r.summary,
            'meta': r.from_email,
            'timestamp': ts.isoformat() if ts else None,
        })

    for w in WhatsAppMessage.objects.filter(lead=lead).order_by('created_at'):
        ts = w.sent_at or w.updated_at or w.created_at
        events.append({
            'id': f'wa-{w.pk}',
            'kind': f'whatsapp_{w.direction}',
            'direction': w.direction,
            'channel': 'whatsapp',
            'status': w.status,
            'title': 'WhatsApp message' if w.direction == 'outbound' else f'WhatsApp from {w.sender_name or w.to_phone}',
            'body': w.text,
            'meta': w.to_phone,
            'timestamp': ts.isoformat() if ts else None,
        })

    for t in OutreachTask.objects.filter(lead=lead).order_by('created_at'):
        ts = t.completed_at or t.updated_at or t.created_at
        events.append({
            'id': f'task-{t.pk}',
            'kind': 'task',
            'direction': 'internal',
            'channel': t.channel,
            'status': t.status,
            'title': t.title or f'{t.get_channel_display()} task',
            'body': t.message or t.notes,
            'meta': t.priority,
            'timestamp': ts.isoformat() if ts else None,
        })

    events.sort(key=lambda e: e['timestamp'] or '')
    deal = Potential.objects.filter(lead=lead).order_by('-id').first()
    return Response({
        'lead': {
            'id': lead.pk,
            'company': lead.company,
            'industry': lead.industry,
            'website': lead.website,
            'contactEmail': lead.contact_email,
            'contactPhone': lead.contact_phone,
            'linkedinUrl': lead.linkedin_url,
            'score': lead.score,
            'dealStage': deal.stage if deal else '',
            'description': lead.description,
        },
        'events': events,
    })


# ------------------------------------------------------------------
# 2. Notifications Center
# ------------------------------------------------------------------

@api_view(['GET'])
def notifications_list(request):
    qs = WorkspaceNotification.objects.all()
    if request.query_params.get('unread') in ('1', 'true'):
        qs = qs.filter(is_read=False)
    if request.query_params.get('kind'):
        qs = qs.filter(kind=request.query_params['kind'])
    unread_count = WorkspaceNotification.objects.filter(is_read=False).count()
    return Response({
        'unreadCount': unread_count,
        'items': WorkspaceNotificationSerializer(qs[:150], many=True).data,
    })


@api_view(['POST'])
def notification_mark_read(request, notif_id):
    WorkspaceNotification.objects.filter(pk=notif_id).update(is_read=True, updated_at=timezone.now())
    return Response({'ok': True})


@api_view(['POST'])
def notifications_read_all(request):
    updated = WorkspaceNotification.objects.filter(is_read=False).update(is_read=True, updated_at=timezone.now())
    return Response({'ok': True, 'updated': updated})


# ------------------------------------------------------------------
# 3. Triggers & Workflow Rules
# ------------------------------------------------------------------

@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def triggers_list(request):
    if request.method == 'POST':
        tpl_key = request.data.get('templateKey')
        if tpl_key:
            tpl = next((t for t in automation.RULE_TEMPLATES if t['key'] == tpl_key), None)
            if not tpl:
                return Response({'detail': 'Unknown playbook template.'}, status=400)
            rule = AutomationRule.objects.create(
                name=tpl['name'],
                description=tpl['description'],
                event=tpl['event'],
                conditions=tpl['conditions'],
                actions=tpl['actions'],
                enabled=True,
            )
            return Response(AutomationRuleSerializer(rule).data, status=201)

        ser = AutomationRuleSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        rule = AutomationRule.objects.create(**ser.validated_data)
        return Response(AutomationRuleSerializer(rule).data, status=201)

    return Response(AutomationRuleSerializer(AutomationRule.objects.all(), many=True).data)


@api_view(['PUT', 'PATCH', 'DELETE'])
@permission_classes([IsWorkspaceAdmin])
def trigger_detail(request, rule_id):
    rule = AutomationRule.objects.filter(pk=rule_id).first()
    if rule is None:
        return Response({'detail': 'Trigger rule not found.'}, status=404)
    if request.method == 'DELETE':
        rule.delete()
        return Response(status=204)
    ser = AutomationRuleSerializer(rule, data=request.data, partial=True)
    ser.is_valid(raise_exception=True)
    ser.save()
    return Response(ser.data)


@api_view(['GET'])
def trigger_templates(request):
    return Response(automation.RULE_TEMPLATES)


@api_view(['GET'])
def trigger_logs(request):
    qs = AutomationLog.objects.all()[:120]
    return Response(AutomationLogSerializer(qs, many=True).data)


# ------------------------------------------------------------------
# 4. Business Software Integrations Hub & CSV Sync
# ------------------------------------------------------------------

CALENDAR_PROVIDERS = {
    IntegrationConnection.Providers.CALENDLY,
    IntegrationConnection.Providers.CALCOM,
    IntegrationConnection.Providers.GCAL,
}

WEBHOOK_TOKEN_PROVIDERS = CALENDAR_PROVIDERS | {
    IntegrationConnection.Providers.LINKEDIN,
} | calling.CALLING_PROVIDERS


@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def integrations_list(request):
    if request.method == 'POST':
        ser = IntegrationConnectionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = dict(ser.validated_data)
        conn = IntegrationConnection.objects.create(**data)
        if conn.provider in WEBHOOK_TOKEN_PROVIDERS:
            integrations.ensure_webhook_token(conn)
        return Response(IntegrationConnectionSerializer(conn).data, status=201)

    return Response(IntegrationConnectionSerializer(IntegrationConnection.objects.all(), many=True).data)


@api_view(['PUT', 'PATCH', 'DELETE'])
@permission_classes([IsWorkspaceAdmin])
def integration_detail(request, conn_id):
    conn = IntegrationConnection.objects.filter(pk=conn_id).first()
    if conn is None:
        return Response({'detail': 'Integration not found.'}, status=404)
    if request.method == 'DELETE':
        conn.delete()
        return Response(status=204)
    ser = IntegrationConnectionSerializer(conn, data=request.data, partial=True)
    ser.is_valid(raise_exception=True)
    ser.save()
    if conn.provider in WEBHOOK_TOKEN_PROVIDERS and not conn.webhook_token:
        integrations.ensure_webhook_token(conn)
    return Response(IntegrationConnectionSerializer(conn).data)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def integration_test(request, conn_id):
    conn = IntegrationConnection.objects.filter(pk=conn_id).first()
    if conn is None:
        return Response({'detail': 'Integration not found.'}, status=404)
    try:
        if conn.provider in integrations.OUTBOUND_EVENT_PROVIDERS:
            integrations.send_to_connection(conn, 'integration.test', {
                'company': 'WarmPulse Test Co',
                'summary': f'Test event from WarmPulse ({conn.get_provider_display()}) succeeded.',
            })
            return Response({'ok': True, 'detail': 'Test event delivered.'})
        if conn.provider == IntegrationConnection.Providers.GOOGLE_SHEETS:
            res = integrations.sync_google_sheet(conn)
            return Response({'ok': True, 'detail': f'Synced sheet: {res["created"]} new, {res["skipped"]} skipped.', **res})
        if conn.provider in integrations.CRM_PROVIDERS:
            sample = Lead.objects.order_by('-score', '-id').first()
            if not sample:
                if conn.provider == IntegrationConnection.Providers.TWENTY_CRM:
                    integrations.test_twenty_connection(conn)
                    return Response({'ok': True, 'detail': 'Twenty CRM REST API connected.'})
                return Response({'ok': False, 'detail': 'Add at least one lead first to test CRM push.'}, status=400)
            res = integrations.push_lead_to_crm(sample, conn=conn)
            if res['errors']:
                return Response({'ok': False, 'detail': '; '.join(res['errors'])}, status=502)
            return Response({'ok': True, 'detail': f'Pushed "{sample.company}" to {conn.get_provider_display()}.'})
        if conn.provider in calling.CALLING_PROVIDERS:
            tok = integrations.ensure_webhook_token(conn)
            detail = calling.test_calling_connection(conn)
            return Response({'ok': True, 'detail': detail, 'webhookPath': f'/api/webhooks/calls/{tok}/'})
        if conn.provider == IntegrationConnection.Providers.LINKEDIN:
            tok = integrations.ensure_webhook_token(conn)
            return Response({'ok': True, 'detail': 'LinkedIn Lead Sync webhook ready (<3s).', 'webhookPath': f'/api/webhooks/linkedin/{tok}/'})
        if conn.provider in CALENDAR_PROVIDERS:
            tok = integrations.ensure_webhook_token(conn)
            return Response({'ok': True, 'detail': 'Calendar webhook active.', 'webhookPath': f'/api/webhooks/calendar/{tok}/'})
        return Response({'ok': True, 'detail': 'Configuration saved.'})
    except (integrations.IntegrationError, calling.CallError) as exc:
        return Response({'ok': False, 'detail': str(exc)}, status=400)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def integration_sync(request, conn_id):
    """Run an on-demand sync: Google Sheet import or bulk push top leads to CRM."""
    conn = IntegrationConnection.objects.filter(pk=conn_id).first()
    if conn is None:
        return Response({'detail': 'Integration not found.'}, status=404)
    try:
        if conn.provider == IntegrationConnection.Providers.GOOGLE_SHEETS:
            res = integrations.sync_google_sheet(conn)
            return Response({'ok': True, **res})
        if conn.provider in integrations.CRM_PROVIDERS:
            min_score = int(request.data.get('minScore') or 60)
            leads = list(Lead.objects.filter(score__gte=min_score)[:25])
            pushed = 0
            errors = []
            for lead in leads:
                r = integrations.push_lead_to_crm(lead, conn=conn)
                pushed += r['pushed']
                errors.extend(r['errors'])
            return Response({'ok': not errors, 'pushed': pushed, 'errors': errors[:3]})
        return Response({'ok': False, 'detail': 'Sync is supported for Google Sheets and CRM connectors.'}, status=400)
    except integrations.IntegrationError as exc:
        return Response({'ok': False, 'detail': str(exc)}, status=400)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def leads_import_csv(request):
    csv_text = ''
    if request.FILES.get('file'):
        raw = request.FILES['file'].read()
        csv_text = raw.decode('utf-8-sig', errors='replace')
    else:
        csv_text = str(request.data.get('csv') or '')
    if not csv_text.strip():
        return Response({'detail': 'Provide CSV text or upload a .csv file.'}, status=400)
    res = integrations.import_leads_from_csv_text(csv_text, source_label='CSV Import')
    return Response({'ok': True, **res})


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def linkedin_queue_lead(request, lead_id):
    lead = Lead.objects.filter(pk=lead_id).first()
    if lead is None:
        return Response({'detail': 'Lead not found.'}, status=404)
    if request.data.get('linkedinUrl') is not None:
        lead.linkedin_url = str(request.data['linkedinUrl']).strip()[:400]
        lead.save(update_fields=['linkedin_url', 'updated_at'])
    task = integrations.create_linkedin_task_for_lead(
        lead,
        note=str(request.data.get('note') or ''),
        priority=str(request.data.get('priority') or 'medium'),
    )
    return Response(OutreachTaskSerializer(task).data, status=201)


# ------------------------------------------------------------------
# 5. Public Token-Authenticated Inbound Webhooks (Calendar & OpenWA)
# ------------------------------------------------------------------

@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def calendar_booking_webhook(request, token):
    if not token or len(token) < 12:
        return Response({'detail': 'Invalid webhook token.'}, status=403)
    conn = IntegrationConnection.all_tenants.select_related('workspace').filter(
        webhook_token=token, enabled=True,
    ).first()
    if conn is None or not conn.workspace.is_active:
        return Response({'detail': 'Webhook inactive or not found.'}, status=404)
    body = request.data if isinstance(request.data, dict) else {}
    with workspace_context(conn.workspace):
        result = integrations.ingest_calendar_booking(conn, body)
    return Response({'ok': True, **result})


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def openwa_inbound_webhook(request):
    """Receive incoming message events from the internal OpenWA container."""
    expected_key = os.environ.get('OPENWA_API_KEY', 'warmpulse-openwa-internal').strip()
    provided_key = (
        request.headers.get('X-API-Key')
        or request.headers.get('X-Webhook-Secret')
        or request.query_params.get('key')
        or ''
    ).strip()
    if expected_key and provided_key != expected_key:
        return Response({'detail': 'Unauthorized webhook.'}, status=401)

    payload = request.data if isinstance(request.data, dict) else {}
    data = payload.get('data') if isinstance(payload.get('data'), dict) else payload
    # Ignore outbound echoes
    if data.get('fromMe') is True:
        return Response({'ok': True, 'ignored': 'fromMe'})

    session_name = str(payload.get('session') or payload.get('sessionName') or data.get('sessionName') or '')
    m = re.match(r'^wp-ws-(\d+)$', session_name)
    ws = None
    if m:
        ws = Workspace.all_tenants.filter(pk=int(m.group(1)), is_active=True).first()
    if ws is None:
        ws = Workspace.all_tenants.filter(is_active=True).order_by('id').first()
    if ws is None:
        return Response({'detail': 'Workspace not found.'}, status=404)

    raw_from = str(data.get('from') or data.get('chatId') or data.get('sender') or '').split('@')[0]
    text = str(data.get('body') or data.get('text') or '')
    sender_name = str(data.get('notifyName') or data.get('pushName') or '')
    if not raw_from or not text:
        return Response({'ok': True, 'ignored': 'empty'})

    with workspace_context(ws):
        msg = whatsapp.record_inbound_whatsapp(raw_from, text, sender_name=sender_name)
    return Response({'ok': True, 'messageId': msg.pk if msg else None})


# ------------------------------------------------------------------
# 6. Calling (Merged Asterisk 22 + FreePBX 17, SIP, AI Voice, Deepgram)
# ------------------------------------------------------------------

@api_view(['GET'])
def calls_list(request):
    qs = CallLog.objects.select_related('lead').all()[:120]
    return Response(CallLogSerializer(qs, many=True).data)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def call_originate(request):
    lead = None
    lead_id = request.data.get('leadId')
    if lead_id:
        lead = Lead.objects.filter(pk=lead_id).first()
    to_number = (request.data.get('toNumber') or (lead.contact_phone if lead else '') or '').strip()
    provider = (request.data.get('provider') or CallLog.Providers.ASTERISK_FREEPBX).strip()
    extension = str(request.data.get('extension') or '').strip()
    from_number = str(request.data.get('fromNumber') or '').strip()
    ai_voice_engine = str(request.data.get('aiVoiceEngine') or '').strip()
    recording_notice = request.data.get('recordingNoticePlayed', True)
    notes = str(request.data.get('notes') or '').strip()

    try:
        call_log = calling.originate_call(
            to_number=to_number,
            lead=lead,
            provider=provider,
            extension=extension,
            from_number=from_number,
            ai_voice_engine=ai_voice_engine,
            recording_notice_played=bool(recording_notice),
            notes=notes,
        )
    except calling.CallComplianceError as exc:
        return Response({'detail': str(exc), 'code': 'compliance_blocked'}, status=400)
    except calling.CallError as exc:
        return Response({'detail': str(exc)}, status=502)

    return Response(CallLogSerializer(call_log).data, status=201)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def call_dispose(request, call_id):
    call_log = CallLog.objects.select_related('lead').filter(pk=call_id).first()
    if call_log is None:
        return Response({'detail': 'Call log not found.'}, status=404)
    calling.complete_call(
        call_log,
        disposition=request.data.get('disposition') or '',
        duration_sec=request.data.get('durationSec') or 0,
        notes=request.data.get('notes') or '',
        transcript=request.data.get('transcript') or '',
        recording_consent=bool(request.data.get('recordingConsent', False)),
    )
    return Response(CallLogSerializer(call_log).data)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def call_inbound_webhook(request, token):
    """Receive Deepgram transcripts, Pipecat/LiveKit call summaries, or Asterisk ARI events."""
    if not token or len(token) < 12:
        return Response({'detail': 'Invalid webhook token.'}, status=403)
    conn = IntegrationConnection.all_tenants.select_related('workspace').filter(
        webhook_token=token, enabled=True,
    ).first()
    if conn is None or not conn.workspace.is_active:
        return Response({'detail': 'Webhook inactive or not found.'}, status=404)

    body = request.data if isinstance(request.data, dict) else {}
    with workspace_context(conn.workspace):
        call_id = body.get('callId')
        ext_id = str(body.get('externalCallId') or body.get('channelId') or '').strip()
        call_log = None
        if call_id:
            call_log = CallLog.objects.select_related('lead').filter(pk=call_id).first()
        elif ext_id:
            call_log = CallLog.objects.select_related('lead').filter(external_call_id=ext_id).first()

        if call_log is None:
            to_num = str(body.get('toNumber') or body.get('to') or body.get('phone') or '').strip()
            lead = Lead.objects.filter(contact_phone=to_num).first() if to_num else None
            call_log = CallLog.objects.create(
                lead=lead,
                provider=conn.provider if conn.provider in dict(CallLog.Providers.choices) else CallLog.Providers.ASTERISK_FREEPBX,
                direction=CallLog.Directions.INBOUND if body.get('direction') == 'inbound' else CallLog.Directions.OUTBOUND,
                to_number=(to_num or 'Unknown')[:40],
                external_call_id=ext_id[:160],
                started_at=timezone.now(),
            )

        calling.complete_call(
            call_log,
            disposition=str(body.get('disposition') or 'Completed'),
            duration_sec=int(body.get('durationSec') or body.get('duration') or 0),
            notes=str(body.get('notes') or body.get('summary') or ''),
            transcript=str(body.get('transcript') or ''),
            recording_consent=bool(body.get('recordingConsent', False)),
        )
    return Response({'ok': True, 'callId': call_log.pk})


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def linkedin_leadsync_webhook(request, token):
    """Public LinkedIn Lead Sync API webhook — answers within <3s."""
    if not token or len(token) < 12:
        return Response({'detail': 'Invalid webhook token.'}, status=403)
    conn = IntegrationConnection.all_tenants.select_related('workspace').filter(
        webhook_token=token, enabled=True,
    ).first()
    if conn is None or not conn.workspace.is_active:
        return Response({'detail': 'Webhook inactive or not found.'}, status=404)
    body = request.data if isinstance(request.data, dict) else {}
    with workspace_context(conn.workspace):
        result = integrations.ingest_linkedin_lead_sync(conn, body)
    return Response({'ok': True, **result})
