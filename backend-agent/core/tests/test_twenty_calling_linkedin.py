"""Tests for Twenty CRM sync, Merged Asterisk 22 + FreePBX 17 calling &
compliance guardrails, and LinkedIn Lead Sync API webhook."""

from unittest import mock

from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core.models import (AppSettings, AutomationRule, CallLog,
                         IntegrationConnection, Lead, OutreachTask, User)
from core.tenancy import current_workspace

from .base import TenantTestCase


class _FakeResp:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload or {}
        self.content = b'{}' if payload is not None else b''

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f'HTTP {self.status_code}')


class TwentyCallingLinkedInTests(TenantTestCase):
    def setUp(self):
        self.ws = current_workspace()
        self.user = User.objects.create_user(
            username='call_owner', email='owner@twentycall.example',
            password='pw', role='owner', workspace=self.ws,
        )
        self.token, _ = Token.objects.get_or_create(user=self.user)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        AppSettings.load()

        self.lead = Lead.objects.create(
            company='Deccan Logistics',
            website='https://deccanlogistics.in',
            country='India',
            contact_email='founder@deccanlogistics.in',
            contact_phone='+919820011223',
            score=88,
            profiled=True,
        )

    @mock.patch('core.integrations.socket.getaddrinfo', return_value=[(2, 1, 6, '', ('104.18.1.1', 443))])
    @mock.patch('core.integrations.requests.post')
    @mock.patch('core.integrations.requests.get')
    def test_twenty_crm_test_and_deduplicated_push(self, mock_get, mock_post, _mock_dns):
        mock_get.return_value = _FakeResp(200, {'data': {'companies': []}})
        mock_post.side_effect = [
            _FakeResp(201, {'data': {'createCompany': {'id': 'comp-123'}}}),
            _FakeResp(201, {'data': {'createPerson': {'id': 'pers-456'}}}),
        ]

        r = self.client.post('/api/integrations/', {
            'provider': 'twenty_crm',
            'name': 'Twenty Cloud',
            'targetUrl': 'https://api.twenty.com',
            'apiKey': 'twenty_secret_token_123',
        }, format='json')
        self.assertEqual(r.status_code, 201)
        conn_id = r.data['id']

        t = self.client.post(f'/api/integrations/{conn_id}/test/')
        self.assertEqual(t.status_code, 200)
        self.assertTrue(t.data['ok'])

        self.lead.refresh_from_db()
        self.assertEqual(self.lead.twenty_company_id, 'comp-123')
        self.assertEqual(self.lead.twenty_person_id, 'pers-456')

    @mock.patch('core.calling.requests.post')
    def test_asterisk_freepbx_originate_and_dispose(self, mock_ari_post):
        mock_ari_post.return_value = _FakeResp(200, {'id': 'ast-chan-99'})

        self.client.post('/api/integrations/', {
            'provider': 'asterisk_freepbx',
            'name': 'Office FreePBX 17',
            'targetUrl': 'https://pbx.example.com:8089',
            'config': {'ariUser': 'warmpulse', 'ariPassword': 'secret', 'sipContext': 'from-internal'},
        }, format='json')

        AutomationRule.objects.create(
            name='Call completed rule',
            event=AutomationRule.Events.CALL_COMPLETED,
            conditions={},
            actions=[{'type': 'notify', 'title': 'Call done: {{company}}'}],
            enabled=True,
        )

        r = self.client.post('/api/calls/originate/', {
            'leadId': self.lead.pk,
            'toNumber': '+919820011223',
            'provider': 'asterisk_freepbx',
            'extension': '101',
            'recordingNoticePlayed': True,
        }, format='json')
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data['status'], 'ringing')
        self.assertEqual(r.data['externalCallId'], 'ast-chan-99')
        call_id = r.data['id']

        d = self.client.post(f'/api/calls/{call_id}/dispose/', {
            'disposition': 'Connected · Interested',
            'durationSec': 145,
            'notes': 'Wants a demo on Friday',
            'transcript': 'Agent: Hello... Prospect: Yes, send invite.',
            'recordingConsent': True,
        }, format='json')
        self.assertEqual(d.status_code, 200)
        self.assertEqual(d.data['status'], 'completed')
        self.assertTrue(OutreachTask.objects.filter(lead=self.lead, channel=OutreachTask.Channels.CALL).exists())

    def test_uk_pecr_blocks_automated_ai_calls_and_requires_notice(self):
        r_uk = self.client.post('/api/calls/originate/', {
            'toNumber': '+447911123456',
            'provider': 'asterisk_freepbx',
            'aiVoiceEngine': 'pipecat',
            'recordingNoticePlayed': True,
        }, format='json')
        self.assertEqual(r_uk.status_code, 400)
        self.assertEqual(r_uk.data.get('code'), 'compliance_blocked')
        self.assertTrue(CallLog.objects.filter(status=CallLog.Statuses.BLOCKED).exists())

        r_notice = self.client.post('/api/calls/originate/', {
            'toNumber': '+919820011223',
            'provider': 'asterisk_freepbx',
            'recordingNoticePlayed': False,
        }, format='json')
        self.assertEqual(r_notice.status_code, 400)

    def test_linkedin_lead_sync_webhook_sets_compliance_fields(self):
        r = self.client.post('/api/integrations/', {
            'provider': 'linkedin',
            'name': 'LinkedIn Ads Lead Sync',
        }, format='json')
        self.assertEqual(r.status_code, 201)
        tok = r.data['webhookToken']
        self.assertTrue(len(tok) >= 12)

        anon = APIClient()
        w = anon.post(f'/api/webhooks/linkedin/{tok}/', {
            'company': 'Mumbai Solar Co',
            'email': 'leads@mumbaisolar.in',
            'phone': '+919811122334',
            'campaignName': 'Q4 India Outbound',
        }, format='json')
        self.assertEqual(w.status_code, 200)
        self.assertEqual(w.data['legalBasis'], 'lead_gen_form')
        self.assertEqual(w.data['jurisdiction'], 'IN_DPDP')
        lead = Lead.objects.get(pk=w.data['leadId'])
        self.assertIsNotNone(lead.retention_expires_at)

    @mock.patch('core.calling.requests.post')
    @mock.patch('core.calling.requests.get')
    def test_exotel_telnyx_plivo_native_originate_and_verify(self, mock_get, mock_post):
        mock_get.return_value = _FakeResp(200, {'ok': True})
        mock_post.side_effect = [
            _FakeResp(200, {'Call': {'Sid': 'exo-sid-1'}}),
            _FakeResp(200, {'data': {'call_control_id': 'telnyx-ctrl-2'}}),
            _FakeResp(201, {'request_uuid': 'plivo-uuid-3'}),
        ]

        # 1) Exotel (India PSTN)
        r_exo = self.client.post('/api/integrations/', {
            'provider': 'exotel',
            'name': 'Exotel India',
            'apiKey': 'exo_token_123',
            'config': {
                'accountSid': 'warmpulse1',
                'apiKey': 'exo_key_123',
                'subdomain': 'api.in.exotel.com',
                'callerId': '+918044556677',
                'agentPhone': '+919820000001',
            },
        }, format='json')
        self.assertEqual(r_exo.status_code, 201)
        t_exo = self.client.post(f'/api/integrations/{r_exo.data["id"]}/test/')
        self.assertEqual(t_exo.status_code, 200)
        self.assertTrue(t_exo.data['ok'])

        c_exo = self.client.post('/api/calls/originate/', {
            'leadId': self.lead.pk,
            'toNumber': '+919820011223',
            'provider': 'exotel',
            'recordingNoticePlayed': True,
        }, format='json')
        self.assertEqual(c_exo.status_code, 201)
        self.assertEqual(c_exo.data['status'], 'ringing')
        self.assertEqual(c_exo.data['externalCallId'], 'exo-sid-1')

        # 2) Telnyx SIP
        r_tel = self.client.post('/api/integrations/', {
            'provider': 'telnyx',
            'name': 'Telnyx Global',
            'apiKey': 'KEY01_test',
            'config': {'connectionId': 'conn-999', 'callerId': '+14155550100'},
        }, format='json')
        self.assertEqual(r_tel.status_code, 201)
        self.assertEqual(self.client.post(f'/api/integrations/{r_tel.data["id"]}/test/').status_code, 200)
        c_tel = self.client.post('/api/calls/originate/', {
            'toNumber': '+14155550199',
            'provider': 'telnyx',
            'recordingNoticePlayed': True,
        }, format='json')
        self.assertEqual(c_tel.status_code, 201)
        self.assertEqual(c_tel.data['externalCallId'], 'telnyx-ctrl-2')

        # 3) Plivo SIP
        r_pli = self.client.post('/api/integrations/', {
            'provider': 'plivo',
            'name': 'Plivo Voice',
            'apiKey': 'plivo_token_abc',
            'config': {'authId': 'MA123456', 'callerId': '+14155550200'},
        }, format='json')
        self.assertEqual(r_pli.status_code, 201)
        self.assertEqual(self.client.post(f'/api/integrations/{r_pli.data["id"]}/test/').status_code, 200)
        c_pli = self.client.post('/api/calls/originate/', {
            'toNumber': '+14155550299',
            'provider': 'plivo',
            'recordingNoticePlayed': True,
        }, format='json')
        self.assertEqual(c_pli.status_code, 201)
        self.assertEqual(c_pli.data['externalCallId'], 'plivo-uuid-3')

    def test_inbound_call_deepgram_webhook_completes_call(self):
        r = self.client.post('/api/integrations/', {
            'provider': 'asterisk_freepbx',
            'name': 'FreePBX Webhook',
            'config': {'ariUrl': 'https://pbx.example.com:8089'},
        }, format='json')
        tok = r.data['webhookToken']
        self.assertTrue(len(tok) >= 12)

        call = CallLog.objects.create(
            lead=self.lead,
            provider=CallLog.Providers.ASTERISK_FREEPBX,
            to_number='+919820011223',
            status=CallLog.Statuses.RINGING,
            recording_notice_played=True,
        )
        anon = APIClient()
        w = anon.post(f'/api/webhooks/calls/{tok}/', {
            'callId': call.pk,
            'disposition': 'Connected · Interested',
            'durationSec': 92,
            'transcript': 'Deepgram: Prospect asked for pricing deck.',
            'recordingConsent': True,
        }, format='json')
        self.assertEqual(w.status_code, 200)
        call.refresh_from_db()
        self.assertEqual(call.status, CallLog.Statuses.COMPLETED)
        self.assertIn('pricing deck', call.transcript)
