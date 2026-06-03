const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const PORT = Number(process.env.COMMUNITY_PORT || 8787);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'community-tunes.json');

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, '[]\n', 'utf8');
  }
}

async function readTunes() {
  await ensureStore();
  const raw = await fs.readFile(DATA_FILE, 'utf8');

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeTunes(tunes) {
  await ensureStore();
  await fs.writeFile(DATA_FILE, `${JSON.stringify(tunes, null, 2)}\n`, 'utf8');
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(payload));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';

    request.on('data', (chunk) => {
      body += chunk;

      if (body.length > 1_000_000) {
        request.destroy(new Error('Body too large'));
      }
    });
    request.on('end', () => {
      if (!body.trim()) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function getTuneId(urlPath, suffix = '') {
  const prefix = '/api/community-tunes/';

  if (!urlPath.startsWith(prefix) || !urlPath.endsWith(suffix)) {
    return '';
  }

  return decodeURIComponent(urlPath.slice(prefix.length, suffix ? -suffix.length : undefined));
}

const server = http.createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }

  try {
    const url = new URL(
      request.url || '/',
      `http://${request.headers.host || `127.0.0.1:${PORT}`}`
    );

    if (request.method === 'GET' && url.pathname === '/health') {
      sendJson(response, 200, { ok: true, service: 'fh6-community', version: 1 });
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/community-tunes') {
      sendJson(response, 200, await readTunes());
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/community-tunes') {
      const body = await readBody(request);
      const tunes = await readTunes();
      const tune = {
        ...body,
        id: body.id || randomUUID(),
        createdAt: body.createdAt || new Date().toISOString(),
        likes: Number(body.likes || 0),
        dislikes: Number(body.dislikes || 0),
        downloads: Number(body.downloads || 0),
        comments: Number(body.comments || 0),
      };

      await writeTunes([tune, ...tunes]);
      sendJson(response, 201, tune);
      return;
    }

    if (request.method === 'PATCH' && url.pathname.startsWith('/api/community-tunes/')) {
      const id = getTuneId(url.pathname);
      const patch = await readBody(request);
      const tunes = await readTunes();
      let updated = null;
      const nextTunes = tunes.map((tune) => {
        if (tune.id !== id) {
          return tune;
        }

        updated = { ...tune, ...patch, id: tune.id };
        return updated;
      });

      if (!updated) {
        sendJson(response, 404, { ok: false, error: 'Tune not found' });
        return;
      }

      await writeTunes(nextTunes);
      sendJson(response, 200, updated);
      return;
    }

    if (request.method === 'DELETE' && url.pathname.startsWith('/api/community-tunes/')) {
      const id = getTuneId(url.pathname);
      const tunes = await readTunes();
      const nextTunes = tunes.filter((tune) => tune.id !== id);

      await writeTunes(nextTunes);
      sendJson(response, 200, { ok: true, deleted: tunes.length - nextTunes.length });
      return;
    }

    if (request.method === 'POST' && url.pathname.endsWith('/vote')) {
      const id = getTuneId(url.pathname, '/vote');
      const body = await readBody(request);
      const vote = body.vote === 'dislike' ? 'dislike' : 'like';
      const tunes = await readTunes();
      let updated = null;
      const nextTunes = tunes.map((tune) => {
        if (tune.id !== id) {
          return tune;
        }

        updated = {
          ...tune,
          likes: Number(tune.likes || 0) + (vote === 'like' ? 1 : 0),
          dislikes: Number(tune.dislikes || 0) + (vote === 'dislike' ? 1 : 0),
        };
        return updated;
      });

      if (!updated) {
        sendJson(response, 404, { ok: false, error: 'Tune not found' });
        return;
      }

      await writeTunes(nextTunes);
      sendJson(response, 200, updated);
      return;
    }

    if (request.method === 'POST' && url.pathname.endsWith('/download')) {
      const id = getTuneId(url.pathname, '/download');
      const tunes = await readTunes();
      let updated = null;
      const nextTunes = tunes.map((tune) => {
        if (tune.id !== id) {
          return tune;
        }

        updated = {
          ...tune,
          downloads: Number(tune.downloads || 0) + 1,
        };
        return updated;
      });

      if (!updated) {
        sendJson(response, 404, { ok: false, error: 'Tune not found' });
        return;
      }

      await writeTunes(nextTunes);
      sendJson(response, 200, updated);
      return;
    }

    sendJson(response, 404, { ok: false, error: 'Not found' });
  } catch (error) {
    sendJson(response, 500, {
      ok: false,
      error: error instanceof Error ? error.message : 'Server error',
    });
  }
});

ensureStore()
  .then(() => {
    server.listen(PORT, '127.0.0.1', () => {
      console.log(`FH6 TuneLab community backend running on http://127.0.0.1:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to start community backend:', error);
    process.exitCode = 1;
  });
