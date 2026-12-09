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
      chatLog: null,
      chatLogTimer: null,
    });
  }
  return sessions.get(id);
}

// ---------------------------------------------------------------------------
// Per-session chat log — the linked phone's chats, persisted to
// DATA_DIR/<session-id>/chats.json so the product can list chats and read
// message history even while the session is down or still connecting.
// Populated from Baileys events on sock.ev (messages.upsert,
// messaging-history.set, contacts.update / contacts.upsert). Baileys 6.x
// has no makeInMemoryStore — this file IS the store.
// Shape: { chats: { <chatJid>: { name, messages: [{id, fromMe, sender, pushname, text, ts}] } },
//          contacts: { <jid>: name } }
// ---------------------------------------------------------------------------
const MAX_MESSAGES_PER_CHAT = 300; // newest 300 per chat, stored oldest first
const MAX_CHATS = 300; // at save time, oldest-by-last-activity chats are dropped
const MAX_CONTACTS = 3000;
const CHATLOG_SAVE_DEBOUNCE_MS = 3000;

function chatLogPath(id) {
  return path.join(DATA_DIR, id, 'chats.json');
}

function normalizeStoredMessage(x) {
  return {
    id: String(x?.id || ''),
    fromMe: !!x?.fromMe,
    sender: String(x?.sender || ''),
    pushname: String(x?.pushname || ''),
    text: typeof x?.text === 'string' ? x.text : '',
    ts: Number(x?.ts) || 0,
  };
}

function loadChatLog(id) {
  const empty = { chats: {}, contacts: {} };
  try {
    const raw = fs.readFileSync(chatLogPath(id), 'utf8');
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    const log = { chats: {}, contacts: {} };
    if (parsed && typeof parsed === 'object') {
      if (parsed.chats && typeof parsed.chats === 'object') {
        for (const [cid, entry] of Object.entries(parsed.chats)) {
          // chatIds are keys in a JSON map, never file paths — only accept jids.
          if (!cid.includes('@')) continue;
          const messages = Array.isArray(entry?.messages)
            ? entry.messages.filter((x) => x && typeof x === 'object').map(normalizeStoredMessage)
            : [];
          messages.sort((a, b) => (a.ts || 0) - (b.ts || 0));
          log.chats[cid] = {
            name: typeof entry?.name === 'string' ? entry.name : '',
            messages: messages.slice(-MAX_MESSAGES_PER_CHAT),
          };
        }
      }
      if (parsed.contacts && typeof parsed.contacts === 'object') {
        for (const [cid, name] of Object.entries(parsed.contacts)) {
          if (!cid.includes('@')) continue;
          if (typeof name === 'string' && name) log.contacts[cid] = name;
        }
      }
    }
    return log;
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.error('[openwa-local] chatlog load failed:', err?.message || err);
    }
    return empty;
  }
}

function getChatLog(sess) {
  if (!sess.chatLog) sess.chatLog = loadChatLog(sess.id);
  return sess.chatLog;
}

function resetChatLog(sess) {
  if (sess.chatLogTimer) {
    clearTimeout(sess.chatLogTimer);
    sess.chatLogTimer = null;
  }
  sess.chatLog = null;
}

function jidUser(jid) {
  const s = String(jid || '');
  const at = s.indexOf('@');
  if (at <= 0) return s;
  return s.slice(0, at).split(':')[0];
}

function toTs(t) {
  if (t == null) return 0;
  let n = t;
  if (typeof n === 'object' && typeof n.toNumber === 'function') n = n.toNumber(); // Baileys Long
  n = Number(n);
  if (!Number.isFinite(n)) return 0;
  n = Math.floor(n);
  return n > 1e12 ? Math.floor(n / 1000) : n; // normalize stray millisecond values to seconds
}

function unwrapMessage(message) {
  if (!message) return null;
  return (
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message ||
    message
  );
}

function extractText(message) {
  if (!message) return '';
  const text =
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    '';
  return typeof text === 'string' ? text : '';
}

function appendMessage(log, chatId, msg) {
  const entry = log.chats[chatId] || (log.chats[chatId] = { name: '', messages: [] });
  const msgs = entry.messages;
  if (msg.id && msgs.some((x) => x.id === msg.id)) return false;
  // Stored oldest first, newest last; insert by ts so history merges stay ordered.
  let i = msgs.length;
  while (i > 0 && (msgs[i - 1].ts || 0) > (msg.ts || 0)) i--;
  msgs.splice(i, 0, msg);
  if (msgs.length > MAX_MESSAGES_PER_CHAT) msgs.splice(0, msgs.length - MAX_MESSAGES_PER_CHAT);
  return true;
}

function recordUpsertMessage(log, m) {
  if (!m?.key) return false;
  const chatId = m.key.remoteJid || '';
  if (!chatId || !chatId.includes('@') || chatId.endsWith('@broadcast')) return false;
  const ts = toTs(m.messageTimestamp);
  const msg = normalizeStoredMessage({
    id: m.key.id || `s:${ts}:${m.key.participant || chatId}`,
    fromMe: m.key.fromMe,
    sender: m.key.participant || chatId,
    pushname: m.pushName,
    text: extractText(unwrapMessage(m.message)),
    ts,
  });
  return appendMessage(log, chatId, msg);
}

function recordContact(log, c) {
  const id = c?.id || '';
  if (!id || !id.includes('@')) return false;
  const name = c.name || c.notify || c.verifiedName || '';
  if (!name) return false;
  if (log.contacts[id] === name) return false;
  log.contacts[id] = name;
  const entry = log.chats[id];
  if (entry) entry.name = name;
  return true;
}

function saveChatLog(sess) {
  const log = sess.chatLog;
  if (!log || !sessions.has(sess.id)) return;
  try {
    // Bound the file: newest chats win, newest messages win.
    const chatIds = Object.keys(log.chats);
    if (chatIds.length > MAX_CHATS) {
      chatIds
        .map((cid) => {
          const msgs = Array.isArray(log.chats[cid]?.messages) ? log.chats[cid].messages : [];
          return { cid, lastTs: msgs.length ? msgs[msgs.length - 1].ts || 0 : 0 };
        })
        .sort((a, b) => b.lastTs - a.lastTs)
        .slice(MAX_CHATS)
        .forEach(({ cid }) => delete log.chats[cid]);
    }
    const contactIds = Object.keys(log.contacts);
    if (contactIds.length > MAX_CONTACTS) {
      for (const cid of contactIds.slice(0, contactIds.length - MAX_CONTACTS)) delete log.contacts[cid];
    }
    fs.mkdirSync(path.join(DATA_DIR, sess.id), { recursive: true });
    const target = chatLogPath(sess.id);
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(log));
    fs.renameSync(tmp, target);
  } catch (err) {
    console.error('[openwa-local] chatlog save failed:', err?.message || err);
    try {
      // Windows can refuse the rename while a reader holds the file — write in place instead.
      fs.writeFileSync(chatLogPath(sess.id), JSON.stringify(sess.chatLog));
    } catch (err2) {
      console.error('[openwa-local] chatlog save failed (direct):', err2?.message || err2);
    }
  }
}

function scheduleChatLogSave(sess) {
  if (!sess.chatLog || sess.chatLogTimer) return;
  sess.chatLogTimer = setTimeout(() => {
    sess.chatLogTimer = null;
    saveChatLog(sess);
  }, CHATLOG_SAVE_DEBOUNCE_MS);
  sess.chatLogTimer.unref?.();
}

function wireChatLog(sess, sock) {
  sock.ev.on('messages.upsert', ({ messages }) => {
    try {
      const log = getChatLog(sess);
      let changed = false;
      for (const m of messages || []) {
        if (recordUpsertMessage(log, m)) changed = true;
      }
      if (changed) scheduleChatLogSave(sess);
    } catch (err) {
      console.error('[openwa-local] chatlog upsert error:', err?.message || err);
    }
  });

  sock.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
    try {
      const log = getChatLog(sess);
      let changed = false;
      for (const c of chats || []) {
        const id = c?.id || '';
        if (!id || !id.includes('@') || id.endsWith('@broadcast')) continue;
        const entry = log.chats[id] || (log.chats[id] = { name: '', messages: [] });
        const name = c.name || c.subject || '';
        if (name && entry.name !== name) {
          entry.name = name;
          changed = true;
        }
      }
      for (const c of contacts || []) {
        if (recordContact(log, c)) changed = true;
      }
      let stored = 0;
      for (const m of messages || []) {
        if (recordUpsertMessage(log, m)) stored++;
      }
      if (stored > 0) changed = true;
      console.log(`[openwa-local] ${sess.name} history: ${(chats || []).length} chats, ${stored} new messages stored`);
      if (changed) scheduleChatLogSave(sess);
    } catch (err) {
      console.error('[openwa-local] chatlog history error:', err?.message || err);
    }
  });

  const onContacts = (contacts) => {
    try {
      const log = getChatLog(sess);
      let changed = false;
      for (const c of contacts || []) {
        if (recordContact(log, c)) changed = true;
      }
      if (changed) scheduleChatLogSave(sess);
    } catch (err) {
      console.error('[openwa-local] chatlog contacts error:', err?.message || err);
    }
  };
  sock.ev.on('contacts.update', onContacts);
  sock.ev.on('contacts.upsert', onContacts);
}

function saveAllChatLogs() {
  for (const sess of sessions.values()) saveChatLog(sess);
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
    wireChatLog(sess, sock);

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
          resetChatLog(sess); // the auth dir (and chats.json with it) is gone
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
    saveChatLog(sess); // flush any debounced chat-log writes before the socket is gone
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

  const mChats = p.match(/^\/api\/sessions\/([^/]+)\/chats$/);
  if (req.method === 'GET' && mChats) {
    const sess = sessions.get(mChats[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    // Reads the persisted log — works while the session is connecting or down.
    const log = getChatLog(sess);
    const chats = Object.entries(log.chats).map(([chatId, entry]) => {
      const msgs = Array.isArray(entry?.messages) ? entry.messages : [];
      const last = msgs.length ? msgs[msgs.length - 1] : null;
      return {
        chatId,
        name: entry?.name || log.contacts[chatId] || jidUser(chatId),
        lastMessage: last
          ? {
              text: typeof last.text === 'string' ? last.text : '',
              ts: last.ts || 0,
              fromMe: !!last.fromMe,
            }
          : { text: '', ts: 0, fromMe: false },
        ts: (last && last.ts) || 0,
      };
    });
    chats.sort((a, b) => b.ts - a.ts);
    return reply(res, 200, { chats });
  }

  const mChatMsgs = p.match(/^\/api\/sessions\/([^/]+)\/chats\/messages$/);
  if (req.method === 'GET' && mChatMsgs) {
    const sess = sessions.get(mChatMsgs[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    let chatId = url.searchParams.get('chatId') || '';
    try {
      chatId = decodeURIComponent(chatId);
    } catch {
      /* keep the raw value — URLSearchParams already decoded once */
    }
    // chatId is a key in the log's JSON map, never a file path — require a jid.
    if (!chatId || !chatId.includes('@')) {
      return reply(res, 400, { message: 'Invalid chatId' });
    }
    const countRaw = parseInt(url.searchParams.get('count') || '100', 10);
    const count = Number.isFinite(countRaw)
      ? Math.min(MAX_MESSAGES_PER_CHAT, Math.max(1, countRaw))
      : 100;
    const log = getChatLog(sess);
    const entry = log.chats[chatId];
    const all = Array.isArray(entry?.messages) ? entry.messages : [];
    const messages = all.slice(-count); // stored oldest first — newest end, chronological
    const name = entry?.name || log.contacts[chatId] || jidUser(chatId);
    return reply(res, 200, { chatId, name, messages });
  }

  const mSend = p.match(/^\/api\/sessions\/([^/]+)\/messages\/send-text$/);
  if (req.method === 'POST' && mSend) {
    const sess = sessions.get(mSend[1]);
    if (!sess) return reply(res, 404, { message: 'session not found' });
    if (!sess.sock || sess.status !== 'connected') {
      return reply(res, 400, { message: 'WhatsApp session is not connected yet — scan QR first.' });
    }
    const body = await readJson(req);
    // A full jid (1:1, group or lid) wins over the digits path; digits stay
    // for backward compatibility. Anything else is a caller bug — refuse it.
    const rawJid = String(body.jid || '').trim();
    let jid = '';
    if (rawJid) {
      if (!/@(s\.whatsapp\.net|g\.us|lid)$/i.test(rawJid)) {
        return reply(res, 400, { message: 'Invalid jid' });
      }
      jid = rawJid;
    } else {
      const digits = String(body.chatId || '').replace(/\D/g, '');
      if (!digits) return reply(res, 400, { message: 'Invalid chatId' });
      jid = `${digits}@s.whatsapp.net`;
    }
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

// Graceful shutdown: flush every debounced chat-log write. writeFileSync is
// used inside saveChatLog, so this is safe in exit handlers; 'exit' may run it
// a second time after the signal handler — rewriting identical content, harmless.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`[openwa-local] ${sig} — saving chat logs before exit`);
    saveAllChatLogs();
    process.exit(0);
  });
}
process.on('exit', () => {
  try {
    saveAllChatLogs();
  } catch {
    /* never crash on exit */
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[openwa-local] Listening on http://${HOST}:${PORT} (Baileys Multi-Device)`);
});
