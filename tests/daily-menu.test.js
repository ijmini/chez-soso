const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { test } = require('node:test');
const handler = require('../api/daily-menu');

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

function setEnvironment(t, values) {
  const previous = {
    adminPassword: process.env.ADMIN_PASSWORD,
    blobToken: process.env.BLOB_READ_WRITE_TOKEN
  };
  if (values.adminPassword === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = values.adminPassword;
  if (values.blobToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
  else process.env.BLOB_READ_WRITE_TOKEN = values.blobToken;

  t.after(() => {
    if (previous.adminPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previous.adminPassword;
    if (previous.blobToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previous.blobToken;
  });
}

function adminCookie(password) {
  const expiry = String(Math.floor(Date.now() / 1000) + 3600);
  const signature = createHmac('sha256', password).update(expiry).digest('hex');
  return `daily_menu_admin=${expiry}.${signature}`;
}

test('rejects unsupported methods', async () => {
  const response = createResponse();
  await handler({ method: 'DELETE' }, response);

  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'GET, POST');
});

test('rejects uploads without an authenticated admin session', async (t) => {
  setEnvironment(t, { adminPassword: 'a-strong-password', blobToken: 'test-token' });
  const response = createResponse();
  await handler({
    method: 'POST',
    headers: {},
    body: { text: 'Menu du jour' }
  }, response);

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, 'unauthorized');
});

test('rejects uploads when the admin password is not configured', async (t) => {
  setEnvironment(t, { adminPassword: undefined, blobToken: 'test-token' });
  const response = createResponse();
  await handler({
    method: 'POST',
    headers: {},
    body: { text: 'Menu du jour' }
  }, response);

  assert.equal(response.statusCode, 503);
  assert.equal(response.body.error, 'admin-not-configured');
});

test('rejects an empty menu before accessing storage', async (t) => {
  setEnvironment(t, { adminPassword: 'a-strong-password', blobToken: 'test-token' });
  const response = createResponse();
  await handler({
    method: 'POST',
    headers: { cookie: adminCookie('a-strong-password') },
    body: { text: ' \n ' }
  }, response);

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error, 'invalid-menu');
});
