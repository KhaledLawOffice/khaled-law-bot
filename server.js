'use strict';
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');

const app = express();
app.use(express.json({ limit: '30kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const BASE_URL = (process.env.BASE_URL || '').replace(/\/$/, '');
const CLIENT_ID = (process.env.X_CLIENT_ID || '').trim();
const CLIENT_SECRET = (process.env.X_CLIENT_SECRET || '').trim();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const TOKEN_FILE = path.join(DATA_DIR, 'tokens.json');
const QUEUE_FILE = path.join(DATA_DIR, 'queue.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
}
let tokens = readJson(TOKEN_FILE, null);

if (!tokens && process.env.X_ACCESS_TOKEN) {
  tokens = {
    access_token: process.env.X_ACCESS_TOKEN.trim(),
    refresh_token: (process.env.X_REFRESH_TOKEN || '').trim(),
    expires_in: 7200,
    created_at: 0
  };
}
let queue = readJson(QUEUE_FILE, []);
const pendingAuth = new Map();

function requireAdmin(req, res, next) {
  const supplied = req.headers['x-admin-password'] || req.body?.adminPassword;
  if (!ADMIN_PASSWORD || supplied !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'كلمة مرور لوحة التحكم غير صحيحة أو غير مضبوطة.' });
  }
  next();
}
function callbackUrl() {
  if (!BASE_URL) throw new Error('اضبط BASE_URL برابط خدمة Render أولاً.');
  return `${BASE_URL}/oauth/callback`;
}
function b64url(buf) { return Buffer.from(buf).toString('base64url'); }
function randomString(bytes=32) { return b64url(crypto.randomBytes(bytes)); }
function challenge(verifier) {
  return b64url(
    crypto.createHash('sha256')
      .update(verifier)
      .digest()
  );
}



                                             async function tokenRequest(params) {
  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error('Missing Client ID or Client Secret');
  }

  const auth = Buffer.from(
    `${CLIENT_ID}:${CLIENT_SECRET}`
  ).toString('base64');

  const body = new URLSearchParams(params);
  body.delete('client_id');

  const response = await fetch(
    'https://api.x.com/2/oauth2/token',
    {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error_description || data.error || 'Token request failed');
  }

  return data;
}

async function validAccessToken() {
  if (!tokens?.access_token) {
    throw new Error('اربط حساب X أولاً');
  }

  const expiresAt = tokens.created_at + Number(tokens.expires_in || 7200) * 1000;

  if (Date.now() < expiresAt - 60000) {
    return tokens.access_token;
  }

  if (!tokens.refresh_token) {
    throw new Error('أعد ربط حساب X');
  }

  const refreshed = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: tokens.refresh_token
  });

  tokens = { ...tokens, ...refreshed, created_at: Date.now() };
  writeJson(TOKEN_FILE, tokens);
  return tokens.access_token;
}                      

  
  
                 
async function publish(text) {
  const accessToken = await validAccessToken();
  const response = await fetch('https://api.x.com/2/tweets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || data.title || JSON.stringify(data));
  return data;
}

app.get('/health', (_req, res) => res.json({ ok: true, service: 'khaled-law-bot' }));
app.get('/api/status', (_req, res) => res.json({
  configured: Boolean(CLIENT_ID && ADMIN_PASSWORD && BASE_URL),
  connected: Boolean(tokens?.access_token),
  queued: queue.length,
  callback: BASE_URL ? `${BASE_URL}/oauth/callback` : null
}));

app.get('/auth/x', (_req, res) => {
  try {
    if (!CLIENT_ID) return res.status(400).send('أضف X_CLIENT_ID في متغيرات Render.');
    const state = randomString(24);
    const verifier = randomString(48);
    pendingAuth.set(state, { verifier, created: Date.now() });
    for (const [key, value] of pendingAuth) if (Date.now() - value.created > 10 * 60 * 1000) pendingAuth.delete(key);
    const url = new URL('https://x.com/i/oauth2/authorize');
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: CLIENT_ID,
      redirect_uri: callbackUrl(),
      scope: 'tweet.read tweet.write users.read offline.access',
      state,
      code_challenge: challenge(verifier),
      code_challenge_method: 'S256'
    }).toString();
    res.redirect(url.toString());
  } catch (e) { res.status(400).send(e.message); }
});

app.get('/oauth/callback', async (req, res) => {
  try {
    if (req.query.error) return res.status(400).send('رفض X عملية الربط: ' + req.query.error);
    const entry = pendingAuth.get(String(req.query.state || ''));
    if (!entry) return res.status(400).send('طلب الربط غير صالح أو انتهت صلاحيته. ارجع للوحة واضغط ربط حساب X من جديد.');
    pendingAuth.delete(String(req.query.state));
    const data = await tokenRequest({
      grant_type: 'authorization_code',
      code: String(req.query.code || ''),
      redirect_uri: callbackUrl(),
      code_verifier: entry.verifier,
      client_id: CLIENT_ID
    });
    tokens = { ...data, created_at: Date.now() };
    writeJson(TOKEN_FILE, tokens);
    res.send('<meta charset="utf-8"><h2 dir="rtl">تم ربط حساب X بنجاح.</h2><p dir="rtl">ارجع إلى لوحة تحكم البوت.</p><a href="/">فتح لوحة التحكم</a>');
  } catch (e) { res.status(500).send('تعذر إكمال الربط: ' + e.message); }
});

app.post('/api/publish', requireAdmin, async (req, res) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text) return res.status(400).json({ error: 'اكتب نص التغريدة أولاً.' });
    if (text.length > 280) return res.status(400).json({ error: 'التغريدة تتجاوز 280 حرفاً.' });
    const result = await publish(text);
    res.json({ ok: true, id: result.data?.id, text: result.data?.text });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/queue', requireAdmin, (req, res) => {
  const text = String(req.body.text || '').trim();
  const at = new Date(req.body.at);
  if (!text || text.length > 280 || Number.isNaN(at.getTime()) || at <= new Date()) {
    return res.status(400).json({ error: 'تحقق من نص التغريدة وموعد النشر المستقبلي.' });
  }
  queue.push({ id: randomString(8), text, at: at.toISOString(), status: 'pending' });
  queue.sort((a,b) => new Date(a.at)-new Date(b.at));
  writeJson(QUEUE_FILE, queue);
  res.json({ ok: true, queue });
});
app.get('/api/queue', requireAdmin, (_req, res) => res.json({ queue }));
app.delete('/api/queue/:id', requireAdmin, (req, res) => {
  queue = queue.filter(item => item.id !== req.params.id);
  writeJson(QUEUE_FILE, queue);
  res.json({ ok: true, queue });
});

cron.schedule('* * * * *', async () => {
  const now = Date.now();
  for (const item of queue.filter(q => q.status === 'pending' && new Date(q.at).getTime() <= now)) {
    try {
      const result = await publish(item.text);
      item.status = 'published';
      item.postId = result.data?.id;
      item.publishedAt = new Date().toISOString();
    } catch (e) {
      item.status = 'failed';
      item.error = e.message;
    }
    writeJson(QUEUE_FILE, queue);
  }
});

app.get('/', (req, res) => {
  res.send(`
    <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>Khaled Law Bot</title>
      </head>
      <body style="font-family:Arial;text-align:center;padding:50px">
        <h1>مرحباً بك في نظام خالد للمحاماة</h1>
        <p>البوت يعمل بنجاح</p>
      </body>
    </html>
  `);
});app.listen(PORT, () => console.log(`Khaled Law Bot listening on ${PORT}`));
