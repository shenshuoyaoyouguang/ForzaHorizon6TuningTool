const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function html(title, message, status = 200) {
  return new Response(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: Inter, Segoe UI, Arial, sans-serif; background: #101418; color: #f0f1f4; }
      main { width: min(520px, calc(100vw - 32px)); padding: 28px; border: 1px solid rgba(109,209,227,.25); border-radius: 14px; background: linear-gradient(135deg, rgba(109,209,227,.12), rgba(255,61,87,.09)), #171c22; }
      h1 { margin: 0 0 10px; font-size: 24px; }
      p { margin: 0; color: #a8adb5; line-height: 1.5; }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
    </main>
  </body>
</html>`,
    {
      status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'text/html; charset=utf-8',
      },
    }
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function ensureSchema(env) {
  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS tunes (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      creator_id TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      creator_avatar_url TEXT,
      tune_name TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      vehicle_name TEXT NOT NULL,
      car_class TEXT NOT NULL,
      pi INTEGER NOT NULL,
      drivetrain TEXT,
      surface TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      tune_meta TEXT NOT NULL DEFAULT '{}',
      tune_json TEXT NOT NULL DEFAULT '{}',
      likes INTEGER NOT NULL DEFAULT 0,
      dislikes INTEGER NOT NULL DEFAULT 0,
      downloads INTEGER NOT NULL DEFAULT 0
    )
  `
  ).run();

  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS auth_states (
      desktop_state TEXT PRIMARY KEY,
      return_to TEXT,
      session_token TEXT,
      created_at TEXT NOT NULL
    )
  `
  ).run();

  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS community_sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      created_at TEXT NOT NULL
    )
  `
  ).run();

  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS tune_votes (
      tune_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      vote TEXT NOT NULL CHECK (vote IN ('like', 'dislike')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tune_id, user_id)
    )
  `
  ).run();

  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS shared_fh6_data (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('base', 'reach')),
      created_at TEXT NOT NULL,
      creator_id TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      creator_avatar_url TEXT,
      vehicle_id TEXT NOT NULL,
      vehicle_name TEXT NOT NULL,
      car_class TEXT NOT NULL,
      pi INTEGER NOT NULL,
      reach_class TEXT,
      reach_pi INTEGER,
      payload_json TEXT NOT NULL DEFAULT '{}',
      approvals INTEGER NOT NULL DEFAULT 0,
      rejections INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
    )
  `
  ).run();

  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS shared_fh6_data_votes (
      entry_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      vote TEXT NOT NULL CHECK (vote IN ('approve', 'reject')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (entry_id, user_id)
    )
  `
  ).run();

  await addColumnIfMissing(env, 'creator_id TEXT NOT NULL DEFAULT "desktop-test"');
  await addColumnIfMissing(env, 'creator_avatar_url TEXT');
  await addColumnIfMissing(env, 'vehicle_id TEXT NOT NULL DEFAULT ""');
  await addColumnIfMissing(env, 'tune_meta TEXT NOT NULL DEFAULT "{}"');
  await addColumnIfMissing(env, 'tune_json TEXT NOT NULL DEFAULT "{}"');
  await addColumnIfMissing(env, 'dislikes INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(env, 'downloads INTEGER NOT NULL DEFAULT 0');
}

async function addColumnIfMissing(env, columnSql) {
  try {
    await env.DB.prepare(`ALTER TABLE tunes ADD COLUMN ${columnSql}`).run();
  } catch {
    // D1 throws when the column already exists. That is fine for lightweight migrations.
  }
}

function tuneSummary(row, currentUserId = null) {
  return {
    id: row.id,
    created_at: row.created_at,
    creator_name: row.creator_name,
    creator_avatar_url: row.creator_avatar_url || null,
    tune_name: row.tune_name,
    vehicle_name: row.vehicle_name,
    car_class: row.car_class,
    pi: row.pi,
    drivetrain: row.drivetrain,
    surface: row.surface,
    tags: row.tags,
    tune_meta: row.tune_meta,
    likes: row.likes,
    dislikes: row.dislikes,
    downloads: row.downloads,
    is_owner: currentUserId ? row.creator_id === `discord:${currentUserId}` : false,
    my_vote: row.my_vote || null,
  };
}

function parseJsonValue(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function sharedFH6Status(approvals, rejections) {
  if (Number(approvals || 0) >= 10) return 'verified';
  if (Number(rejections || 0) >= 10) return 'rejected';
  return 'pending';
}

async function purgeRejectedSharedFH6Data(env) {
  const { results } = await env.DB.prepare(
    `
    SELECT id
    FROM shared_fh6_data
    WHERE rejections >= 10
  `
  ).all();

  if (!results.length) return;

  for (const row of results) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM shared_fh6_data_votes WHERE entry_id = ?1').bind(row.id),
      env.DB.prepare('DELETE FROM shared_fh6_data WHERE id = ?1').bind(row.id),
    ]);
  }
}

function sharedFH6DataSummary(row, currentUserId = null, includePayload = false) {
  return {
    id: row.id,
    kind: row.kind,
    created_at: row.created_at,
    creator_name: row.creator_name,
    creator_avatar_url: row.creator_avatar_url || null,
    vehicle_id: row.vehicle_id,
    vehicle_name: row.vehicle_name,
    car_class: row.car_class,
    pi: row.pi,
    reach_class: row.reach_class || null,
    reach_pi: row.reach_pi || null,
    approvals: row.approvals,
    rejections: row.rejections,
    status: row.status || sharedFH6Status(row.approvals, row.rejections),
    is_owner: currentUserId ? row.creator_id === `discord:${currentUserId}` : false,
    my_vote: row.my_vote || null,
    ...(includePayload ? { payload: parseJsonValue(row.payload_json, {}) } : {}),
  };
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function normalizeTags(value) {
  if (Array.isArray(value)) {
    return JSON.stringify(value.map(String).filter(Boolean));
  }

  if (typeof value === 'string') {
    return value;
  }

  return '[]';
}

function clampNumber(value, min, max, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function roundToStep(value, step = 0.01) {
  return Math.round(value / step) * step;
}

function normalizeGearRatios(value, gearCount) {
  if (!value || typeof value !== 'object') return undefined;

  const count = Math.round(clampNumber(gearCount, 0, 10, 0));
  const sourceGears = Array.isArray(value.gears) ? value.gears : [];
  const gears = Array.from({ length: count }, (_, index) =>
    roundToStep(clampNumber(sourceGears[index], 0, 10, 0))
  );

  return {
    finalDrive: roundToStep(clampNumber(value.finalDrive, 0, 10, 0)),
    gears,
  };
}

function normalizeVehiclePayload(value) {
  if (!value || typeof value !== 'object') return value;

  const vehicle = { ...value };
  if ('gearRatios' in vehicle) {
    const gearRatios = normalizeGearRatios(vehicle.gearRatios, vehicle.gearCount);
    if (gearRatios) {
      vehicle.gearRatios = gearRatios;
    } else {
      delete vehicle.gearRatios;
    }
  }

  return vehicle;
}

function normalizeTunePayload(value) {
  if (!value || typeof value !== 'object') return {};

  const payload = { ...value };
  if (payload.vehicle) {
    payload.vehicle = normalizeVehiclePayload(payload.vehicle);
  }

  return payload;
}

function normalizeSharedFH6Payload(value) {
  if (!value || typeof value !== 'object') return {};

  const payload = { ...value };
  if (payload.vehicle) {
    payload.vehicle = normalizeVehiclePayload(payload.vehicle);
  }

  if (payload.snapshot && typeof payload.snapshot === 'object') {
    payload.snapshot = {
      ...payload.snapshot,
      vehicle: normalizeVehiclePayload(payload.snapshot.vehicle),
    };
  }

  return payload;
}

function discordAvatarUrl(user) {
  return user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
    : undefined;
}

function sessionUser(row) {
  return {
    id: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || undefined,
  };
}

async function authenticate(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const row = await env.DB.prepare(
    `
    SELECT token, user_id, username, display_name, avatar_url
    FROM community_sessions
    WHERE token = ?1
  `
  )
    .bind(match[1])
    .first();

  return row;
}

function discordRedirectUri(url, env) {
  return env.DISCORD_REDIRECT_URI || `${url.origin}/api/auth/discord/callback`;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    await ensureSchema(env);

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && path === '/api/health') {
      return json({
        ok: true,
        app: 'FH6 TuneLab',
        service: 'Community Tunes API',
        database: 'connected',
        version: '0.4.7',
      });
    }

    if (request.method === 'GET' && path === '/api/auth/discord/start') {
      if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
        return html(
          'Discord login not configured',
          'Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET to the Cloudflare Worker first.',
          500
        );
      }

      const desktopState = url.searchParams.get('state') || crypto.randomUUID();
      const returnTo = url.searchParams.get('return_to') || '';

      await env.DB.prepare(
        `
        INSERT OR REPLACE INTO auth_states (desktop_state, return_to, session_token, created_at)
        VALUES (?1, ?2, NULL, ?3)
      `
      )
        .bind(desktopState, returnTo, new Date().toISOString())
        .run();

      const discordUrl = new URL('https://discord.com/oauth2/authorize');
      discordUrl.searchParams.set('client_id', env.DISCORD_CLIENT_ID);
      discordUrl.searchParams.set('redirect_uri', discordRedirectUri(url, env));
      discordUrl.searchParams.set('response_type', 'code');
      discordUrl.searchParams.set('scope', 'identify');
      discordUrl.searchParams.set('state', desktopState);
      discordUrl.searchParams.set('prompt', 'none');

      return Response.redirect(discordUrl.toString(), 302);
    }

    if (request.method === 'GET' && path === '/api/auth/discord/callback') {
      const code = url.searchParams.get('code');
      const desktopState = url.searchParams.get('state');

      if (!code || !desktopState) {
        return html('Discord login failed', 'Discord did not return a valid login code.', 400);
      }

      const authState = await env.DB.prepare(
        'SELECT desktop_state FROM auth_states WHERE desktop_state = ?1'
      )
        .bind(desktopState)
        .first();
      if (!authState) {
        return html(
          'Discord login expired',
          'Please start Discord login again inside FH6 TuneLab.',
          400
        );
      }

      const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          client_secret: env.DISCORD_CLIENT_SECRET,
          grant_type: 'authorization_code',
          code,
          redirect_uri: discordRedirectUri(url, env),
        }),
      });

      if (!tokenResponse.ok) {
        return html(
          'Discord login failed',
          'Discord token exchange failed. Check the redirect URI and Worker secrets.',
          502
        );
      }

      const tokenData = await tokenResponse.json();
      const userResponse = await fetch('https://discord.com/api/users/@me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });

      if (!userResponse.ok) {
        return html('Discord login failed', 'Discord user profile could not be loaded.', 502);
      }

      const user = await userResponse.json();
      const sessionToken = crypto.randomUUID();
      const displayName = String(user.global_name || user.username || 'Discord User');

      await env.DB.prepare(
        `
        INSERT OR REPLACE INTO community_sessions (token, user_id, username, display_name, avatar_url, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      `
      )
        .bind(
          sessionToken,
          String(user.id),
          String(user.username || displayName),
          displayName,
          discordAvatarUrl(user) || null,
          new Date().toISOString()
        )
        .run();

      await env.DB.prepare('UPDATE auth_states SET session_token = ?1 WHERE desktop_state = ?2')
        .bind(sessionToken, desktopState)
        .run();

      return html(
        'Discord connected',
        'You can return to FH6 TuneLab now. The app will finish the login automatically.'
      );
    }

    if (request.method === 'GET' && path === '/api/auth/discord/poll') {
      const desktopState = url.searchParams.get('state');
      if (!desktopState) {
        return json({ ok: false, error: 'Missing auth state' }, 400);
      }

      const authState = await env.DB.prepare(
        'SELECT session_token FROM auth_states WHERE desktop_state = ?1'
      )
        .bind(desktopState)
        .first();
      if (!authState) {
        return json({ ok: false, error: 'Auth state not found' }, 404);
      }

      if (!authState.session_token) {
        return json({ ok: true, status: 'pending' });
      }

      const session = await env.DB.prepare(
        `
        SELECT token, user_id, username, display_name, avatar_url
        FROM community_sessions
        WHERE token = ?1
      `
      )
        .bind(authState.session_token)
        .first();

      if (!session) {
        return json({ ok: true, status: 'pending' });
      }

      return json({
        ok: true,
        status: 'connected',
        token: session.token,
        user: sessionUser(session),
      });
    }

    if (request.method === 'GET' && path === '/api/auth/session') {
      const session = await authenticate(request, env);
      if (!session) {
        return json({ ok: false, error: 'Not authenticated' }, 401);
      }

      return json({ ok: true, user: sessionUser(session) });
    }

    if (request.method === 'POST' && path === '/api/auth/logout') {
      const session = await authenticate(request, env);
      if (session) {
        await env.DB.prepare('DELETE FROM community_sessions WHERE token = ?1')
          .bind(session.token)
          .run();
      }

      return json({ ok: true });
    }

    if (request.method === 'GET' && path === '/api/tunes') {
      const session = await authenticate(request, env);
      const query = session
        ? env.DB.prepare(
            `
            SELECT
              id, created_at, creator_id, creator_name, tune_name, vehicle_name, car_class, pi, drivetrain,
              creator_avatar_url,
              surface, tags, tune_meta, likes, dislikes, downloads,
              (SELECT vote FROM tune_votes WHERE tune_votes.tune_id = tunes.id AND tune_votes.user_id = ?1) AS my_vote
            FROM tunes
            ORDER BY created_at DESC
            LIMIT 100
          `
          ).bind(session.user_id)
        : env.DB.prepare(`
            SELECT
              id, created_at, creator_id, creator_name, tune_name, vehicle_name, car_class, pi, drivetrain,
              creator_avatar_url,
              surface, tags, tune_meta, likes, dislikes, downloads,
              NULL AS my_vote
            FROM tunes
            ORDER BY created_at DESC
            LIMIT 100
          `);
      const { results } = await query.all();

      return json({
        ok: true,
        tunes: results.map((row) => tuneSummary(row, session?.user_id || null)),
      });
    }

    if (request.method === 'POST' && path === '/api/tunes') {
      const body = await readJson(request);
      const session = await authenticate(request, env);
      if (!session) {
        return json({ ok: false, error: 'Discord login required' }, 401);
      }

      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const tuneJson = JSON.stringify(
        normalizeTunePayload(body.tune ?? body.tuneJson ?? body.tune_json ?? {})
      );
      const tuneMeta = JSON.stringify(body.tuneMeta ?? body.tune_meta ?? body.meta ?? {});
      const creatorId = `discord:${session.user_id}`;
      const creatorName = session.display_name;

      await env.DB.prepare(
        `
        INSERT INTO tunes (
          id, created_at, creator_id, creator_name, tune_name, vehicle_id, vehicle_name,
          creator_avatar_url, car_class, pi, drivetrain, surface, tags, tune_meta, tune_json, likes, dislikes, downloads
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 0, 0, 0)
      `
      )
        .bind(
          id,
          createdAt,
          creatorId,
          creatorName,
          String(body.tuneName || 'Untitled Tune'),
          String(body.vehicleId || ''),
          String(body.vehicleName || 'Unknown vehicle'),
          session.avatar_url || null,
          String(body.carClass || 'D'),
          Number(body.pi || 100),
          body.drivetrain ? String(body.drivetrain) : null,
          body.surface ? String(body.surface) : null,
          normalizeTags(body.tags),
          tuneMeta,
          tuneJson
        )
        .run();

      return json({ ok: true, id }, 201);
    }

    if (request.method === 'GET' && path === '/api/fh6-data/shared') {
      await purgeRejectedSharedFH6Data(env);

      const session = await authenticate(request, env);
      const query = session
        ? env.DB.prepare(
            `
            SELECT
              id, kind, created_at, creator_id, creator_name, creator_avatar_url,
              vehicle_id, vehicle_name, car_class, pi, reach_class, reach_pi,
              approvals, rejections, status,
              (SELECT vote FROM shared_fh6_data_votes WHERE shared_fh6_data_votes.entry_id = shared_fh6_data.id AND shared_fh6_data_votes.user_id = ?1) AS my_vote
            FROM shared_fh6_data
            ORDER BY created_at DESC
            LIMIT 200
          `
          ).bind(session.user_id)
        : env.DB.prepare(`
            SELECT
              id, kind, created_at, creator_id, creator_name, creator_avatar_url,
              vehicle_id, vehicle_name, car_class, pi, reach_class, reach_pi,
              approvals, rejections, status,
              NULL AS my_vote
            FROM shared_fh6_data
            ORDER BY created_at DESC
            LIMIT 200
          `);
      const { results } = await query.all();

      return json({
        ok: true,
        entries: results.map((row) => sharedFH6DataSummary(row, session?.user_id || null)),
      });
    }

    if (request.method === 'POST' && path === '/api/fh6-data/shared') {
      const body = await readJson(request);
      const session = await authenticate(request, env);
      if (!session) {
        return json({ ok: false, error: 'Discord login required' }, 401);
      }

      const kind = body.kind === 'reach' ? 'reach' : 'base';
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const creatorId = `discord:${session.user_id}`;
      const payloadJson = JSON.stringify(normalizeSharedFH6Payload(body.payload ?? {}));

      await env.DB.prepare(
        `
        INSERT INTO shared_fh6_data (
          id, kind, created_at, creator_id, creator_name, creator_avatar_url,
          vehicle_id, vehicle_name, car_class, pi, reach_class, reach_pi,
          payload_json, approvals, rejections, status
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, 0, 'pending')
      `
      )
        .bind(
          id,
          kind,
          createdAt,
          creatorId,
          session.display_name,
          session.avatar_url || null,
          String(body.vehicleId || ''),
          String(body.vehicleName || 'Unknown vehicle'),
          String(body.carClass || 'D'),
          Number(body.pi || 100),
          body.reachClass ? String(body.reachClass) : null,
          body.reachPi ? Number(body.reachPi) : null,
          payloadJson
        )
        .run();

      return json({ ok: true, id }, 201);
    }

    const sharedRoute = path.match(/^\/api\/fh6-data\/shared\/([^/]+)(?:\/(vote))?$/);
    if (sharedRoute) {
      const sharedId = decodeURIComponent(sharedRoute[1]);
      const sharedAction = sharedRoute[2];

      if (request.method === 'GET' && !sharedAction) {
        const session = await authenticate(request, env);
        const query = session
          ? env.DB.prepare(
              `
              SELECT
                id, kind, created_at, creator_id, creator_name, creator_avatar_url,
                vehicle_id, vehicle_name, car_class, pi, reach_class, reach_pi,
                payload_json, approvals, rejections, status,
                (SELECT vote FROM shared_fh6_data_votes WHERE shared_fh6_data_votes.entry_id = shared_fh6_data.id AND shared_fh6_data_votes.user_id = ?2) AS my_vote
              FROM shared_fh6_data
              WHERE id = ?1
            `
            ).bind(sharedId, session.user_id)
          : env.DB.prepare(
              `
              SELECT
                id, kind, created_at, creator_id, creator_name, creator_avatar_url,
                vehicle_id, vehicle_name, car_class, pi, reach_class, reach_pi,
                payload_json, approvals, rejections, status,
                NULL AS my_vote
              FROM shared_fh6_data
              WHERE id = ?1
            `
            ).bind(sharedId);
        const entry = await query.first();

        if (!entry) {
          return json({ ok: false, error: 'Shared FH6 Data not found' }, 404);
        }

        return json({
          ok: true,
          entry: sharedFH6DataSummary(entry, session?.user_id || null, true),
        });
      }

      if (request.method === 'DELETE' && !sharedAction) {
        const session = await authenticate(request, env);
        if (!session) {
          return json({ ok: false, error: 'Discord login required' }, 401);
        }

        const entry = await env.DB.prepare(
          'SELECT id, creator_id FROM shared_fh6_data WHERE id = ?1'
        )
          .bind(sharedId)
          .first();
        if (!entry) {
          return json({ ok: false, error: 'Shared FH6 Data not found' }, 404);
        }

        if (entry.creator_id !== `discord:${session.user_id}`) {
          return json({ ok: false, error: 'Only the creator can delete this FH6 Data entry' }, 403);
        }

        await env.DB.batch([
          env.DB.prepare('DELETE FROM shared_fh6_data_votes WHERE entry_id = ?1').bind(sharedId),
          env.DB.prepare('DELETE FROM shared_fh6_data WHERE id = ?1').bind(sharedId),
        ]);

        return json({ ok: true });
      }

      if (request.method === 'POST' && sharedAction === 'vote') {
        const session = await authenticate(request, env);
        if (!session) {
          return json({ ok: false, error: 'Discord login required' }, 401);
        }

        const body = await readJson(request);
        const nextVote = body.vote === 'reject' ? 'reject' : 'approve';
        const entry = await env.DB.prepare(
          'SELECT id, creator_id, approvals, rejections FROM shared_fh6_data WHERE id = ?1'
        )
          .bind(sharedId)
          .first();

        if (!entry) {
          return json({ ok: false, error: 'Shared FH6 Data not found' }, 404);
        }

        if (entry.creator_id === `discord:${session.user_id}`) {
          return json({ ok: false, error: 'Creators cannot vote on their own FH6 Data' }, 403);
        }

        const existingVote = await env.DB.prepare(
          `
          SELECT vote
          FROM shared_fh6_data_votes
          WHERE entry_id = ?1 AND user_id = ?2
        `
        )
          .bind(sharedId, session.user_id)
          .first();

        if (existingVote?.vote === nextVote) {
          return json({ ok: true, vote: nextVote, changed: false });
        }

        const now = new Date().toISOString();
        let approvals = Number(entry.approvals || 0);
        let rejections = Number(entry.rejections || 0);

        if (existingVote?.vote === 'approve') approvals = Math.max(0, approvals - 1);
        if (existingVote?.vote === 'reject') rejections = Math.max(0, rejections - 1);
        if (nextVote === 'approve') approvals += 1;
        if (nextVote === 'reject') rejections += 1;

        const status = sharedFH6Status(approvals, rejections);

        if (rejections >= 10) {
          await env.DB.batch([
            env.DB.prepare('DELETE FROM shared_fh6_data_votes WHERE entry_id = ?1').bind(sharedId),
            env.DB.prepare('DELETE FROM shared_fh6_data WHERE id = ?1').bind(sharedId),
          ]);

          return json({
            ok: true,
            vote: nextVote,
            changed: true,
            deleted: true,
            status: 'deleted',
          });
        }

        await env.DB.batch([
          env.DB.prepare(
            `
            UPDATE shared_fh6_data
            SET approvals = ?2, rejections = ?3, status = ?4
            WHERE id = ?1
          `
          ).bind(sharedId, approvals, rejections, status),
          existingVote?.vote
            ? env.DB.prepare(
                `
                UPDATE shared_fh6_data_votes
                SET vote = ?3, updated_at = ?4
                WHERE entry_id = ?1 AND user_id = ?2
              `
              ).bind(sharedId, session.user_id, nextVote, now)
            : env.DB.prepare(
                `
                INSERT INTO shared_fh6_data_votes (entry_id, user_id, vote, created_at, updated_at)
                VALUES (?1, ?2, ?3, ?4, ?4)
              `
              ).bind(sharedId, session.user_id, nextVote, now),
        ]);

        return json({ ok: true, vote: nextVote, changed: true, status });
      }

      return json({ ok: false, error: 'Not found' }, 404);
    }

    const tuneRoute = path.match(/^\/api\/tunes\/([^/]+)(?:\/(vote|download))?$/);
    if (!tuneRoute) {
      return json({ ok: false, error: 'Not found' }, 404);
    }

    const id = decodeURIComponent(tuneRoute[1]);
    const action = tuneRoute[2];

    if (request.method === 'PATCH' && !action) {
      const session = await authenticate(request, env);
      if (!session) {
        return json({ ok: false, error: 'Discord login required' }, 401);
      }

      const tune = await env.DB.prepare('SELECT id, creator_id FROM tunes WHERE id = ?1')
        .bind(id)
        .first();
      if (!tune) {
        return json({ ok: false, error: 'Tune not found' }, 404);
      }

      if (tune.creator_id !== `discord:${session.user_id}`) {
        return json({ ok: false, error: 'Only the creator can edit this tune' }, 403);
      }

      const body = await readJson(request);
      const tuneName = String(body.tuneName || body.tune_name || '').trim();
      if (!tuneName) {
        return json({ ok: false, error: 'Tune name is required' }, 400);
      }

      await env.DB.prepare('UPDATE tunes SET tune_name = ?2 WHERE id = ?1')
        .bind(id, tuneName.slice(0, 96))
        .run();
      return json({ ok: true });
    }

    if (request.method === 'DELETE' && !action) {
      const session = await authenticate(request, env);
      if (!session) {
        return json({ ok: false, error: 'Discord login required' }, 401);
      }

      const tune = await env.DB.prepare('SELECT id, creator_id FROM tunes WHERE id = ?1')
        .bind(id)
        .first();
      if (!tune) {
        return json({ ok: false, error: 'Tune not found' }, 404);
      }

      if (tune.creator_id !== `discord:${session.user_id}`) {
        return json({ ok: false, error: 'Only the creator can delete this tune' }, 403);
      }

      await env.DB.batch([
        env.DB.prepare('DELETE FROM tune_votes WHERE tune_id = ?1').bind(id),
        env.DB.prepare('DELETE FROM tunes WHERE id = ?1').bind(id),
      ]);
      return json({ ok: true });
    }

    if (request.method === 'GET' && !action) {
      const session = await authenticate(request, env);
      const query = session
        ? env.DB.prepare(
            `
            SELECT
              id, created_at, creator_id, creator_name, tune_name, vehicle_name, car_class, pi, drivetrain,
              creator_avatar_url,
              surface, tags, tune_meta, tune_json, likes, dislikes, downloads,
              (SELECT vote FROM tune_votes WHERE tune_votes.tune_id = tunes.id AND tune_votes.user_id = ?2) AS my_vote
            FROM tunes
            WHERE id = ?1
          `
          ).bind(id, session.user_id)
        : env.DB.prepare(
            `
            SELECT
              id, created_at, creator_id, creator_name, tune_name, vehicle_name, car_class, pi, drivetrain,
              creator_avatar_url,
              surface, tags, tune_meta, tune_json, likes, dislikes, downloads,
              NULL AS my_vote
            FROM tunes
            WHERE id = ?1
          `
          ).bind(id);
      const tune = await query.first();

      if (!tune) {
        return json({ ok: false, error: 'Tune not found' }, 404);
      }

      const { creator_id, ...publicTune } = tune;
      return json({
        ok: true,
        tune: {
          ...publicTune,
          is_owner: session ? creator_id === `discord:${session.user_id}` : false,
        },
      });
    }

    if (request.method === 'POST' && action === 'download') {
      await env.DB.prepare('UPDATE tunes SET downloads = downloads + 1 WHERE id = ?1')
        .bind(id)
        .run();
      return json({ ok: true });
    }

    if (request.method === 'POST' && action === 'vote') {
      const session = await authenticate(request, env);
      if (!session) {
        return json({ ok: false, error: 'Discord login required' }, 401);
      }

      const body = await readJson(request);
      const nextVote = body.vote === 'dislike' ? 'dislike' : 'like';
      const tune = await env.DB.prepare('SELECT id FROM tunes WHERE id = ?1').bind(id).first();

      if (!tune) {
        return json({ ok: false, error: 'Tune not found' }, 404);
      }

      const existingVote = await env.DB.prepare(
        `
        SELECT vote
        FROM tune_votes
        WHERE tune_id = ?1 AND user_id = ?2
      `
      )
        .bind(id, session.user_id)
        .first();

      if (existingVote?.vote === nextVote) {
        return json({ ok: true, vote: nextVote, changed: false });
      }

      const now = new Date().toISOString();

      if (existingVote?.vote) {
        const decrementColumn = existingVote.vote === 'dislike' ? 'dislikes' : 'likes';
        const incrementColumn = nextVote === 'dislike' ? 'dislikes' : 'likes';

        await env.DB.batch([
          env.DB.prepare(
            `
            UPDATE tunes
            SET
              ${decrementColumn} = CASE WHEN ${decrementColumn} > 0 THEN ${decrementColumn} - 1 ELSE 0 END,
              ${incrementColumn} = ${incrementColumn} + 1
            WHERE id = ?1
          `
          ).bind(id),
          env.DB.prepare(
            `
            UPDATE tune_votes
            SET vote = ?3, updated_at = ?4
            WHERE tune_id = ?1 AND user_id = ?2
          `
          ).bind(id, session.user_id, nextVote, now),
        ]);

        return json({ ok: true, vote: nextVote, changed: true });
      }

      const incrementColumn = nextVote === 'dislike' ? 'dislikes' : 'likes';
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE tunes SET ${incrementColumn} = ${incrementColumn} + 1 WHERE id = ?1`
        ).bind(id),
        env.DB.prepare(
          `
          INSERT INTO tune_votes (tune_id, user_id, vote, created_at, updated_at)
          VALUES (?1, ?2, ?3, ?4, ?4)
        `
        ).bind(id, session.user_id, nextVote, now),
      ]);

      return json({ ok: true, vote: nextVote, changed: true });
    }

    return json({ ok: false, error: 'Not found' }, 404);
  },
};
