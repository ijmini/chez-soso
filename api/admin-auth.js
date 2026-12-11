const { createHmac, timingSafeEqual } = require('node:crypto');

const COOKIE_NAME = 'daily_menu_admin';
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

function signSession(expiry, password) {
  return createHmac('sha256', password).update(expiry).digest('hex');
}

function getSessionToken(req) {
  const cookies = req.headers.cookie || '';
  const cookie = cookies.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return cookie ? cookie.slice(COOKIE_NAME.length + 1) : '';
}

function isAdminAuthenticated(req, password) {
  if (!password) return false;
  const [expiry, signature, ...extra] = getSessionToken(req).split('.');
  if (!expiry || !signature || extra.length > 0 || !/^\d+$/.test(expiry)) return false;
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(signSession(expiry, password));
  const provided = Buffer.from(signature);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function setSessionCookie(res, value, maxAge) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`
  );
}

function passwordsMatch(provided, expected) {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length
    && timingSafeEqual(providedBuffer, expectedBuffer);
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    return res.status(200).json({
      authenticated: isAdminAuthenticated(req, process.env.ADMIN_PASSWORD)
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'method-not-allowed' });
  }

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ success: false, error: 'invalid-request' });
  }

  if (body.action === 'logout') {
    setSessionCookie(res, '', 0);
    return res.status(200).json({ success: true });
  }

  if (body.action !== 'login') {
    return res.status(400).json({ success: false, error: 'invalid-request' });
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return res.status(503).json({ success: false, error: 'admin-not-configured' });
  }
  if (typeof body.password !== 'string' || !passwordsMatch(body.password, adminPassword)) {
    return res.status(401).json({ success: false, error: 'invalid-password' });
  }

  const expiry = String(Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS);
  setSessionCookie(res, `${expiry}.${signSession(expiry, adminPassword)}`, SESSION_DURATION_SECONDS);
  return res.status(200).json({ success: true });
}

module.exports = handler;
module.exports.isAdminAuthenticated = isAdminAuthenticated;
