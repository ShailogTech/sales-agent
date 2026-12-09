"""API — follow-up sequences, enrollments, assisted/manual tasks, and in-site OpenWA WhatsApp.
Reads: any signed-in user.  Writes / approvals / sends: owner or admin."""

from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from billing.entitlements import check as quota_check

from . import sequences, whatsapp
from .integrations import build_linkedin_url
from .models import (AppSettings, Enrollment, Lead, OutreachTask, Sequence,
                     Suppression, WhatsAppMessage, WhatsAppTemplate)
from .permissions import IsWorkspaceAdmin, IsWorkspaceAdminOrReadOnly
from .serializers import (EnrollmentSerializer, OutreachTaskSerializer, SequenceSerializer,
                          WhatsAppMessageSerializer, WhatsAppTemplateSerializer)
from .tenancy import current_workspace


@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def sequences_list(request):
    sequences.ensure_default_sequence()
    if request.method == 'POST':
        ser = SequenceSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        quota_check(current_workspace(), 'sequences')
        seq = Sequence.objects.create(name=ser.validated_data.get('name') or 'Follow-up',
                                      active=ser.validated_data.get('active', True))
        ser.update(seq, ser.validated_data)
        return Response(SequenceSerializer(seq).data, status=201)
    return Response(SequenceSerializer(Sequence.objects.prefetch_related('steps'), many=True).data)


@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def sequence_detail(request, seq_id):
    seq = Sequence.objects.filter(pk=seq_id).first()
    if seq is None:
        return Response({'detail': 'Sequence not found.'}, status=404)
    if request.method == 'DELETE':
        if seq.is_default:
            return Response({'detail': 'The default sequence can be turned off, not deleted.'}, status=409)
        for e in seq.enrollments.filter(status__in=['active', 'paused']):
            sequences.stop_enrollment(e, 'Sequence deleted')
        seq.delete()
        return Response(status=204)
    if request.method == 'PUT':
        ser = SequenceSerializer(seq, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
    return Response(SequenceSerializer(seq).data)


@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def enrollments_list(request):
    if request.method == 'POST':
        lead_id = request.data.get('leadId')
        seq_id = request.data.get('sequenceId')
        lead = Lead.objects.filter(pk=lead_id).first() if lead_id else None
        if lead is None:
            return Response({'detail': 'Select a valid lead to enroll.'}, status=400)
        if lead.do_not_contact:
            return Response({'detail': 'This lead is marked Do Not Contact.'}, status=400)
        if Enrollment.objects.filter(lead=lead, status__in=['active', 'paused']).exists():
            return Response({'detail': 'This lead is already in an active sequence.'}, status=409)
        seq = (Sequence.objects.filter(pk=seq_id).first() if seq_id
               else sequences.ensure_default_sequence())
        if seq is None:
            return Response({'detail': 'Sequence not found.'}, status=404)
        enr = Enrollment.objects.create(lead=lead, sequence=seq, current_step=0)
        sequences.schedule_next(enr, timezone.now())
        return Response(EnrollmentSerializer(enr).data, status=201)

    qs = Enrollment.objects.select_related('lead', 'sequence')
    if request.query_params.get('lead'):
        qs = qs.filter(lead_id=request.query_params['lead'])
    if request.query_params.get('status'):
        qs = qs.filter(status=request.query_params['status'])
    return Response(EnrollmentSerializer(qs[:200], many=True).data)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def enrollment_stop(request, enrollment_id):
    enr = Enrollment.objects.filter(pk=enrollment_id).first()
    if enr is None:
        return Response({'detail': 'Not found.'}, status=404)
    sequences.stop_enrollment(enr, f'Stopped by {request.user.username}')
    enr.refresh_from_db()
    return Response(EnrollmentSerializer(enr).data)


@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def tasks_list(request):
    if request.method == 'POST':
        lead_id = request.data.get('leadId')
        lead = Lead.objects.filter(pk=lead_id).first() if lead_id else None
        channel = request.data.get('channel') or OutreachTask.Channels.NOTE
        if channel not in dict(OutreachTask.Channels.choices):
            channel = OutreachTask.Channels.NOTE
        priority = request.data.get('priority') or OutreachTask.Priorities.MEDIUM
        if priority not in dict(OutreachTask.Priorities.choices):
            priority = OutreachTask.Priorities.MEDIUM
        message = str(request.data.get('message') or '').strip()
        title = str(request.data.get('title') or '').strip()
        notes = str(request.data.get('notes') or '').strip()
        phone = str(request.data.get('phone') or (lead.contact_phone if lead else '') or '').strip()
        url = str(request.data.get('url') or '').strip()

        if not url:
            if channel == OutreachTask.Channels.LINKEDIN and lead:
                url = build_linkedin_url(lead)
            elif channel == OutreachTask.Channels.WHATSAPP and phone:
                norm = whatsapp.normalize_phone(phone, lead.country if lead else '', lead.state if lead else '')
                if norm:
                    url = whatsapp.wa_me_link(norm, message)
            elif channel == OutreachTask.Channels.CALL and phone:
                digits = ''.join(c for c in phone if c.isdigit() or c == '+')
                url = f'tel:{digits}' if digits else ''

        due_raw = request.data.get('dueAt')
        due_at = timezone.now()
        if due_raw:
            from django.utils.dateparse import parse_datetime, parse_date
            parsed = parse_datetime(str(due_raw))
            if parsed is None:
                d = parse_date(str(due_raw))
                if d:
                    parsed = timezone.make_aware(timezone.datetime.combine(d, timezone.datetime.min.time()))
            if parsed is not None:
                due_at = parsed

        task = OutreachTask.objects.create(
            lead=lead,
            title=title[:240],
            channel=channel,
            priority=priority,
            message=message[:300] if channel == OutreachTask.Channels.LINKEDIN else message,
            notes=notes,
            url=url[:1000],
            phone=phone[:40],
            due_at=due_at,
        )
        return Response(OutreachTaskSerializer(task).data, status=201)

    qs = OutreachTask.objects.select_related('lead')
    status = request.query_params.get('status', 'open')
    if status == 'due_today':
        qs = qs.filter(status=OutreachTask.Statuses.OPEN, due_at__lte=timezone.now())
    elif status != 'all':
        qs = qs.filter(status=status)
    if request.query_params.get('channel'):
        qs = qs.filter(channel=request.query_params['channel'])
    if request.query_params.get('lead'):
        qs = qs.filter(lead_id=request.query_params['lead'])
    return Response(OutreachTaskSerializer(qs[:200], many=True).data)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsWorkspaceAdmin])
def task_detail(request, task_id):
    task = OutreachTask.objects.filter(pk=task_id).first()
    if task is None:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        task.delete()
        return Response(status=204)
    for field in ('title', 'notes', 'message', 'priority', 'url', 'phone'):
        if field in request.data:
            setattr(task, field, request.data[field])
    task.save()
    return Response(OutreachTaskSerializer(task).data)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def task_update(request, task_id, action):
    mapping = {
        'done': OutreachTask.Statuses.DONE,
        'skip': OutreachTask.Statuses.SKIPPED,
        'reopen': OutreachTask.Statuses.OPEN,
    }
    new = mapping.get(action)
    task = OutreachTask.objects.select_related('lead').filter(pk=task_id).first()
    if task is None or new is None:
        return Response({'detail': 'Not found.'}, status=404)
    now = timezone.now()
    completed_at = now if new == OutreachTask.Statuses.DONE else None
    OutreachTask.objects.filter(pk=task.pk).update(
        status=new, completed_at=completed_at, updated_at=now)
    task.refresh_from_db()
    if new == OutreachTask.Statuses.DONE:
        try:
            from .automation import emit_event
            emit_event('task.completed', lead=task.lead, extra={
                'channel': task.channel, 'title': task.title,
                'company': task.lead.company if task.lead else '',
            })
        except Exception:
            pass
    return Response(OutreachTaskSerializer(task).data)


# ------------------------------------------------------------------
# In-site OpenWA WhatsApp Hub
# ------------------------------------------------------------------

@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def whatsapp_messages(request):
    if request.method == 'POST':
        # Queue a new outbound WhatsApp draft (human can approve immediately or review in queue)
        lead_id = request.data.get('leadId')
        lead = Lead.objects.filter(pk=lead_id).first() if lead_id else None
        raw_phone = str(request.data.get('phone') or (lead.contact_phone if lead else '') or '')
        phone = whatsapp.normalize_phone(raw_phone, lead.country if lead else '', lead.state if lead else '')
        text = str(request.data.get('text') or '').strip()
        if not phone:
            return Response({'detail': 'Enter a valid WhatsApp phone number with country code.'}, status=400)
        if not text:
            return Response({'detail': 'Enter a message to queue.'}, status=400)
        if Suppression.is_phone_suppressed(phone):
            return Response({'detail': 'This phone number has opted out of WhatsApp messages.'}, status=400)
        company = str(request.data.get('company') or (lead.company if lead else '') or phone)[:200]
        msg = WhatsAppMessage.objects.create(
            lead=lead,
            direction=WhatsAppMessage.Directions.OUTBOUND,
            company=company,
            to_phone=phone,
            text=text,
            status=WhatsAppMessage.Statuses.DRAFT,
        )
        if request.data.get('approveNow'):
            quota_check(current_workspace(), 'whatsapp')
            whatsapp.approve_message(msg.pk)
            msg.refresh_from_db()
        return Response(WhatsAppMessageSerializer(msg).data, status=201)

    qs = WhatsAppMessage.objects.all()
    status = request.query_params.get('status')
    if status:
        qs = qs.filter(status=status)
    direction = request.query_params.get('direction')
    if direction:
        qs = qs.filter(direction=direction)
    if request.query_params.get('lead'):
        qs = qs.filter(lead_id=request.query_params['lead'])
    return Response(WhatsAppMessageSerializer(qs[:200], many=True).data)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_message_action(request, msg_id, action):
    if not WhatsAppMessage.objects.filter(pk=msg_id).exists():
        return Response({'detail': 'Not found.'}, status=404)
    if action == 'approve':
        quota_check(current_workspace(), 'whatsapp')
        msg = whatsapp.approve_message(msg_id, text=request.data.get('text'))
        if msg is None:
            return Response({'detail': 'That message was already handled.'}, status=409)
    elif action == 'reject':
        if not whatsapp.reject_message(msg_id):
            return Response({'detail': 'That message was already handled.'}, status=409)
    else:
        return Response({'detail': 'Not found.'}, status=404)
    return Response(WhatsAppMessageSerializer(WhatsAppMessage.objects.get(pk=msg_id)).data)


@api_view(['GET'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def whatsapp_status(request):
    s = AppSettings.load()
    probe = request.query_params.get('probe') == '1' or s.whatsapp_enabled
    data = whatsapp.sidecar_status(s) if probe else {
        'reachable': False, 'state': '', 'connected': False, 'error': '',
        'phone': '', 'pushName': '', 'connectedAt': '',
        'sessionName': whatsapp.workspace_session_name(),
    }
    data.update(
        enabled=s.whatsapp_enabled,
        sentToday=whatsapp.sent_today(),
        dailyCap=s.whatsapp_daily_cap,
        inSite=not bool((s.whatsapp_sidecar_url or '').strip()),
    )
    return Response(data)


@api_view(['GET'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_qr(request):
    return Response(whatsapp.sidecar_qr())


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_logout(request):
    return Response(whatsapp.sidecar_logout())


@api_view(['GET'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_chats(request):
    """The linked phone's own chat list — the personal inbox, admins only."""
    try:
        return Response(whatsapp.sidecar_chats(AppSettings.load()))
    except whatsapp.SidecarError as exc:
        return Response({'ok': False, 'detail': str(exc)}, status=502)


@api_view(['GET'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_chat_messages(request):
    """One chat's recent messages (?chatId=…&count=1–500, default 100)."""
    chat_id = (request.query_params.get('chatId') or '').strip()
    if not chat_id:
        return Response({'detail': 'Missing chatId.'}, status=400)
    try:
        count = int(request.query_params.get('count') or 100)
    except (TypeError, ValueError):
        count = 100
    count = max(1, min(500, count))
    try:
        return Response(whatsapp.sidecar_chat_messages(AppSettings.load(), chat_id, count))
    except whatsapp.SidecarError as exc:
        return Response({'ok': False, 'detail': str(exc)}, status=502)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_chat_reply(request):
    """Reply into an existing chat by its full JID (group @g.us included)."""
    text = (request.data.get('text') or '').strip()
    if not text:
        return Response({'detail': 'Type a message first.'}, status=400)
    chat_id = (request.data.get('chatId') or '').strip()
    if not chat_id:
        return Response({'detail': 'Missing chatId.'}, status=400)
    try:
        whatsapp.sidecar_reply(AppSettings.load(), chat_id, text)
    except whatsapp.SidecarError as exc:
        return Response({'ok': False, 'detail': str(exc)}, status=502)
    return Response({'ok': True})


@api_view(['GET', 'POST'])
@permission_classes([IsWorkspaceAdminOrReadOnly])
def whatsapp_templates(request):
    whatsapp.ensure_default_templates()
    if request.method == 'POST':
        ser = WhatsAppTemplateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        tpl = WhatsAppTemplate.objects.create(**ser.validated_data)
        return Response(WhatsAppTemplateSerializer(tpl).data, status=201)
    return Response(WhatsAppTemplateSerializer(WhatsAppTemplate.objects.all(), many=True).data)


@api_view(['PUT', 'DELETE'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_template_detail(request, tpl_id):
    tpl = WhatsAppTemplate.objects.filter(pk=tpl_id).first()
    if tpl is None:
        return Response({'detail': 'Template not found.'}, status=404)
    if request.method == 'DELETE':
        tpl.delete()
        return Response(status=204)
    ser = WhatsAppTemplateSerializer(tpl, data=request.data, partial=True)
    ser.is_valid(raise_exception=True)
    ser.save()
    return Response(ser.data)


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_test(request):
    """Send one test message to a number the user typed (their own phone)."""
    phone = whatsapp.normalize_phone(str(request.data.get('to', '')))
    if not phone:
        return Response({'detail': 'Enter a phone number with country code.'}, status=400)
    try:
        whatsapp.sidecar_send(phone, 'Test message from your WarmPulse workspace.')
    except whatsapp.SidecarError as exc:
        return Response({'ok': False, 'detail': str(exc)}, status=502)
    return Response({'ok': True, 'to': phone})


@api_view(['POST'])
@permission_classes([IsWorkspaceAdmin])
def whatsapp_opt_out(request):
    """Manual opt-out: this number never gets a WhatsApp message again."""
    lead = Lead.objects.filter(pk=request.data.get('leadId') or 0).first()
    raw = request.data.get('phone') or (lead.contact_phone if lead else '')
    phone = whatsapp.normalize_phone(raw, lead.country if lead else '', lead.state if lead else '')
    if not phone:
        return Response({'detail': 'No valid phone number to opt out.'}, status=400)
    Suppression.add_phone(phone, reason=Suppression.Reasons.MANUAL, source=request.user.username)
    W = WhatsAppMessage.Statuses
    WhatsAppMessage.objects.filter(to_phone=phone, status__in=[W.DRAFT, W.QUEUED, W.FAILED]).update(
        status=W.REJECTED, error='This number opted out of WhatsApp messages.')
    return Response({'ok': True, 'phone': phone})
