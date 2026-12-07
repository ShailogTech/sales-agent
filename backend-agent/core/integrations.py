"""Business software & outreach integrations — Twenty CRM, LinkedIn Lead Sync,
Calendars, Webhooks, Slack/Teams, Activepieces/n8n/Zapier, External CRMs
(Zoho, HubSpot, Pipedrive), and Google Sheets / CSV sync."""

import csv
import hashlib
import hmac
import io
import ipaddress
import json
import logging
import secrets
import socket
from urllib.parse import quote, urlparse

import requests
from django.utils import timezone

from .models import (IntegrationConnection, Lead, OutreachTask, Potential,
                     WorkspaceNotification)

log = logging.getLogger(__name__)

HTTP_TIMEOUT = 10


class IntegrationError(Exception):
    pass


def _assert_safe_public_url(raw_url):
    """SSRF guard: allow http(s) to public routable hosts only."""
    parsed = urlparse((raw_url or '').strip())
    if parsed.scheme not in ('http', 'https') or not parsed.hostname:
        raise IntegrationError('Enter a valid https:// or http:// URL.')
    host = parsed.hostname.strip().lower()
    if host in ('localhost', '127.0.0.1', '::1', '0.0.0.0') or host.endswith('.internal'):
        raise IntegrationError('Internal or localhost URLs are not permitted.')
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == 'https' else 80))
    except socket.gaierror as exc:
        raise IntegrationError(f'Could not resolve host {host}.') from exc
    for info in infos:
        addr_str = info[4][0]
        ip = ipaddress.ip_address(addr_str)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise IntegrationError('Private or internal network addresses are blocked.')
    return raw_url.strip()


def ensure_webhook_token(conn):
    if not conn.webhook_token:
        conn.webhook_token = secrets.token_urlsafe(24)
        conn.save(update_fields=['webhook_token', 'updated_at'])
    return conn.webhook_token


# ------------------------------------------------------------------
# Outgoing Webhooks, Slack, Teams, n8n, Zapier
# ------------------------------------------------------------------

OUTBOUND_EVENT_PROVIDERS = {
    IntegrationConnection.Providers.WEBHOOK,
    IntegrationConnection.Providers.N8N,
    IntegrationConnection.Providers.ACTIVEPIECES,
    IntegrationConnection.Providers.ZAPIER,
    IntegrationConnection.Providers.SLACK,
    IntegrationConnection.Providers.TEAMS,
}


def format_outbound_payload(conn, event_name, payload):
    company = payload.get('company') or 'Workspace'
    summary = payload.get('summary') or f'WarmPulse event: {event_name}'
    if conn.provider == IntegrationConnection.Providers.SLACK:
        return {'text': f'*{event_name}* · *{company}*\n{summary}'}
    if conn.provider == IntegrationConnection.Providers.TEAMS:
        return {'text': f'**{event_name}** — **{company}**\n\n{summary}'}
    return {
        'event': event_name,
        'timestamp': timezone.now().isoformat(),
        'data': payload,
    }


def send_to_connection(conn, event_name, payload):
    url = _assert_safe_public_url(conn.target_url)
    body_obj = format_outbound_payload(conn, event_name, payload)
    raw = json.dumps(body_obj).encode('utf-8')
    headers = {'Content-Type': 'application/json', 'User-Agent': 'WarmPulse-Integrations/1.0'}
    if conn.api_key:
        sig = hmac.new(conn.api_key.encode('utf-8'), raw, hashlib.sha256).hexdigest()
        headers['X-WarmPulse-Signature'] = f'sha256={sig}'
    try:
        resp = requests.post(url, data=raw, headers=headers, timeout=HTTP_TIMEOUT)
        resp.raise_for_status()
        IntegrationConnection.objects.filter(pk=conn.pk).update(
            last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
        return True
    except Exception as exc:
        err = str(exc)[:480]
        IntegrationConnection.objects.filter(pk=conn.pk).update(
            last_error=err, updated_at=timezone.now())
        raise IntegrationError(err) from exc


def dispatch_outbound_webhooks(event_name, payload):
    """Deliver event to all enabled Slack/Teams/Webhook/n8n/Zapier connections
    that subscribe to event_name (or have empty events = subscribe to all)."""
    sent = 0
    conns = IntegrationConnection.objects.filter(
        enabled=True, provider__in=OUTBOUND_EVENT_PROVIDERS,
    ).exclude(target_url='')
    for conn in conns:
        subscribed = conn.events or []
        if subscribed and event_name not in subscribed and '*' not in subscribed:
            continue
        try:
            send_to_connection(conn, event_name, payload)
            sent += 1
        except IntegrationError as exc:
            log.warning('Webhook dispatch [%s] failed: %s', conn.provider, exc)
    return sent


# ------------------------------------------------------------------
# External CRM Push (Twenty CRM, HubSpot, Pipedrive, Zoho CRM)
# ------------------------------------------------------------------

CRM_PROVIDERS = {
    IntegrationConnection.Providers.TWENTY_CRM,
    IntegrationConnection.Providers.HUBSPOT,
    IntegrationConnection.Providers.PIPEDRIVE,
    IntegrationConnection.Providers.ZOHO_CRM,
}


def _twenty_base_url(conn):
    base = (conn.target_url or '').strip().rstrip('/') or 'https://api.twenty.com'
    return _assert_safe_public_url(base).rstrip('/')


def _twenty_headers(conn):
    if not (conn.api_key or '').strip():
        raise IntegrationError('Twenty CRM API key (Bearer token) is required.')
    return {
        'Authorization': f'Bearer {conn.api_key.strip()}',
        'Content-Type': 'application/json',
        'User-Agent': 'WarmPulse-TwentySync/1.0',
    }


def _extract_domain(website):
    raw = (website or '').strip()
    if not raw:
        return ''
    if '://' not in raw:
        raw = 'https://' + raw
    return (urlparse(raw).hostname or '').lower()


def test_twenty_connection(conn):
    base = _twenty_base_url(conn)
    headers = _twenty_headers(conn)
    try:
        resp = requests.get(f'{base}/rest/companies', params={'limit': 1}, headers=headers, timeout=HTTP_TIMEOUT)
        resp.raise_for_status()
        IntegrationConnection.objects.filter(pk=conn.pk).update(
            last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
        return True
    except Exception as exc:
        err = str(exc)[:480]
        IntegrationConnection.objects.filter(pk=conn.pk).update(
            last_error=err, updated_at=timezone.now())
        raise IntegrationError(err) from exc


def push_lead_to_twenty(lead, conn):
    """Upsert Company + Person + compliance/call Note into Twenty CRM REST API."""
    base = _twenty_base_url(conn)
    headers = _twenty_headers(conn)
    domain = _extract_domain(lead.website)

    company_payload = {'name': lead.company}
    if domain:
        company_payload['domainName'] = {'primaryLinkUrl': f'https://{domain}', 'primaryLinkLabel': domain}

    company_id = (lead.twenty_company_id or '').strip()
    if company_id:
        resp = requests.patch(f'{base}/rest/companies/{company_id}', headers=headers, json=company_payload, timeout=HTTP_TIMEOUT)
        if resp.status_code == 404:
            company_id = ''
        else:
            resp.raise_for_status()

    if not company_id:
        resp = requests.post(f'{base}/rest/companies', headers=headers, json=company_payload, timeout=HTTP_TIMEOUT)
        resp.raise_for_status()
        data = resp.json() if resp.content else {}
        company_obj = data.get('data', {}).get('createCompany') or data.get('data') or data
        company_id = str(company_obj.get('id') or '')

    person_id = (lead.twenty_person_id or '').strip()
    if lead.contact_email or lead.contact_phone or lead.linkedin_url:
        person_payload = {
            'name': {'firstName': lead.company[:60], 'lastName': 'Contact'},
        }
        if company_id:
            person_payload['companyId'] = company_id
        if lead.contact_email:
            person_payload['emails'] = {'primaryEmail': lead.contact_email}
        if lead.contact_phone:
            person_payload['phones'] = {'primaryPhoneNumber': lead.contact_phone}
        if lead.linkedin_url:
            person_payload['linkedinLink'] = {'primaryLinkUrl': lead.linkedin_url, 'primaryLinkLabel': 'LinkedIn'}

        if person_id:
            p_resp = requests.patch(f'{base}/rest/people/{person_id}', headers=headers, json=person_payload, timeout=HTTP_TIMEOUT)
            if p_resp.status_code == 404:
                person_id = ''
            else:
                p_resp.raise_for_status()
        if not person_id:
            p_resp = requests.post(f'{base}/rest/people', headers=headers, json=person_payload, timeout=HTTP_TIMEOUT)
            p_resp.raise_for_status()
            p_data = p_resp.json() if p_resp.content else {}
            p_obj = p_data.get('data', {}).get('createPerson') or p_data.get('data') or p_data
            person_id = str(p_obj.get('id') or '')

    update_fields = []
    if company_id and company_id != lead.twenty_company_id:
        lead.twenty_company_id = company_id
        update_fields.append('twenty_company_id')
    if person_id and person_id != lead.twenty_person_id:
        lead.twenty_person_id = person_id
        update_fields.append('twenty_person_id')
    if update_fields:
        update_fields.append('updated_at')
        lead.save(update_fields=update_fields)

    IntegrationConnection.objects.filter(pk=conn.pk).update(
        last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
    return {'companyId': company_id, 'personId': person_id}


def push_note_to_twenty(lead, title, body):
    """Push a call transcript / activity note to all enabled Twenty CRM connections."""
    if lead is None:
        return 0
    conns = list(IntegrationConnection.objects.filter(
        enabled=True, provider=IntegrationConnection.Providers.TWENTY_CRM,
    ))
    pushed = 0
    for c in conns:
        try:
            if not lead.twenty_company_id and not lead.twenty_person_id:
                push_lead_to_twenty(lead, c)
            base = _twenty_base_url(c)
            headers = _twenty_headers(c)
            note_resp = requests.post(
                f'{base}/rest/notes',
                headers=headers,
                json={'title': (title or 'WarmPulse Activity')[:200], 'bodyV2': {'markdown': (body or '')[:4000]}},
                timeout=HTTP_TIMEOUT,
            )
            note_resp.raise_for_status()
            n_data = note_resp.json() if note_resp.content else {}
            n_obj = n_data.get('data', {}).get('createNote') or n_data.get('data') or n_data
            note_id = str(n_obj.get('id') or '')
            if note_id and (lead.twenty_company_id or lead.twenty_person_id):
                target = {'noteId': note_id}
                if lead.twenty_person_id:
                    target['personId'] = lead.twenty_person_id
                elif lead.twenty_company_id:
                    target['companyId'] = lead.twenty_company_id
                requests.post(f'{base}/rest/noteTargets', headers=headers, json=target, timeout=HTTP_TIMEOUT)
            pushed += 1
        except Exception as exc:
            log.warning('Twenty note push failed for lead %s: %s', lead.pk, exc)
    return pushed


def push_lead_to_crm(lead, conn=None):
    """Push a Lead (and its Potential deal stage if any) to enabled CRM connections."""
    if lead is None:
        return {'pushed': 0, 'errors': []}
    conns = [conn] if conn else list(
        IntegrationConnection.objects.filter(enabled=True, provider__in=CRM_PROVIDERS)
    )
    deal = lead.potentials.order_by('-id').first()
    record = {
        'company': lead.company,
        'website': lead.website,
        'email': lead.contact_email,
        'phone': lead.contact_phone,
        'industry': lead.industry,
        'country': lead.country,
        'state': lead.state,
        'score': lead.score,
        'linkedin_url': lead.linkedin_url,
        'description': (lead.description or '')[:500],
        'deal_stage': deal.stage if deal else '',
    }
    pushed = 0
    errors = []
    for c in conns:
        try:
            if c.provider == IntegrationConnection.Providers.TWENTY_CRM:
                push_lead_to_twenty(lead, c)
                pushed += 1
            elif c.target_url:
                send_to_connection(c, 'crm.lead_sync', record)
                pushed += 1
            elif c.provider == IntegrationConnection.Providers.HUBSPOT and c.api_key:
                resp = requests.post(
                    'https://api.hubapi.com/crm/v3/objects/contacts',
                    headers={'Authorization': f'Bearer {c.api_key}', 'Content-Type': 'application/json'},
                    json={'properties': {
                        'email': lead.contact_email or f'info@{lead.company.lower().replace(" ", "")}.example',
                        'company': lead.company,
                        'website': lead.website,
                        'phone': lead.contact_phone,
                        'industry': lead.industry,
                    }},
                    timeout=HTTP_TIMEOUT,
                )
                if resp.status_code not in (200, 201, 409):
                    resp.raise_for_status()
                IntegrationConnection.objects.filter(pk=c.pk).update(
                    last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
                pushed += 1
            elif c.provider == IntegrationConnection.Providers.PIPEDRIVE and c.api_key:
                resp = requests.post(
                    'https://api.pipedrive.com/v1/organizations',
                    params={'api_token': c.api_key},
                    json={'name': lead.company},
                    timeout=HTTP_TIMEOUT,
                )
                resp.raise_for_status()
                IntegrationConnection.objects.filter(pk=c.pk).update(
                    last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
                pushed += 1
            else:
                raise IntegrationError('Set either a webhook/API endpoint URL or API token.')
        except Exception as exc:
            err = str(exc)[:480]
            IntegrationConnection.objects.filter(pk=c.pk).update(
                last_error=err, updated_at=timezone.now())
            errors.append(f'{c.get_provider_display()}: {err}')
    return {'pushed': pushed, 'errors': errors}


# ------------------------------------------------------------------
# LinkedIn Outreach Workflow Helper
# ------------------------------------------------------------------

def build_linkedin_url(lead):
    if lead and (lead.linkedin_url or '').strip():
        return lead.linkedin_url.strip()
    q = f'{lead.company} {lead.country or ""}'.strip() if lead else ''
    return 'https://www.linkedin.com/search/results/people/?keywords=' + quote(q)


def create_linkedin_task_for_lead(lead, note='', priority='medium'):
    conn = IntegrationConnection.objects.filter(
        provider=IntegrationConnection.Providers.LINKEDIN, enabled=True,
    ).first()
    template = note or ((conn.config or {}).get('connectionTemplate') if conn else '') or (
        f'Hi, came across {lead.company} ({lead.website or "your site"}) and wanted to connect here.'
    )
    msg = template.replace('{{company}}', lead.company).replace('{{website}}', lead.website or '')[:300]
    url = build_linkedin_url(lead)
    return OutreachTask.objects.create(
        lead=lead,
        title=f'LinkedIn outreach · {lead.company}',
        channel=OutreachTask.Channels.LINKEDIN,
        priority=priority,
        message=msg,
        url=url,
        due_at=timezone.now(),
    )


def _infer_jurisdiction(country, phone):
    c = (country or '').strip().lower()
    p = (phone or '').strip()
    if c in ('india', 'in') or p.startswith('+91'):
        return 'IN_DPDP'
    if c in ('united kingdom', 'uk', 'gb', 'great britain') or p.startswith('+44'):
        return 'UK_PECR'
    if c in ('united states', 'usa', 'us') or p.startswith('+1'):
        return 'US_CA'
    if c in ('germany', 'france', 'spain', 'italy', 'netherlands', 'ireland', 'eu'):
        return 'EU_GDPR'
    return 'GLOBAL'


def ingest_linkedin_lead_sync(conn, body):
    """Ingest a LinkedIn Lead Sync API / Lead Gen Form webhook payload (<3s response).
    Stores compliance fields (source, legal_basis, jurisdiction, retention_expires_at)
    and syncs to Twenty CRM if enabled."""
    from datetime import timedelta

    nested = body.get('leadGenFormResponse') if isinstance(body.get('leadGenFormResponse'), dict) else body
    if isinstance(nested.get('formResponse'), dict):
        nested = nested['formResponse']

    # Support both LinkedIn's answers[] format and normalized n8n/Activepieces flat JSON
    answers = {}
    for item in (nested.get('answers') or []):
        if isinstance(item, dict):
            key = str(item.get('questionId') or item.get('name') or '').strip().lower()
            val = ''
            ans_details = item.get('answerDetails') or {}
            if isinstance(ans_details, dict) and isinstance(ans_details.get('textQuestionAnswer'), dict):
                val = str(ans_details['textQuestionAnswer'].get('answer') or '')
            else:
                val = str(item.get('answer') or item.get('value') or '')
            if key:
                answers[key] = val.strip()

    email = (nested.get('email') or answers.get('email') or answers.get('work_email') or '').strip().lower()
    phone = (nested.get('phone') or nested.get('phoneNumber') or answers.get('phone') or '').strip()
    first = (nested.get('firstName') or answers.get('first_name') or '').strip()
    last = (nested.get('lastName') or answers.get('last_name') or '').strip()
    company = (
        nested.get('company')
        or nested.get('companyName')
        or answers.get('company')
        or answers.get('company_name')
        or f'{first} {last}'.strip()
        or (email.split('@')[0] if email else 'LinkedIn Lead')
    ).strip()
    country = (nested.get('country') or answers.get('country') or '').strip()
    linkedin_url = (nested.get('linkedinUrl') or nested.get('profileUrl') or '').strip()
    campaign = (nested.get('campaignName') or nested.get('formName') or 'Lead Gen Form').strip()
    jurisdiction = (nested.get('jurisdiction') or _infer_jurisdiction(country, phone)).strip()

    lead = None
    if email:
        lead = Lead.objects.filter(contact_email__iexact=email).first()
    if lead is None and company:
        lead = Lead.objects.filter(company__iexact=company).first()

    retention_dt = timezone.now() + timedelta(days=540)  # 18-month cold prospect retention
    if lead is None:
        lead = Lead.objects.create(
            company=company[:200],
            contact_email=email[:200],
            contact_phone=phone[:40],
            country=country[:100],
            linkedin_url=linkedin_url[:400],
            source=f'LinkedIn Lead Sync ({campaign})'[:300],
            legal_basis='lead_gen_form',
            jurisdiction=jurisdiction[:32],
            retention_expires_at=retention_dt,
            score=80,
            profiled=True,
        )
    else:
        lead.legal_basis = lead.legal_basis or 'lead_gen_form'
        lead.jurisdiction = lead.jurisdiction or jurisdiction[:32]
        if not lead.retention_expires_at:
            lead.retention_expires_at = retention_dt
        lead.save(update_fields=['legal_basis', 'jurisdiction', 'retention_expires_at', 'updated_at'])

    IntegrationConnection.objects.filter(pk=conn.pk).update(
        last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())

    try:
        from .automation import emit_event
        emit_event('lead.created', lead=lead, extra={'company': lead.company, 'source': 'LinkedIn Lead Sync'})
    except Exception:
        pass

    try:
        push_lead_to_crm(lead)
    except Exception:
        pass

    return {'leadId': lead.pk, 'company': lead.company, 'legalBasis': lead.legal_basis, 'jurisdiction': lead.jurisdiction}


# ------------------------------------------------------------------
# Calendar Booking Intake (Calendly / Cal.com / Google Calendar)
# ------------------------------------------------------------------

def ingest_calendar_booking(conn, body):
    """Process an incoming booking payload inside conn.workspace context."""
    # Normalize Calendly (payload.email / payload.name), Cal.com (attendees[0]), or flat JSON
    nested = body.get('payload') if isinstance(body.get('payload'), dict) else body
    attendees = nested.get('attendees') if isinstance(nested.get('attendees'), list) else []
    first_att = attendees[0] if attendees and isinstance(attendees[0], dict) else {}

    email = (nested.get('email') or first_att.get('email') or '').strip().lower()
    name = (nested.get('name') or first_att.get('name') or '').strip()
    company = (nested.get('company') or name or email.split('@')[0] or 'Booked prospect').strip()
    event_title = (nested.get('event_title') or nested.get('title') or 'Discovery Call').strip()
    start_time = (nested.get('start_time') or nested.get('startTime') or '').strip()

    lead = None
    if email:
        lead = Lead.objects.filter(contact_email__iexact=email).first()
    if lead is None and company:
        lead = Lead.objects.filter(company__iexact=company).first()
    if lead is None:
        lead = Lead.objects.create(
            company=company[:200],
            contact_email=email[:200],
            source=f'Calendar ({conn.get_provider_display()})',
            score=85,
            profiled=True,
        )

    deal = Potential.objects.filter(lead=lead).first()
    if deal:
        if deal.stage not in (Potential.Stages.WON, Potential.Stages.NEGOTIATION):
            deal.stage = Potential.Stages.QUALIFIED
            deal.save(update_fields=['stage', 'updated_at'])
    else:
        deal = Potential.objects.create(
            lead=lead,
            company=lead.company,
            opportunity=f'{event_title} booked',
            stage=Potential.Stages.QUALIFIED,
            owner_agent=conn.get_provider_display(),
        )

    from . import sequences
    sequences.stop_for_lead(lead.pk, 'Meeting booked')

    IntegrationConnection.objects.filter(pk=conn.pk).update(
        last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())

    detail = f'{lead.company} booked "{event_title}"' + (f' ({start_time})' if start_time else '')
    WorkspaceNotification.objects.create(
        kind=WorkspaceNotification.Kinds.MEETING,
        title=f'Meeting booked: {lead.company}',
        body=detail[:480],
        link_page='leads',
        link_sub='board',
        lead=lead,
    )

    from .automation import emit_event
    emit_event('meeting.booked', lead=lead, extra={
        'company': lead.company, 'email': email, 'eventTitle': event_title, 'dealStage': deal.stage,
    })
    return {'leadId': lead.pk, 'company': lead.company, 'dealId': deal.pk, 'stage': deal.stage}


# ------------------------------------------------------------------
# CSV & Google Sheets Lead Import
# ------------------------------------------------------------------

def import_leads_from_csv_text(csv_text, source_label='CSV Import'):
    reader = csv.DictReader(io.StringIO(csv_text or ''))
    existing_companies = {c.lower() for c in Lead.objects.values_list('company', flat=True)}
    existing_emails = {
        e.lower() for e in Lead.objects.exclude(contact_email='').values_list('contact_email', flat=True)
    }
    created = 0
    skipped = 0
    for row in reader:
        norm = {(k or '').strip().lower(): (v or '').strip() for k, v in row.items()}
        company = norm.get('company') or norm.get('company_name') or norm.get('name') or norm.get('organization') or ''
        email = norm.get('email') or norm.get('contact_email') or ''
        if not company:
            skipped += 1
            continue
        if company.lower() in existing_companies or (email and email.lower() in existing_emails):
            skipped += 1
            continue
        website = norm.get('website') or norm.get('domain') or norm.get('url') or ''
        phone = norm.get('phone') or norm.get('contact_phone') or ''
        industry = norm.get('industry') or ''
        country = norm.get('country') or ''
        state = norm.get('state') or norm.get('city') or ''
        linkedin_url = norm.get('linkedin') or norm.get('linkedin_url') or ''
        description = norm.get('description') or norm.get('summary') or ''
        lead = Lead.objects.create(
            company=company[:200],
            website=website[:300],
            has_website=bool(website),
            contact_email=email[:200],
            contact_phone=phone[:40],
            industry=industry[:200],
            country=country[:100],
            state=state[:100],
            linkedin_url=linkedin_url[:400],
            description=description,
            source=source_label[:300],
            profiled=bool(description or email),
        )
        existing_companies.add(company.lower())
        if email:
            existing_emails.add(email.lower())
        created += 1
        try:
            from .automation import emit_event
            emit_event('lead.created', lead=lead, extra={'company': lead.company, 'source': source_label})
        except Exception:
            pass
    return {'created': created, 'skipped': skipped}


def sync_google_sheet(conn):
    url = _assert_safe_public_url(conn.target_url)
    # Convert standard Google Sheets /edit link into /export?format=csv automatically
    if 'docs.google.com/spreadsheets/d/' in url and '/export' not in url and 'output=csv' not in url:
        base_part = url.split('/edit')[0].rstrip('/')
        url = f'{base_part}/export?format=csv'
    try:
        resp = requests.get(url, timeout=HTTP_TIMEOUT)
        resp.raise_for_status()
        res = import_leads_from_csv_text(resp.text, source_label=conn.name or 'Google Sheets')
        IntegrationConnection.objects.filter(pk=conn.pk).update(
            last_synced_at=timezone.now(), last_error='', updated_at=timezone.now())
        return res
    except Exception as exc:
        err = str(exc)[:480]
        IntegrationConnection.objects.filter(pk=conn.pk).update(
            last_error=err, updated_at=timezone.now())
        raise IntegrationError(err) from exc
