"""Calling engine — Merged Asterisk 22 + FreePBX 17 (AMI/ARI/AudioSocket),
Indian & Global SIP carriers (Exotel, Vobiz, Telnyx, Plivo), Pipecat/LiveKit
AI voice, Deepgram transcripts, compliance guardrails, and Twenty CRM sync."""

import logging
import re
import socket
from urllib.parse import urlparse

import requests
from django.utils import timezone

from . import integrations
from .models import CallLog, IntegrationConnection, OutreachTask

log = logging.getLogger(__name__)

CALLING_PROVIDERS = {
    IntegrationConnection.Providers.ASTERISK_FREEPBX,
    IntegrationConnection.Providers.EXOTEL,
    IntegrationConnection.Providers.VOBIZ,
    IntegrationConnection.Providers.TELNYX,
    IntegrationConnection.Providers.PLIVO,
}

HTTP_TIMEOUT = 8


class CallError(Exception):
    pass


class CallComplianceError(CallError):
    pass


def normalize_dial_number(raw):
    cleaned = re.sub(r'[^\d+]', '', (raw or '').strip())
    return cleaned


def is_uk_number(number, lead=None):
    n = normalize_dial_number(number)
    if n.startswith('+44') or n.startswith('0044'):
        return True
    if lead is not None:
        if (lead.jurisdiction or '').upper() == 'UK_PECR':
            return True
        c = (lead.country or '').strip().lower()
        if c in ('uk', 'united kingdom', 'great britain', 'gb'):
            return True
    return False


def is_india_number(number, lead=None):
    n = normalize_dial_number(number)
    if n.startswith('+91') or n.startswith('0091'):
        return True
    if lead is not None:
        if (lead.jurisdiction or '').upper() == 'IN_DPDP':
            return True
        if (lead.country or '').strip().lower() in ('india', 'in'):
            return True
    return False


def check_call_compliance(to_number, lead=None, provider='', ai_voice_engine='', recording_notice_played=True):
    """Enforce WarmPulse calling compliance rules (UK PECR Reg. 19, DPDPA/GDPR
    recording notice, Do-Not-Contact suppression, and carrier rules)."""
    num = normalize_dial_number(to_number)
    if not num or len(re.sub(r'\D', '', num)) < 6:
        raise CallComplianceError('Enter a valid destination phone number.')

    if lead is not None and lead.do_not_contact:
        raise CallComplianceError(f'{lead.company} is marked Do Not Contact.')

    ai_engine = (ai_voice_engine or '').strip().lower()
    if ai_engine in ('pipecat', 'livekit') and is_uk_number(num, lead=lead):
        raise CallComplianceError(
            'Blocked by UK PECR Reg. 19: automated AI voice calls to UK (+44) numbers are prohibited.'
        )

    if (provider or '').strip().lower() == 'twilio' and is_india_number(num, lead=lead):
        raise CallComplianceError(
            'Twilio is not supported for Indian (+91) numbers; use Exotel, Vobiz, or Asterisk/FreePBX SIP.'
        )

    if not recording_notice_played:
        raise CallComplianceError(
            'Recording disclosure notice must be enabled (required by US all-party consent, GDPR, and India DPDP Act).'
        )

    return num


def _ami_send(host, port, username, secret, action_lines):
    """Minimal Asterisk Manager Interface (AMI) TCP client (port 5038)."""
    sock = socket.create_connection((host, int(port)), timeout=HTTP_TIMEOUT)
    try:
        sock.settimeout(HTTP_TIMEOUT)
        sock.recv(1024)  # AMI banner
        login_pkt = f'Action: Login\r\nUsername: {username}\r\nSecret: {secret}\r\n\r\n'
        sock.sendall(login_pkt.encode('utf-8'))
        resp = sock.recv(2048).decode('utf-8', errors='replace')
        if 'Success' not in resp:
            raise CallError('AMI authentication failed.')

        pkt = '\r\n'.join(action_lines) + '\r\n\r\n'
        sock.sendall(pkt.encode('utf-8'))
        out = sock.recv(4096).decode('utf-8', errors='replace')
        sock.sendall(b'Action: Logoff\r\n\r\n')
        return out
    finally:
        sock.close()


def _exotel_originate(conn, cfg, clean_num, caller_id, ext):
    sid = (cfg.get('accountSid') or '').strip()
    api_key = (cfg.get('apiKey') or cfg.get('ariUser') or '').strip()
    api_token = (conn.api_key or cfg.get('apiToken') or '').strip()
    subdomain = (cfg.get('subdomain') or 'api.exotel.com').strip().replace('https://', '').replace('http://', '').rstrip('/')
    if not (sid and api_key and api_token):
        return None
    from_agent = (cfg.get('agentPhone') or ext or caller_id).strip()
    exophone = (caller_id or cfg.get('callerId') or '').strip()
    if not from_agent or not exophone:
        raise CallError('Exotel requires Agent Phone (From) and ExoPhone (Caller ID).')
    url = f'https://{subdomain}/v1/Accounts/{sid}/Calls/connect.json'
    resp = requests.post(
        url,
        auth=(api_key, api_token),
        data={'From': from_agent, 'To': clean_num, 'CallerId': exophone},
        timeout=HTTP_TIMEOUT,
    )
    resp.raise_for_status()
    body = resp.json() if resp.content else {}
    return str(((body.get('Call') or {}).get('Sid')) or body.get('sid') or '')[:160]


def _telnyx_originate(conn, cfg, clean_num, caller_id):
    api_key = (conn.api_key or '').strip()
    connection_id = (cfg.get('connectionId') or '').strip()
    from_num = (caller_id or cfg.get('callerId') or '').strip()
    if not (api_key and connection_id and from_num):
        return None
    url = (conn.target_url or 'https://api.telnyx.com/v2/calls').strip()
    resp = requests.post(
        url,
        headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
        json={'connection_id': connection_id, 'to': clean_num, 'from': from_num},
        timeout=HTTP_TIMEOUT,
    )
    resp.raise_for_status()
    body = resp.json() if resp.content else {}
    return str(((body.get('data') or {}).get('call_control_id')) or '')[:160]


def _plivo_originate(conn, cfg, clean_num, caller_id):
    auth_id = (cfg.get('authId') or '').strip()
    auth_token = (conn.api_key or '').strip()
    from_num = (caller_id or cfg.get('callerId') or '').strip()
    answer_url = (cfg.get('answerUrl') or conn.target_url or '').strip()
    if not (auth_id and auth_token and from_num):
        return None
    url = f'https://api.plivo.com/v1/Account/{auth_id}/Call/'
    payload = {'from': from_num, 'to': clean_num}
    if answer_url:
        payload['answer_url'] = answer_url
    resp = requests.post(url, auth=(auth_id, auth_token), json=payload, timeout=HTTP_TIMEOUT)
    resp.raise_for_status()
    body = resp.json() if resp.content else {}
    return str(body.get('request_uuid') or '')[:160]


def test_calling_connection(conn):
    """Test Asterisk 22 + FreePBX 17 (ARI or AMI) or SIP carrier API/webhook."""
    cfg = conn.config or {}
    if conn.provider == IntegrationConnection.Providers.ASTERISK_FREEPBX:
        ari_url = (cfg.get('ariUrl') or conn.target_url or '').strip().rstrip('/')
        ari_user = (cfg.get('ariUser') or '').strip()
        ari_pass = (cfg.get('ariPassword') or conn.api_key or '').strip()
        ami_host = (cfg.get('amiHost') or '').strip()
        ami_port = int(cfg.get('amiPort') or 5038)
        ami_user = (cfg.get('amiUser') or '').strip()
        ami_secret = (cfg.get('amiSecret') or conn.api_key or '').strip()

        try:
            if ari_url:
                parsed = urlparse(ari_url)
                if parsed.scheme not in ('http', 'https'):
                    raise CallError('ARI URL must start with http:// or https://.')
                auth = (ari_user, ari_pass) if ari_user else None
                resp = requests.get(f'{ari_url}/ari/asterisk/info', auth=auth, timeout=HTTP_TIMEOUT)
                resp.raise_for_status()
                IntegrationConnection.objects.filter(pk=conn.pk).update(
                    last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
                return 'Asterisk ARI connected (FreePBX-safe mode).'
            if ami_host and ami_user:
                out = _ami_send(ami_host, ami_port, ami_user, ami_secret, ['Action: Ping'])
                if 'Pong' not in out and 'Success' not in out:
                    raise CallError('AMI Ping did not return Pong.')
                IntegrationConnection.objects.filter(pk=conn.pk).update(
                    last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
                return 'Asterisk AMI connected (FreePBX-safe mode).'
            raise CallError('Set either ARI URL or AMI Host + Username in config.')
        except Exception as exc:
            err = str(exc)[:480]
            IntegrationConnection.objects.filter(pk=conn.pk).update(
                last_error=err, updated_at=timezone.now())
            raise CallError(err) from exc

    if conn.provider == IntegrationConnection.Providers.EXOTEL and cfg.get('accountSid'):
        sid = cfg.get('accountSid').strip()
        api_key = (cfg.get('apiKey') or '').strip()
        api_token = (conn.api_key or '').strip()
        subdomain = (cfg.get('subdomain') or 'api.exotel.com').strip().replace('https://', '').replace('http://', '').rstrip('/')
        try:
            resp = requests.get(
                f'https://{subdomain}/v1/Accounts/{sid}.json',
                auth=(api_key, api_token),
                timeout=HTTP_TIMEOUT,
            )
            resp.raise_for_status()
            IntegrationConnection.objects.filter(pk=conn.pk).update(
                last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
            return 'Exotel India PSTN account verified.'
        except Exception as exc:
            err = str(exc)[:480]
            IntegrationConnection.objects.filter(pk=conn.pk).update(last_error=err, updated_at=timezone.now())
            raise CallError(err) from exc

    if conn.provider == IntegrationConnection.Providers.TELNYX and conn.api_key:
        try:
            resp = requests.get(
                'https://api.telnyx.com/v2/balance',
                headers={'Authorization': f'Bearer {conn.api_key.strip()}'},
                timeout=HTTP_TIMEOUT,
            )
            resp.raise_for_status()
            IntegrationConnection.objects.filter(pk=conn.pk).update(
                last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
            return 'Telnyx SIP API key verified.'
        except Exception as exc:
            err = str(exc)[:480]
            IntegrationConnection.objects.filter(pk=conn.pk).update(last_error=err, updated_at=timezone.now())
            raise CallError(err) from exc

    if conn.provider == IntegrationConnection.Providers.PLIVO and cfg.get('authId') and conn.api_key:
        try:
            auth_id = cfg.get('authId').strip()
            resp = requests.get(
                f'https://api.plivo.com/v1/Account/{auth_id}/',
                auth=(auth_id, conn.api_key.strip()),
                timeout=HTTP_TIMEOUT,
            )
            resp.raise_for_status()
            IntegrationConnection.objects.filter(pk=conn.pk).update(
                last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
            return 'Plivo Voice API credentials verified.'
        except Exception as exc:
            err = str(exc)[:480]
            IntegrationConnection.objects.filter(pk=conn.pk).update(last_error=err, updated_at=timezone.now())
            raise CallError(err) from exc

    if conn.target_url:
        integrations.send_to_connection(conn, 'call.test', {
            'company': 'WarmPulse Voice',
            'summary': f'Test ping for {conn.get_provider_display()}.',
        })
        return f'{conn.get_provider_display()} endpoint reachable.'
    return f'{conn.get_provider_display()} configuration saved.'


def originate_call(
    to_number,
    lead=None,
    provider=CallLog.Providers.ASTERISK_FREEPBX,
    extension='',
    from_number='',
    ai_voice_engine='',
    recording_notice_played=True,
    notes='',
):
    """Originate a call through Asterisk 22 + FreePBX 17 (ARI/AMI) or configured carrier,
    after passing compliance checks."""
    try:
        clean_num = check_call_compliance(
            to_number,
            lead=lead,
            provider=provider,
            ai_voice_engine=ai_voice_engine,
            recording_notice_played=recording_notice_played,
        )
    except CallComplianceError as exc:
        CallLog.objects.create(
            lead=lead,
            provider=provider if provider in dict(CallLog.Providers.choices) else CallLog.Providers.MANUAL,
            direction=CallLog.Directions.OUTBOUND,
            to_number=normalize_dial_number(to_number) or str(to_number)[:40],
            from_number=(from_number or '')[:40],
            extension=(extension or '')[:40],
            status=CallLog.Statuses.BLOCKED,
            ai_voice_engine=(ai_voice_engine or '')[:40],
            recording_notice_played=bool(recording_notice_played),
            notes=(notes or '')[:2000],
            error=str(exc)[:480],
            started_at=timezone.now(),
        )
        raise

    conn = IntegrationConnection.objects.filter(provider=provider, enabled=True).first()
    cfg = (conn.config or {}) if conn else {}
    ext = (extension or cfg.get('defaultExtension') or '100').strip()
    caller_id = (from_number or cfg.get('callerId') or '').strip()
    sip_context = (cfg.get('sipContext') or 'from-internal').strip()
    endpoint_prefix = (cfg.get('endpointPrefix') or 'PJSIP/').strip()

    call_log = CallLog.objects.create(
        lead=lead,
        provider=provider if provider in dict(CallLog.Providers.choices) else CallLog.Providers.MANUAL,
        direction=CallLog.Directions.OUTBOUND,
        to_number=clean_num[:40],
        from_number=caller_id[:40],
        extension=ext[:40],
        status=CallLog.Statuses.QUEUED,
        ai_voice_engine=(ai_voice_engine or '')[:40],
        recording_notice_played=bool(recording_notice_played),
        notes=(notes or '')[:2000],
        started_at=timezone.now(),
    )

    if conn and provider == CallLog.Providers.ASTERISK_FREEPBX:
        ari_url = (cfg.get('ariUrl') or conn.target_url or '').strip().rstrip('/')
        ari_user = (cfg.get('ariUser') or '').strip()
        ari_pass = (cfg.get('ariPassword') or conn.api_key or '').strip()
        ami_host = (cfg.get('amiHost') or '').strip()
        ami_port = int(cfg.get('amiPort') or 5038)
        ami_user = (cfg.get('amiUser') or '').strip()
        ami_secret = (cfg.get('amiSecret') or conn.api_key or '').strip()

        try:
            if ari_url:
                auth = (ari_user, ari_pass) if ari_user else None
                resp = requests.post(
                    f'{ari_url}/ari/channels',
                    auth=auth,
                    json={
                        'endpoint': f'{endpoint_prefix}{ext}',
                        'extension': clean_num,
                        'context': sip_context,
                        'priority': 1,
                        'callerId': caller_id or ext,
                    },
                    timeout=HTTP_TIMEOUT,
                )
                resp.raise_for_status()
                data = resp.json() if resp.content else {}
                call_log.external_call_id = str(data.get('id') or '')[:160]
                call_log.status = CallLog.Statuses.RINGING
                call_log.save(update_fields=['external_call_id', 'status', 'updated_at'])
            elif ami_host and ami_user:
                out = _ami_send(ami_host, ami_port, ami_user, ami_secret, [
                    'Action: Originate',
                    f'Channel: {endpoint_prefix}{ext}',
                    f'Exten: {clean_num}',
                    f'Context: {sip_context}',
                    'Priority: 1',
                    f'CallerID: {caller_id or ext}',
                    'Async: true',
                ])
                if 'Error' in out and 'Success' not in out:
                    raise CallError(out[:300])
                call_log.status = CallLog.Statuses.RINGING
                call_log.save(update_fields=['status', 'updated_at'])
        except Exception as exc:
            call_log.status = CallLog.Statuses.FAILED
            call_log.error = str(exc)[:480]
            call_log.save(update_fields=['status', 'error', 'updated_at'])
            raise CallError(str(exc)) from exc
    elif conn and provider == CallLog.Providers.EXOTEL and cfg.get('accountSid'):
        try:
            ext_id = _exotel_originate(conn, cfg, clean_num, caller_id, ext)
            if ext_id is not None:
                call_log.external_call_id = ext_id
                call_log.status = CallLog.Statuses.RINGING
                call_log.save(update_fields=['external_call_id', 'status', 'updated_at'])
        except Exception as exc:
            call_log.status = CallLog.Statuses.FAILED
            call_log.error = str(exc)[:480]
            call_log.save(update_fields=['status', 'error', 'updated_at'])
            raise CallError(str(exc)) from exc
    elif conn and provider == CallLog.Providers.TELNYX and cfg.get('connectionId') and conn.api_key:
        try:
            ext_id = _telnyx_originate(conn, cfg, clean_num, caller_id)
            if ext_id is not None:
                call_log.external_call_id = ext_id
                call_log.status = CallLog.Statuses.RINGING
                call_log.save(update_fields=['external_call_id', 'status', 'updated_at'])
        except Exception as exc:
            call_log.status = CallLog.Statuses.FAILED
            call_log.error = str(exc)[:480]
            call_log.save(update_fields=['status', 'error', 'updated_at'])
            raise CallError(str(exc)) from exc
    elif conn and provider == CallLog.Providers.PLIVO and cfg.get('authId') and conn.api_key:
        try:
            ext_id = _plivo_originate(conn, cfg, clean_num, caller_id)
            if ext_id is not None:
                call_log.external_call_id = ext_id
                call_log.status = CallLog.Statuses.RINGING
                call_log.save(update_fields=['external_call_id', 'status', 'updated_at'])
        except Exception as exc:
            call_log.status = CallLog.Statuses.FAILED
            call_log.error = str(exc)[:480]
            call_log.save(update_fields=['status', 'error', 'updated_at'])
            raise CallError(str(exc)) from exc
    elif conn and conn.target_url:
        try:
            integrations.send_to_connection(conn, 'call.originate', {
                'callId': call_log.pk,
                'to': clean_num,
                'from': caller_id,
                'extension': ext,
                'aiVoiceEngine': ai_voice_engine,
                'recordingNoticePlayed': recording_notice_played,
                'company': lead.company if lead else '',
            })
            call_log.status = CallLog.Statuses.RINGING
            call_log.save(update_fields=['status', 'updated_at'])
        except Exception as exc:
            call_log.status = CallLog.Statuses.FAILED
            call_log.error = str(exc)[:480]
            call_log.save(update_fields=['status', 'error', 'updated_at'])
            raise CallError(str(exc)) from exc

    return call_log


def complete_call(call_log, disposition='', duration_sec=0, notes='', transcript='', recording_consent=False):
    """Finalize a call with disposition + Deepgram transcript, log timeline task,
    fire call.completed automation rule, and push note to Twenty CRM."""
    now = timezone.now()
    call_log.status = CallLog.Statuses.COMPLETED
    if disposition:
        call_log.disposition = str(disposition).strip()[:80]
    if duration_sec is not None:
        call_log.duration_sec = max(0, int(duration_sec))
    if notes:
        call_log.notes = str(notes).strip()
    if transcript:
        call_log.transcript = str(transcript).strip()
    call_log.recording_consent = bool(recording_consent)
    call_log.ended_at = call_log.ended_at or now
    call_log.save()

    if call_log.lead is not None:
        summary_lines = [
            f'Provider: {call_log.get_provider_display()} ({call_log.to_number})',
            f'Disposition: {call_log.disposition or "Completed"} · Duration: {call_log.duration_sec}s',
        ]
        if call_log.notes:
            summary_lines.append(f'Notes: {call_log.notes}')
        if call_log.transcript:
            summary_lines.append(f'Transcript:\n{call_log.transcript[:2000]}')
        body = '\n'.join(summary_lines)

        OutreachTask.objects.create(
            lead=call_log.lead,
            title=f'Call · {call_log.disposition or "Completed"} ({call_log.to_number})'[:240],
            channel=OutreachTask.Channels.CALL,
            message=body[:2000],
            status=OutreachTask.Statuses.DONE,
            completed_at=now,
            due_at=now,
        )

        try:
            from .automation import emit_event
            emit_event('call.completed', lead=call_log.lead, extra={
                'callId': call_log.pk,
                'company': call_log.lead.company,
                'disposition': call_log.disposition,
                'durationSec': call_log.duration_sec,
                'provider': call_log.provider,
            })
        except Exception as exc:
            log.warning('emit_event call.completed failed: %s', exc)

        try:
            integrations.push_note_to_twenty(
                call_log.lead,
                title=f'Call: {call_log.disposition or "Completed"} ({call_log.to_number})',
                body=body,
            )
        except Exception as exc:
            log.warning('Twenty CRM call note push failed: %s', exc)

    return call_log
