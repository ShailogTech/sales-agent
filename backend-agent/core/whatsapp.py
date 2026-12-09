"""WhatsApp — opt-in, via the self-hosted in-site OpenWA gateway (rmyndharis/OpenWA).

Unofficial WhatsApp automation can get the number banned, so:
  * off by default (AppSettings.whatsapp_enabled);
  * EVERY outbound message needs a human approval (approve_message) — never auto-approved,
    even when email follow-ups are;
  * each workspace gets its own isolated OpenWA session ('wp-ws-<workspace_id>') on the
    internal OpenWA container (no separate domain needed);
  * drain_whatsapp() sends only inside the email sending window, under
    whatsapp_daily_cap, 60–240 s apart, re-checking the phone Suppression and
    the follow-up enrollment right before sending;
  * sidecar unreachable → the message stays queued with a clear error and is
    retried later; nothing raises.
The zero-risk fallback is wa_me_link(): a click-to-chat link the user opens
themselves (works with the sidecar off)."""

import logging
import os
import random
import re
from datetime import timedelta
from urllib.parse import quote

import requests
from django.utils import timezone

from .models import AppSettings, Lead, Suppression, WhatsAppMessage, WhatsAppTemplate, WorkspaceNotification
from .tenancy import current_workspace

log = logging.getLogger(__name__)

W = WhatsAppMessage.Statuses
TIMEOUT = 15
JITTER_MIN, JITTER_MAX = 60, 240
RETRY_AFTER = timedelta(minutes=10)
DISABLED_ERROR = 'WhatsApp sending is turned off in Sales Automation → WhatsApp.'
UNREACHABLE_ERROR = 'In-site OpenWA service is not reachable — will retry automatically.'

COUNTRY_CODES = {
    'india': '91', 'in': '91', 'united states': '1', 'usa': '1', 'us': '1', 'canada': '1',
    'united kingdom': '44', 'uk': '44', 'england': '44', 'united arab emirates': '971',
    'uae': '971', 'singapore': '65', 'australia': '61', 'germany': '49', 'france': '33',
    'saudi arabia': '966', 'qatar': '974', 'malaysia': '60', 'sri lanka': '94',
    'nepal': '977', 'bangladesh': '880', 'south africa': '27', 'new zealand': '64',
}
DEFAULT_CC = '91'

DEFAULT_WA_TEMPLATES = (
    ('Quick Intro', 'intro',
     'Hi {{company}} team, this is {{sender_name}}. I shared a short email with ideas for {{website}} — happy to send the summary here if easier. Reply STOP anytime.'),
    ('Email Follow-up Ping', 'followup',
     'Hi, following up on my note to {{company}} earlier this week. Would a 10-minute chat be useful? — {{sender_name}}'),
    ('Meeting Confirmation', 'meeting',
     'Hi {{company}} team, looking forward to our call! Let me know if you need anything beforehand. — {{sender_name}}'),
)


class SidecarError(Exception):
    pass


def country_code(country='', state=''):
    key = (country or '').strip().lower()
    if key in COUNTRY_CODES:
        return COUNTRY_CODES[key]
    return DEFAULT_CC


def normalize_phone(raw, country='', state=''):
    """E.164 ('+919876543210') or '' when it can't be a real number."""
    raw = (raw or '').strip()
    if not raw:
        return ''
    raw = re.split(r'(?i)\s*(?:ext\.?|x|/|,)\s*\d', raw)[0]
    plus = raw.startswith('+') or raw.startswith('00')
    digits = re.sub(r'\D', '', raw)
    if raw.startswith('00'):
        digits = digits[2:]
    if not plus:
        cc = country_code(country, state)
        digits = digits.lstrip('0')
        if not (digits.startswith(cc) and len(digits) >= len(cc) + 8 and
                (cc != '91' or len(digits) == 12)):
            digits = cc + digits
    if not 8 <= len(digits) <= 15:
        return ''
    if digits.startswith('91') and len(digits) != 12:
        return ''
    return '+' + digits


def wa_me_link(phone, text):
    """Click-to-chat link with the message pre-filled (no automation)."""
    return f'https://wa.me/{phone.lstrip("+")}?text={quote(text or "")}'


def ensure_default_templates():
    """Seed starter WhatsApp templates once per workspace."""
    if WhatsAppTemplate.objects.exists():
        return
    for name, cat, body in DEFAULT_WA_TEMPLATES:
        WhatsAppTemplate.objects.create(name=name, category=cat, body=body)


# ------------------------------------------------------------------
# OpenWA gateway client (github.com/rmyndharis/OpenWA)
# ------------------------------------------------------------------

LEGACY_OPENWA_SESSION = 'sales'
API_KEY_HEADER = 'X-API-Key'
_CONNECTED_STATES = {'ready', 'connected', 'authenticated'}


class _SessionMissing(SidecarError):
    """Gateway is up but our session doesn't exist yet (first run)."""


def workspace_session_name():
    """Per-workspace OpenWA session name so tenants never share a phone session."""
    ws = current_workspace()
    if ws and getattr(ws, 'pk', None):
        return f'wp-ws-{ws.pk}'
    return LEGACY_OPENWA_SESSION


_INTERNAL_OPENWA_URLS = {
    'http://whatsapp-sidecar:8002',
    'http://openwa:2785',
    'http://openwa-api:2785',
    'http://127.0.0.1:2785',
    'http://localhost:2785',
}


def effective_openwa_config(s=None):
    """Resolve (base_url, api_key): valid external http(s) workspace override wins;
    internal/default OpenWA addresses always use the platform OPENWA_API_KEY so a
    stale or browser-autofilled workspace secret never causes a 401 rejection."""
    s = s or AppSettings.load()
    env_url = os.environ.get('OPENWA_URL', 'http://127.0.0.1:2785').strip().rstrip('/')
    env_key = os.environ.get('OPENWA_API_KEY', 'warmpulse-openwa-internal').strip()
    raw_override = (s.whatsapp_sidecar_url or '').strip().rstrip('/')
    if (
        not raw_override.startswith(('http://', 'https://'))
        or raw_override in _INTERNAL_OPENWA_URLS
        or raw_override == env_url
    ):
        raw_override = ''
    base = raw_override or env_url
    key = ((s.whatsapp_secret or '').strip() if raw_override else '') or env_key
    return base, key


def _openwa(method, path, s=None, **kw):
    s = s or AppSettings.load()
    base, key = effective_openwa_config(s)
    if not base:
        raise SidecarError('No OpenWA gateway address configured.')
    env_key = os.environ.get('OPENWA_API_KEY', 'warmpulse-openwa-internal').strip()
    headers = {API_KEY_HEADER: key} if key else {}
    try:
        resp = requests.request(method, f'{base}/api{path}',
                                headers=headers,
                                timeout=TIMEOUT, **kw)
        if resp.status_code == 401 and env_key and key != env_key:
            resp = requests.request(method, f'{base}/api{path}',
                                    headers={API_KEY_HEADER: env_key},
                                    timeout=TIMEOUT, **kw)
    except requests.RequestException as exc:
        raise SidecarError(UNREACHABLE_ERROR) from exc
    if resp.status_code == 401:
        raise SidecarError('WhatsApp gateway authentication failed — check OPENWA_API_KEY on the server.')
    try:
        data = resp.json()
    except ValueError:
        data = {}
    if resp.status_code == 404:
        raise _SessionMissing('session not found')
    if resp.status_code >= 400:
        raise SidecarError((data.get('message') if isinstance(data, dict) else '') or
                           f'OpenWA gateway error ({resp.status_code}).')
    return data


def _session_id(s=None, ensure=False):
    """OpenWA session routes take the session's UUID, not its name — resolve
    our workspace session from the list. ensure=True creates it when missing."""
    target = workspace_session_name()

    def find():
        rows = _openwa('GET', '/sessions', s)
        rows = rows if isinstance(rows, list) else rows.get('items', [])
        for row in rows:
            if row.get('name') == target:
                return row.get('id')
        # backwards-compatible fallback for single-tenant legacy 'sales' session
        if not any((r.get('name') or '').startswith('wp-ws-') for r in rows):
            for row in rows:
                if row.get('name') == LEGACY_OPENWA_SESSION:
                    return row.get('id')
        return None

    sid = find()
    if sid is None and ensure:
        try:
            _openwa('POST', '/sessions', s, json={'name': target})
        except SidecarError:
            pass
        sid = find()
        if sid:
            _start_session(sid, s)
    return sid


def _start_session(sid, s=None):
    """A 'created' session produces no QR until started — kick it once."""
    try:
        _openwa('POST', f'/sessions/{sid}/start', s)
    except SidecarError:
        pass


def _ensure_session(s=None):
    return _session_id(s, ensure=True)


def sidecar_status(s=None):
    """{'reachable', 'state', 'connected', 'error', 'sessionName', ...} — never raises."""
    s = s or AppSettings.load()
    session_name = workspace_session_name()
    try:
        sid = _session_id(s, ensure=True)
        if not sid:
            return {'reachable': True, 'state': 'initializing', 'connected': False, 'error': '',
                    'phone': '', 'pushName': '', 'connectedAt': '', 'sessionName': session_name}
        data = _openwa('GET', f'/sessions/{sid}', s)
        state = (data.get('status') or '').lower()
        if state == 'created':
            _start_session(sid, s)
            state = 'initializing'
        return {'reachable': True, 'state': state,
                'connected': state in _CONNECTED_STATES, 'error': '',
                'phone': data.get('phone') or '',
                'pushName': data.get('pushName') or '',
                'connectedAt': data.get('connectedAt') or '',
                'sessionName': session_name}
    except SidecarError as exc:
        return {'reachable': False, 'state': '', 'connected': False, 'error': str(exc),
                'phone': '', 'pushName': '', 'connectedAt': '', 'sessionName': session_name}


def sidecar_qr(s=None):
    """{'qr': data-url or '', 'error'} — the login QR to scan with the phone."""
    try:
        sid = _session_id(s, ensure=True)
        if not sid:
            return {'qr': '', 'error': 'session not found'}
        data = _openwa('GET', f'/sessions/{sid}/qr', s)
        return {'qr': data.get('qrCode') or data.get('qr') or '', 'error': ''}
    except SidecarError as exc:
        return {'qr': '', 'error': str(exc)}


def sidecar_logout(s=None):
    """Stop & remove this workspace's OpenWA session so a different phone can pair."""
    try:
        sid = _session_id(s, ensure=False)
        if not sid:
            return {'ok': True, 'detail': 'No active session.'}
        try:
            _openwa('POST', f'/sessions/{sid}/stop', s)
        except SidecarError:
            pass
        try:
            _openwa('DELETE', f'/sessions/{sid}', s)
        except SidecarError:
            pass
        return {'ok': True, 'detail': 'Disconnected WhatsApp session.'}
    except SidecarError as exc:
        return {'ok': False, 'detail': str(exc)}


def sidecar_send(to, text, s=None):
    sid = _session_id(s, ensure=True)
    if not sid:
        raise SidecarError('WhatsApp session is not ready yet — try again in a minute.')
    chat = re.sub(r'\D', '', to or '')
    if not 8 <= len(chat) <= 15:
        raise SidecarError('Not a valid WhatsApp number.')
    _openwa('POST', f'/sessions/{sid}/messages/send-text', s,
            json={'chatId': f'{chat}@c.us', 'text': text})
    return {'ok': True}


def sidecar_chats(s=None):
    """The linked phone's own chat list — the gateway's parsed body
    ({'chats': [{chatId, name, lastMessage, ts}, …]})."""
    sid = _session_id(s, ensure=True)
    if not sid:
        raise SidecarError('WhatsApp session is not ready yet — try again in a minute.')
    return _openwa('GET', f'/sessions/{sid}/chats', s)


def sidecar_chat_messages(s, chat_id, count=100):
    """One chat's recent messages ({'chatId', 'name', 'messages': […]}); count 1–500."""
    sid = _session_id(s, ensure=True)
    if not sid:
        raise SidecarError('WhatsApp session is not ready yet — try again in a minute.')
    return _openwa('GET', f'/sessions/{sid}/chats/messages', s,
                   params={'chatId': chat_id, 'count': count})


def sidecar_reply(s, chat_id, text):
    """Reply into an existing chat by its full JID — a person (@c.us) or a
    group (@g.us); the gateway's send-text route takes the jid form."""
    sid = _session_id(s, ensure=True)
    if not sid:
        raise SidecarError('WhatsApp session is not ready yet — try again in a minute.')
    _openwa('POST', f'/sessions/{sid}/messages/send-text', s,
            json={'jid': chat_id, 'text': text})
    return {'ok': True}


# ------------------------------------------------------------------
# Inbound WhatsApp webhook intake (OpenWA -> WarmPulse Conversations & Triggers)
# ------------------------------------------------------------------

_STOP_WORDS = {'stop', 'unsubscribe', 'remove', 'opt out', 'optout'}


def record_inbound_whatsapp(raw_phone, text, sender_name=''):
    """Record an incoming WhatsApp message for the current workspace, stop active
    sequences, handle STOP opt-outs, create a notification, and fire triggers."""
    phone = normalize_phone(raw_phone)
    text = (text or '').strip()
    if not phone or not text:
        return None

    digits_tail = re.sub(r'\D', '', phone)[-10:]
    lead = None
    if digits_tail:
        for cand in Lead.objects.exclude(contact_phone='')[:500]:
            if re.sub(r'\D', '', cand.contact_phone or '').endswith(digits_tail):
                lead = cand
                break

    company = lead.company if lead else (sender_name or phone)
    msg = WhatsAppMessage.objects.create(
        lead=lead,
        direction=WhatsAppMessage.Directions.INBOUND,
        company=company[:200],
        sender_name=(sender_name or '')[:200],
        to_phone=phone,
        text=text,
        status=W.RECEIVED,
        sent_at=timezone.now(),
    )

    lowered = text.lower().strip('.! ')
    from . import sequences
    if lowered in _STOP_WORDS:
        Suppression.add_phone(phone, reason=Suppression.Reasons.UNSUBSCRIBE, source='whatsapp-stop')
        if lead:
            sequences.stop_for_lead(lead.pk, 'Opted out on WhatsApp')
    elif lead:
        sequences.stop_for_lead(lead.pk, 'Replied on WhatsApp')

    WorkspaceNotification.objects.create(
        kind=WorkspaceNotification.Kinds.WHATSAPP,
        title=f'WhatsApp reply from {company}',
        body=text[:240],
        link_page='conversations',
        link_sub=str(lead.pk) if lead else '',
        lead=lead,
    )

    try:
        from .automation import emit_event
        emit_event('whatsapp.received', lead=lead, extra={'phone': phone, 'text': text, 'company': company})
    except Exception as exc:
        log.warning('Automation emit failed for whatsapp.received: %s', exc)

    return msg


# ------------------------------------------------------------------
# Approve → queue → drain (mirrors the email outbox)
# ------------------------------------------------------------------

def sent_today(now=None):
    from .outbox import day_bounds, local
    start, end = day_bounds(local(now or timezone.now()).date())
    return WhatsAppMessage.objects.filter(
        direction=WhatsAppMessage.Directions.OUTBOUND,
        status=W.SENT, sent_at__gte=start, sent_at__lt=end,
    ).count()


def next_slot(now=None, s=None):
    """In-window time after the last booked/sent message + 60–240 s jitter."""
    from .outbox import next_window_start
    now = now or timezone.now()
    s = s or AppSettings.load()
    last = (WhatsAppMessage.objects.filter(
                direction=WhatsAppMessage.Directions.OUTBOUND,
                status__in=[W.QUEUED, W.SENDING, W.SENT])
            .exclude(scheduled_for__isnull=True).order_by('-scheduled_for')
            .values_list('scheduled_for', flat=True).first())
    base = max(now, last + timedelta(seconds=random.randint(JITTER_MIN, JITTER_MAX))) if last else now
    return next_window_start(base, s)


def approve_message(msg_id, text=None):
    """Human approval — the ONLY way an outbound WhatsApp message gets queued."""
    if text is not None:
        WhatsAppMessage.objects.filter(pk=msg_id, status__in=[W.DRAFT, W.FAILED]).update(text=text)
    slot = next_slot()
    n = WhatsAppMessage.objects.filter(pk=msg_id, status__in=[W.DRAFT, W.FAILED]).update(
        status=W.QUEUED, scheduled_for=slot, error='', updated_at=timezone.now())
    return WhatsAppMessage.objects.filter(pk=msg_id).first() if n else None


def reject_message(msg_id):
    return bool(WhatsAppMessage.objects.filter(pk=msg_id, status__in=[W.DRAFT, W.QUEUED, W.FAILED])
                .update(status=W.REJECTED, updated_at=timezone.now()))


def _defer(msg, error, when):
    WhatsAppMessage.objects.filter(pk=msg.pk, status__in=[W.QUEUED, W.SENDING]).update(
        status=W.QUEUED, error=error[:500], scheduled_for=when, updated_at=timezone.now())


def send_message(msg, s, now):
    """Claim (QUEUED → SENDING) + final checks + sidecar. Returns status."""
    from .sequences import STOPPED_ERROR, enrollment_allows_send
    if not WhatsAppMessage.objects.filter(pk=msg.pk, status=W.QUEUED).update(
            status=W.SENDING, updated_at=now):
        return None
    if Suppression.is_phone_suppressed(msg.to_phone):
        WhatsAppMessage.objects.filter(pk=msg.pk).update(
            status=W.REJECTED, error='This number opted out of WhatsApp messages.')
        return W.REJECTED
    if msg.enrollment_id and not enrollment_allows_send(msg.enrollment_id):
        WhatsAppMessage.objects.filter(pk=msg.pk).update(status=W.REJECTED, error=STOPPED_ERROR)
        return W.REJECTED
    from billing.entitlements import BillingError, check
    try:
        check(current_workspace(), 'whatsapp')
    except BillingError:
        _defer(msg, 'WhatsApp is not included in your plan, or the subscription is inactive.',
               now + RETRY_AFTER)
        return W.QUEUED
    try:
        sidecar_send(msg.to_phone, msg.text, s)
    except SidecarError as exc:
        _defer(msg, str(exc), now + RETRY_AFTER)
        return W.QUEUED
    except Exception as exc:
        log.warning('WhatsApp send %s failed: %s', msg.pk, exc)
        _defer(msg, UNREACHABLE_ERROR, now + RETRY_AFTER)
        return W.QUEUED
    WhatsAppMessage.objects.filter(pk=msg.pk).update(status=W.SENT, sent_at=timezone.now(), error='')
    return W.SENT


def drain_whatsapp(now=None, limit=20):
    """Send due approved WhatsApp messages of the ACTIVE workspace."""
    from .outbox import in_window, next_window_start
    now = now or timezone.now()
    s = AppSettings.load()
    stats = {'sent': 0, 'deferred': 0, 'rejected': 0}
    due = list(WhatsAppMessage.objects.filter(
        direction=WhatsAppMessage.Directions.OUTBOUND,
        status=W.QUEUED, scheduled_for__lte=now,
    ).order_by('scheduled_for', 'id')[:limit])
    if not due:
        return stats
    if not s.whatsapp_enabled:
        WhatsAppMessage.objects.filter(pk__in=[m.pk for m in due]).update(error=DISABLED_ERROR)
        stats['deferred'] = len(due)
        return stats
    if not in_window(now, s):
        return stats
    room = int(s.whatsapp_daily_cap or 0) - sent_today(now)
    for i, msg in enumerate(due):
        if room <= 0:
            nxt = next_window_start(now, s, skip_today=True)
            for m in due[i:]:
                _defer(m, 'Daily WhatsApp limit reached — goes out next sending day.', nxt)
            stats['deferred'] += len(due) - i
            break
        result = send_message(msg, s, now)
        if result == W.SENT:
            stats['sent'] += 1
            room -= 1
            for m in due[i + 1:]:
                WhatsAppMessage.objects.filter(pk=m.pk, status=W.QUEUED).update(
                    scheduled_for=now + timedelta(seconds=random.randint(JITTER_MIN, JITTER_MAX)))
            break
        if result == W.REJECTED:
            stats['rejected'] += 1
        elif result == W.QUEUED:
            stats['deferred'] += 1
            break
    return stats


def drain_all_workspaces():
    from .models import Workspace
    from .tenancy import workspace_context
    for ws in Workspace.all_tenants.filter(is_active=True).order_by('id'):
        from billing.entitlements import has_paid_access
        if not has_paid_access(ws):
            continue
        try:
            with workspace_context(ws):
                drain_whatsapp()
        except Exception as exc:
            log.warning('WhatsApp drain failed [%s]: %s', ws.slug, exc)
