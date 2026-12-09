/**
 * Lightweight pure-JS OpenWA-compatible WhatsApp gateway (Baileys Multi-Device).
 * Speaks the exact /api/sessions/* contract expected by backend-agent/core/whatsapp.py
 * on 127.0.0.1:2785 — zero native C++ addons, zero Chromium required.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, {
  DisconnectReason,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '2785', 10);
const HOST = (process.env.HOST || '127.0.0.1').trim();
const API_KEY = (process.env.API_KEY || 'warmpulse-openwa-internal').trim();
const WEBHOOK_URL = (process.env.WARMPULSE_WEBHOOK_URL || 'http://127.0.0.1:8000/api/webhooks/openwa/').trim();
const DATA_DIR = (process.env.DATA_DIR || path.join(__dirname, 'sessions')).trim();

fs.mkdirSync(DATA_DIR, { recursive: true });

process.on('unhandledRejection', (err) => {
  console.error('[openwa-local] unhandledRejection:', err?.message || err);
});
process.on('uncaughtException', (err) => {
  console.error('[openwa-local] uncaughtException:', err?.message || err);
});

const logger = pino({ level: 'silent' });
/** @type {Map<string, any>} */
const sessions = new Map();

function sanitize(name) {
  return String(name || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getOrCreateSession(name) {
  const id = sanitize(name);
  if (!sessions.has(id)) {
    sessions.set(id, {
      id,
      name: String(name),
      status: 'created',
      qrCode: '',
      phone: '',
      pushName: '',
      connectedAt: '',
      sock: null,
      starting: false,
    });
  }
  return sessions.get(id);
}

async function startSession(sess) {
  if (sess.starting || (sess.sock && sess.status === 'connected')) return;
  sess.starting = true;
  sess.status = 'initializing';

  const authDir = path.join(DATA_DIR, sess.id);
  fs.mkdirSync(authDir, { recursive: true });

  try {
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestWaWebVersion({});
    console.log(`[openwa-local] ${sess.name} using WA Web version:`, version);
    const sock = makeWASocket({
      version,
      auth: state,
      logger,
      printQRInTerminal: false,
      browser: ['WarmPulse', 'Chrome', '120.0.0'],
      syncFullHistory: false,
    });
    sess.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      console.log(`[openwa-local] ${sess.name} update:`, { connection, hasQr: !!qr, code: lastDisconnect?.error?.output?.statusCode });
      if (qr) {
        try {
          sess.qrCode = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          sess.status = 'qr_ready';
        } catch (err) {
          console.error('[openwa-local] QR render error:', err?.message);
        }
      }
      if (connection === 'open') {
        sess.status = 'connected';
        sess.qrCode = '';
        const rawId = sock.user?.id || '';
        sess.phone = rawId ? '+' + rawId.split(':')[0].split('@')[0] : '';
        sess.pushName = sock.user?.name || '';
        sess.connectedAt = new Date().toISOString();
        console.log(`[openwa-local] Session ${sess.name} connected as ${sess.phone} (${sess.pushName})`);
      } else if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        sess.sock = null;
        sess.starting = false;
        if (code === DisconnectReason.loggedOut) {
          sess.status = 'disconnected';
          sess.qrCode = '';
          sess.phone = '';
          sess.pushName = '';
          fs.rmSync(authDir, { recursive: true, force: true });
        } else {
          sess.status = 'reconnecting';
          setTimeout(() => void startSession(sess), 2500);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const m of messages || []) {
        if (!m?.message || m.key?.fromMe) continue;
        const from = m.key?.remoteJid || '';
        if (!from || from.endsWith('@g.us') || from === 'status@broadcast') continue;
        const body =
          m.message.conversation ||
          m.message.extendedTextMessage?.text ||
          m.message.imageMessage?.caption ||
          '';
        if (!body) continue;
        try {
          await fetch(WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY },
            body: JSON.stringify({
              session: sess.name,
              data: {
                fromMe: false,
                from,
                body,
                pushName: m.pushName || '',
              },
            }),
          });
        } catch (err) {
          console.error('[openwa-local] webhook forward failed:', err?.message);
        }
      }
    });
  } catch (err) {
    sess.status = 'error';
    console.error(`[openwa-local] startSession(${sess.name}) failed:`, err?.message);
  } finally {
    sess.starting = false;
  }
}

function serialize(s) {
  return {
    id: s.id,
    name: s.name,
    status: s.status,
    phone: s.phone,
    pushName: s.pushName,
    connectedAt: s.connectedAt,
  };
}

function reply(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (p === '/health') return reply(res, 200, { ok: true, sessions: sessions.size });

  if (API_KEY && req.headers['x-api-key'] !== API_KEY) {
    return reply(res, 401, { message: 'Unauthorized' });
  }

  if (req.method === 'GET' && p === '/api/sessions') {
    return reply(res, 200, Array.from(sessions.values()).map(serialize));
  }

  if (req.method === 'POST' && p === '/api/sessions') {
    const body = await readJson(req);
    const sess = getOrCreateSession(body.name || 'sales');
    return reply(res, 201, serialize(sess));
  }

  const mStart = p.match(/^\/api\/sessions\/([^/]+)\/start$/);
  if (req.method === 'POST' && mStart) {
    const sess = sessions.get(mStart[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    void startSession(sess);
    return reply(res, 200, serialize(sess));
  }

  const mStop = p.match(/^\/api\/sessions\/([^/]+)\/stop$/);
  if (req.method === 'POST' && mStop) {
    const sess = sessions.get(mStop[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    try { await sess.sock?.logout(); } catch { /* ignore */ }
    try { sess.sock?.end(undefined); } catch { /* ignore */ }
    sess.sock = null;
    sess.status = 'disconnected';
    sess.qrCode = '';
    sess.phone = '';
    sess.pushName = '';
    return reply(res, 200, { ok: true });
  }

  const mQr = p.match(/^\/api\/sessions\/([^/]+)\/qr$/);
  if (req.method === 'GET' && mQr) {
    const sess = sessions.get(mQr[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    if (!sess.sock && !sess.starting && sess.status !== 'connected') {
      void startSession(sess);
    }
    return reply(res, 200, { qrCode: sess.qrCode || '', qr: sess.qrCode || '', status: sess.status });
  }

  const mSend = p.match(/^\/api\/sessions\/([^/]+)\/messages\/send-text$/);
  if (req.method === 'POST' && mSend) {
    const sess = sessions.get(mSend[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    if (!sess.sock || sess.status !== 'connected') {
      return reply(res, 400, { message: 'WhatsApp session is not connected yet — scan QR first.' });
    }
    const body = await readJson(req);
    const digits = String(body.chatId || '').replace(/\D/g, '');
    if (!digits) return reply(res, 400, { message: 'Invalid chatId' });
    const jid = `${digits}@s.whatsapp.net`;
    let lastErr = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await sess.sock.sendMessage(jid, { text: String(body.text || '') });
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        console.error(`[openwa-local] ${sess.name} send to ${jid} failed (attempt ${attempt}/2):`, err?.message || err);
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 1500));
          // Retry only while the session is still connected — a dropped
          // socket would just throw again and hide the real error.
          if (!sess.sock || sess.status !== 'connected') break;
        }
      }
    }
    if (lastErr) {
      return reply(res, 400, { message: `WhatsApp rejected the message (${lastErr && lastErr.message ? lastErr.message : 'unknown error'}).` });
    }
    return reply(res, 200, { ok: true, to: jid });
  }

  const mOne = p.match(/^\/api\/sessions\/([^/]+)$/);
  if (mOne) {
    const sess = sessions.get(mOne[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    if (req.method === 'GET') {
      return reply(res, 200, serialize(sess));
    }
    if (req.method === 'DELETE') {
      try { sess.sock?.end(undefined); } catch { /* ignore */ }
      sessions.delete(sess.id);
      fs.rmSync(path.join(DATA_DIR, sess.id), { recursive: true, force: true });
      return reply(res, 200, { ok: true });
    }
  }

  return reply(res, 404, { message: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[openwa-local] Listening on http://${HOST}:${PORT} (Baileys Multi-Device)`);
});
