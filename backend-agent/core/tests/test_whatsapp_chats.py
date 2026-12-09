"""WhatsApp chats API — the linked phone's own inbox (admins only):
list chats, read one chat's messages (count clamped), reply into a chat by
its full JID (groups @g.us included).  The gateway is mocked — no network."""

from unittest import mock

import requests
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core import whatsapp
from core.models import AppSettings, User

from .base import TenantTestCase
from .test_whatsapp import ok_response

CHATS = [
    {'chatId': '919876543210@c.us', 'name': 'Acme Corp',
     'lastMessage': {'text': 'See you Tuesday', 'ts': 1765300000, 'fromMe': False},
     'ts': 1765300000},
    {'chatId': '919812345678-1412345678@g.us', 'name': 'Deal Room',
     'lastMessage': {'text': 'Welcome everyone', 'ts': 1765200000, 'fromMe': True},
     'ts': 1765200000},
]
MESSAGES = [
    {'id': 'false_919876543210@c.us_123', 'fromMe': False, 'sender': '919876543210',
     'pushname': 'Acme Corp', 'text': 'See you Tuesday', 'ts': 1765300000},
    {'id': 'true_919876543210@c.us_124', 'fromMe': True, 'sender': '919876543210',
     'pushname': 'Me', 'text': 'Great!', 'ts': 1765300100},
]


class WhatsAppChatsBase(TenantTestCase):
    def setUp(self):
        AppSettings.load()
        AppSettings.objects.update(whatsapp_enabled=True, whatsapp_secret='s3cret',
                                   whatsapp_sidecar_url='http://sidecar:8002')

        def route(method, url, **kw):
            if url.endswith('/api/sessions'):
                return ok_response([{'id': 'sid-1', 'name': f'wp-ws-{self.workspace.pk}',
                                     'status': 'ready'}])
            if url.endswith('/chats/messages'):
                return ok_response({'chatId': (kw.get('params') or {}).get('chatId', ''),
                                    'name': 'Acme Corp', 'messages': MESSAGES})
            if url.endswith('/chats'):
                return ok_response({'chats': CHATS})
            return ok_response()

        p = mock.patch('core.whatsapp.requests.request', side_effect=route)
        self.req = p.start()
        self.addCleanup(p.stop)

    def api(self, role='owner', username='wa-owner'):
        user = User.objects.create_user(username, password='pw-12345678', role=role,
                                        workspace=self.workspace)
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION='Token ' + Token.objects.create(user=user).key)
        return c


class ChatsApiTests(WhatsAppChatsBase):
    def test_owner_lists_chats(self):
        c = self.api()
        r = c.get('/api/whatsapp/chats/')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['chats'], CHATS)
        method, url = self.req.call_args.args
        self.assertTrue(url.endswith('/api/sessions/sid-1/chats'))  # routed via the session UUID
        self.assertEqual(method, 'GET')
        self.assertEqual(self.req.call_args.kwargs['headers'][whatsapp.API_KEY_HEADER], 's3cret')

    def test_messages_count_clamped(self):
        c = self.api()
        r = c.get('/api/whatsapp/chats/messages/', {'chatId': '919876543210@c.us', 'count': 999})
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['messages'], MESSAGES)
        self.assertEqual(self.req.call_args.kwargs['params'],
                         {'chatId': '919876543210@c.us', 'count': 500})
        c.get('/api/whatsapp/chats/messages/', {'chatId': '919876543210@c.us', 'count': 0})
        self.assertEqual(self.req.call_args.kwargs['params']['count'], 1)
        # a non-numeric count falls back to the default 100
        c.get('/api/whatsapp/chats/messages/', {'chatId': '919876543210@c.us', 'count': 'soon'})
        self.assertEqual(self.req.call_args.kwargs['params']['count'], 100)

    def test_reply_sends_full_jid(self):
        c = self.api()
        jid = '919812345678-1412345678@g.us'
        r = c.post('/api/whatsapp/chats/reply/', {'chatId': jid, 'text': 'Hi team'}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json(), {'ok': True})
        method, url = self.req.call_args.args
        self.assertEqual(method, 'POST')
        self.assertTrue(url.endswith('/api/sessions/sid-1/messages/send-text'))
        self.assertEqual(self.req.call_args.kwargs['json'], {'jid': jid, 'text': 'Hi team'})

    def test_missing_chatid_is_400(self):
        c = self.api()
        r = c.get('/api/whatsapp/chats/messages/')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()['detail'], 'Missing chatId.')
        r = c.post('/api/whatsapp/chats/reply/', {'text': 'Hi'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()['detail'], 'Missing chatId.')
        self.req.assert_not_called()

    def test_empty_text_is_400(self):
        c = self.api()
        r = c.post('/api/whatsapp/chats/reply/',
                   {'chatId': '919876543210@c.us', 'text': '   '}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()['detail'], 'Type a message first.')
        self.req.assert_not_called()

    def test_gateway_unreachable_is_502(self):
        self.req.side_effect = requests.ConnectionError('refused')
        c = self.api()
        r = c.get('/api/whatsapp/chats/')
        self.assertEqual(r.status_code, 502)
        self.assertEqual(r.json()['detail'], whatsapp.UNREACHABLE_ERROR)
        r = c.get('/api/whatsapp/chats/messages/', {'chatId': '919876543210@c.us'})
        self.assertEqual(r.status_code, 502)
        self.assertEqual(r.json()['detail'], whatsapp.UNREACHABLE_ERROR)
        r = c.post('/api/whatsapp/chats/reply/',
                   {'chatId': '919876543210@c.us', 'text': 'Hi'}, format='json')
        self.assertEqual(r.status_code, 502)
        self.assertEqual(r.json()['detail'], whatsapp.UNREACHABLE_ERROR)

    def test_member_cannot_read_the_inbox(self):
        self.api()  # owner first — the first account of a company always owns it
        c = self.api(role='member', username='wa-member')
        self.assertEqual(c.get('/api/whatsapp/chats/').status_code, 403)
        self.assertEqual(
            c.get('/api/whatsapp/chats/messages/', {'chatId': '919876543210@c.us'}).status_code,
            403)
        self.assertEqual(
            c.post('/api/whatsapp/chats/reply/',
                   {'chatId': '919876543210@c.us', 'text': 'Hi'}, format='json').status_code,
            403)
