"""Tests for Twenty CRM sync, LinkedIn Lead Sync API webhook, and OpenWA
internal API key resolution against stale workspace secrets."""

import os
from unittest import mock

from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core import whatsapp
from core.models import AppSettings, Lead, User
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


class TwentyLinkedInOpenWaTests(TenantTestCase):
    def setUp(self):
        self.ws = current_workspace()
        self.user = User.objects.create_user(
            username='crm_owner', email='owner@twentycrm.example',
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

    def test_internal_openwa_ignores_stale_workspace_secret(self):
        s = AppSettings.load()
        s.whatsapp_sidecar_url = 'http://openwa:2785'
        s.whatsapp_secret = 'stale-71-char-legacy-secret-that-used-to-trigger-401-on-internal-openwa'
        s.save()
        with mock.patch.dict(os.environ, {'OPENWA_URL': 'http://openwa:2785', 'OPENWA_API_KEY': 'warmpulse-openwa-internal'}):
            base, key = whatsapp.effective_openwa_config(s)
        self.assertEqual(base, 'http://openwa:2785')
        self.assertEqual(key, 'warmpulse-openwa-internal')
