const assert = require('node:assert/strict');
const { test } = require('node:test');
const handler = require('../api/admin-auth');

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

function setPassword(t, password) {
  const previous = process.env.ADMIN_PASSWORD;
  if (password === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = password;
  t.after(() => {
    if (previous === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previous;
  });
}

test('creates an HTTP-only session cookie after a valid login', async (t) => {
  setPassword(t, 'a-strong-password');
  const response = createResponse();
  await handler({
    method: 'POST',
    body: { action: 'login', password: 'a-strong-password' }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.match(response.headers['Set-Cookie'], /HttpOnly/);
  assert.match(response.headers['Set-Cookie'], /SameSite=Strict/);
  assert.match(response.headers['Set-Cookie'], /Secure/);
});

test('rejects an incorrect password', async (t) => {
  setPassword(t, 'a-strong-password');
  const response = createResponse();
  await handler({
    method: 'POST',
    body: { action: 'login', password: 'wrong-password' }
  }, response);

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, 'invalid-password');
});

test('reports whether the admin session is authenticated', async (t) => {
  setPassword(t, 'a-strong-password');
  const loginResponse = createResponse();
  await handler({
    method: 'POST',
    body: { action: 'login', password: 'a-strong-password' }
  }, loginResponse);
  const cookie = loginResponse.headers['Set-Cookie'].split(';')[0];

  const response = createResponse();
  await handler({ method: 'GET', headers: { cookie } }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.authenticated, true);
});

test('logout clears the admin session cookie', async () => {
  const response = createResponse();
  await handler({ method: 'POST', body: { action: 'logout' } }, response);

  assert.equal(response.statusCode, 200);
  assert.match(response.headers['Set-Cookie'], /Max-Age=0/);
});
