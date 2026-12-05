"""CRM Sales & Process Automation tests:
  * Tasks CRUD (manual creation, filters, notes patch, done/skip/reopen, delete)
  * Sequences manual enrollment + OpenWA multi-tenant session naming & inbound webhook
  * Business integrations (Calendar booking webhook, CSV import, LinkedIn task, SSRF guard)
  * Triggers (Event -> Condition -> Action rules, playbook templates, execution logs)
  * Unified Conversations timeline + inline composer
  * Notifications Center + tenant isolation
"""

import json
from unittest import mock

from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core import automation, integrations, whatsapp
from core.models import (AppSettings, AutomationLog, AutomationRule, EmailDraft,
                         IntegrationConnection, Lead, OutreachTask, Potential,
                         Reply, Sequence, User, WhatsAppMessage, Workspace,
                         WorkspaceNotification)
from core.tenancy import current_workspace, workspace_context

from .base import TenantTestCase


class CrmAutomationTests(TenantTestCase):
    def setUp(self):
        self.ws = current_workspace()
        self.user = User.objects.create_user(
            username='crm_owner', email='owner@crmtest.example',
            password='pw', role='owner', workspace=self.ws,
        )
        self.token, _ = Token.objects.get_or_create(user=self.user)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        AppSettings.load()

        self.lead = Lead.objects.create(
            company='Kaveri Cold Chain',
            website='https://kavericoldchain.in',
            industry='Cold Storage',
            country='India',
            state='Maharashtra',
            contact_email='ops@kavericoldchain.in',
            contact_phone='+919876543210',
            score=86,
            profiled=True,
        )

    def test_tasks_crud_and_completion_trigger(self):
        # Create a LinkedIn task manually
        r = self.client.post('/api/tasks/', {
            'leadId': self.lead.pk,
            'title': 'Connect with founder',
            'channel': 'linkedin',
            'priority': 'high',
            'message': 'Hi Kaveri team, loved your Pune cold chain setup.',
        }, format='json')
        self.assertEqual(r.status_code, 201)
        task_id = r.data['id']
        self.assertEqual(r.data['priority'], 'high')
        self.assertIn('linkedin.com', r.data['url'])

        # Patch notes
        r = self.client.patch(f'/api/tasks/{task_id}/', {'notes': 'Sent connection request'}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['notes'], 'Sent connection request')

        # Mark done -> fires task.completed trigger if configured
        AutomationRule.objects.create(
            name='Notify on task done',
            event='task.completed',
            conditions={},
            actions=[{'type': 'notify', 'title': 'Task finished for {{company}}'}],
            enabled=True,
        )
        r = self.client.post(f'/api/tasks/{task_id}/done/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['status'], 'done')
        self.assertTrue(WorkspaceNotification.objects.filter(kind='trigger').exists())

        # Reopen & delete
        r = self.client.post(f'/api/tasks/{task_id}/reopen/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['status'], 'open')
        r = self.client.delete(f'/api/tasks/{task_id}/')
        self.assertEqual(r.status_code, 204)

    def test_manual_sequence_enrollment(self):
        r = self.client.post('/api/enrollments/', {'leadId': self.lead.pk}, format='json')
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data['company'], 'Kaveri Cold Chain')
        self.assertEqual(r.data['status'], 'active')

        # Duplicate enrollment rejected
        r2 = self.client.post('/api/enrollments/', {'leadId': self.lead.pk}, format='json')
        self.assertEqual(r2.status_code, 409)

    def test_openwa_session_isolation_and_inbound_webhook(self):
        self.assertEqual(whatsapp.workspace_session_name(), f'wp-ws-{self.ws.pk}')

        # Seed an active outbound sequence so inbound WhatsApp stops it
        from core import sequences
        seq = sequences.ensure_default_sequence()
        self.client.post('/api/enrollments/', {'leadId': self.lead.pk, 'sequenceId': seq.pk}, format='json')

        # Fire inbound OpenWA webhook
        anon = APIClient()
        with mock.patch.dict('os.environ', {'OPENWA_API_KEY': 'test-secret'}):
            r = anon.post(
                '/api/webhooks/openwa/',
                {
                    'session': f'wp-ws-{self.ws.pk}',
                    'data': {
                        'from': '919876543210@c.us',
                        'body': 'Yes, please share pricing!',
                        'notifyName': 'Rajesh',
                        'fromMe': False,
                    },
                },
                format='json',
                HTTP_X_API_KEY='test-secret',
            )
        self.assertEqual(r.status_code, 200)
        msg = WhatsAppMessage.objects.get(pk=r.data['messageId'])
        self.assertEqual(msg.direction, 'inbound')
        self.assertEqual(msg.status, 'received')
        self.assertEqual(msg.lead_id, self.lead.pk)
        # Inbound WhatsApp created notification and stopped sequence
        self.assertTrue(WorkspaceNotification.objects.filter(kind='whatsapp').exists())
        self.assertEqual(self.lead.enrollments.first().status, 'stopped')

    def test_calendar_webhook_and_csv_import(self):
        r = self.client.post('/api/integrations/', {
            'provider': 'calendly',
            'name': 'Demo Calendly',
            'targetUrl': 'https://calendly.com/warmpulse/demo',
        }, format='json')
        self.assertEqual(r.status_code, 201)
        token = r.data['webhookToken']
        self.assertTrue(len(token) >= 12)

        # Simulate Calendly webhook booking for existing lead
        anon = APIClient()
        r2 = anon.post(f'/api/webhooks/calendar/{token}/', {
            'payload': {
                'email': 'ops@kavericoldchain.in',
                'name': 'Rajesh',
                'event_title': '15-min Solar Intro',
            },
        }, format='json')
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.data['stage'], 'qualified')
        self.assertTrue(WorkspaceNotification.objects.filter(kind='meeting').exists())

        # CSV import
        csv_body = 'company,website,email,phone,industry,country\nDeccan Fresh,deccanfresh.in,hi@deccanfresh.in,+919800011223,Food,India\n'
        r3 = self.client.post('/api/leads/import_csv/', {'csv': csv_body}, format='json')
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(r3.data['created'], 1)
        self.assertTrue(Lead.objects.filter(company='Deccan Fresh').exists())

    def test_ssrf_guard_blocks_internal_integration_urls(self):
        r = self.client.post('/api/integrations/', {
            'provider': 'webhook',
            'name': 'Localhost probe',
            'targetUrl': 'http://127.0.0.1:8000/api/health/',
        }, format='json')
        self.assertEqual(r.status_code, 201)
        r_test = self.client.post(f'/api/integrations/{r.data["id"]}/test/')
        self.assertEqual(r_test.status_code, 400)

    def test_triggers_playbook_and_execution_log(self):
        r = self.client.post('/api/triggers/', {'templateKey': 'interested-reply-playbook'}, format='json')
        self.assertEqual(r.status_code, 201)
        rule_id = r.data['id']

        with mock.patch('core.integrations.dispatch_outbound_webhooks', return_value=0):
            fired = automation.emit_event('reply.received', lead=self.lead, extra={
                'classification': 'interested',
                'company': self.lead.company,
            })
        self.assertEqual(fired, 1)
        self.assertTrue(OutreachTask.objects.filter(lead=self.lead, channel='call').exists())
        self.assertEqual(Potential.objects.filter(lead=self.lead, stage='qualified').count(), 1)
        self.assertTrue(AutomationLog.objects.filter(rule_id=rule_id, status='ok').exists())

    def test_unified_conversations_and_notifications_isolation(self):
        EmailDraft.objects.create(
            lead=self.lead, company=self.lead.company, to_email=self.lead.contact_email,
            subject='Solar payback', body='Hello Kaveri', status=EmailDraft.Statuses.SENT,
        )
        r = self.client.get('/api/conversations/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.data), 1)
        self.assertEqual(r.data[0]['leadId'], self.lead.pk)

        r_det = self.client.post(f'/api/conversations/{self.lead.pk}/', {
            'channel': 'note',
            'body': 'Spoke to ops manager, send brochure.',
        }, format='json')
        self.assertEqual(r_det.status_code, 201)

        r_get = self.client.get(f'/api/conversations/{self.lead.pk}/')
        self.assertEqual(r_get.status_code, 200)
        self.assertEqual(len(r_get.data['events']), 2)

        # Tenant isolation: another workspace must not see our notifications or rules
        other_ws = Workspace.objects.create(name='Other Co', slug='other-co')
        with workspace_context(other_ws):
            other_user = User.objects.create_user(
                username='other_owner', email='other@other.example',
                password='pw', role='owner', workspace=other_ws,
            )
            other_tok, _ = Token.objects.get_or_create(user=other_user)
        other_client = APIClient()
        other_client.credentials(HTTP_AUTHORIZATION=f'Token {other_tok.key}')
        self.assertEqual(other_client.get('/api/conversations/').data, [])
        self.assertEqual(other_client.get('/api/triggers/').data, [])
        self.assertEqual(other_client.get('/api/notifications/').data['items'], [])
