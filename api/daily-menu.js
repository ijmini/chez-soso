const { isAdminAuthenticated } = require('./admin-auth');

const BLOB_PATH = 'daily-menu.txt';
const MAX_MENU_SIZE = 20000;

function jsonResponse(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).json(body);
}

async function getBlobSdk() {
  return import('@vercel/blob');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return jsonResponse(res, 405, { success: false, error: 'method-not-allowed' });
  }

  if (req.method === 'GET') {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return jsonResponse(res, 503, { success: false, error: 'storage-not-configured' });
    }

    try {
      const { list } = await getBlobSdk();
      const { blobs } = await list({ prefix: BLOB_PATH, limit: 10 });
      const menuBlob = blobs.find((blob) => blob.pathname === BLOB_PATH);
      if (!menuBlob) {
        return jsonResponse(res, 200, { text: '', updatedAt: null });
      }

      const response = await fetch(menuBlob.url);
      if (!response.ok) {
        throw new Error(`Blob download returned HTTP ${response.status}.`);
      }

      return jsonResponse(res, 200, {
        text: await response.text(),
        updatedAt: menuBlob.uploadedAt || null
      });
    } catch (error) {
      console.error('Daily menu could not be loaded:', error.message);
      return jsonResponse(res, 502, { success: false, error: 'menu-unavailable' });
    }
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return jsonResponse(res, 503, { success: false, error: 'admin-not-configured' });
  }
  if (!isAdminAuthenticated(req, adminPassword)) {
    return jsonResponse(res, 401, { success: false, error: 'unauthorized' });
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return jsonResponse(res, 503, { success: false, error: 'storage-not-configured' });
  }

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse(res, 400, { success: false, error: 'invalid-request' });
  }

  if (
    typeof body.text !== 'string'
    || body.text.trim().length === 0
    || Buffer.byteLength(body.text, 'utf8') > MAX_MENU_SIZE
  ) {
    return jsonResponse(res, 400, { success: false, error: 'invalid-menu' });
  }

  try {
    const { put } = await getBlobSdk();
    const blob = await put(BLOB_PATH, body.text, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'text/plain; charset=utf-8'
    });

    return jsonResponse(res, 200, {
      success: true,
      updatedAt: blob.uploadedAt || new Date().toISOString()
    });
  } catch (error) {
    console.error('Daily menu could not be published:', error.message);
    return jsonResponse(res, 502, { success: false, error: 'publish-failed' });
  }
};
