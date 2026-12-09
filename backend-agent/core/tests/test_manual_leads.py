"""Manual lead create on POST /api/leads/ — a duplicate company name is
refused (same words, any case or spacing), the manual identity (source
'Manual', unprofiled, score 0) is forced whatever the client sends, another
workspace may carry the same name, and members stay read-only."""

from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from billing.services import ensure_manual_subscription
from core.models import Lead, User, Workspace
from core.tenancy import workspace_context

from .base import TenantTestCase


class ManualLeadCreateTests(TenantTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='lead-owner', password='testpass1234',
            role=User.Roles.OWNER, workspace=self.workspace)
        self.token = Token.objects.create(user=self.user)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')

    def post_lead(self, payload, client=None):
        return (client or self.client).post('/api/leads/', payload, format='json')

    def test_create_forces_manual_identity(self):
        resp = self.post_lead({'company': 'NewCo', 'industry': 'Tech', 'hasWebsite': True,
                               'source': 'Search · X', 'score': 99, 'profiled': True})
        self.assertEqual(resp.status_code, 201, resp.content)
        data = resp.json()
        self.assertEqual(data['company'], 'NewCo')
        self.assertEqual(data['source'], 'Manual')
        self.assertFalse(data['profiled'])
        self.assertEqual(data['score'], 0)
        lead = Lead.objects.get(pk=data['id'])
        self.assertEqual(lead.source, 'Manual')
        self.assertFalse(lead.profiled)
        self.assertEqual(lead.score, 0)

    def test_duplicate_company_refused(self):
        self.assertEqual(
            self.post_lead({'company': 'Acme Rockets', 'hasWebsite': True}).status_code, 201)
        resp = self.post_lead({'company': 'acme   ROCKETS'})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.json()['detail'],
                         'A lead named "acme   ROCKETS" already exists.')
        self.assertEqual(Lead.objects.count(), 1)

    def test_other_workspace_same_name_ok(self):
        Lead.objects.create(company='Acme Rockets')
        other = Workspace.all_tenants.create(name='Other Co', slug='other-leads')
        with workspace_context(other):
            ensure_manual_subscription(other)
            other_user = User.objects.create_user(
                username='other-owner', email='other-owner@other.example',
                password='testpass1234', role=User.Roles.OWNER, workspace=other)
            other_token = Token.objects.create(user=other_user)
        other_client = APIClient()
        other_client.credentials(HTTP_AUTHORIZATION=f'Token {other_token.key}')
        resp = self.post_lead({'company': 'Acme Rockets', 'hasWebsite': True},
                              client=other_client)
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(
            Lead.all_tenants.filter(company='Acme Rockets').count(), 2)

    def test_member_cannot_create(self):
        mate = User.objects.create_user(
            username='lead-mate', email='lead-mate@example.test',
            password='testpass1234', role=User.Roles.MEMBER, workspace=self.workspace)
        mate_client = APIClient()
        mate_client.credentials(
            HTTP_AUTHORIZATION=f'Token {Token.objects.create(user=mate).key}')
        resp = self.post_lead({'company': 'MateCo'}, client=mate_client)
        self.assertEqual(resp.status_code, 403)
        self.assertFalse(Lead.objects.filter(company='MateCo').exists())
