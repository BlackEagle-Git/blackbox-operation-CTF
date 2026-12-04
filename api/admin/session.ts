import { verifyAdminCode } from '../../src/server/adminAuth.ts';
import { syncArenaState } from '../../src/server/arenaStore.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../src/server/httpHelpers.ts';
import { adminCreateSession, adminEndSession } from '../../src/server/sessionStore.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  }
  try {
    const body = await readJsonBody(req);
    const code = typeof body.code === 'string' ? body.code : '';
    if (!verifyAdminCode(code)) {
      return sendJson(res, 403, { ok: false, error: 'Invalid Admin access code.' });
    }

    const action = body.action === 'end' ? 'end' : 'start';
    const session = action === 'end' ? await adminEndSession() : await adminCreateSession();

    await syncArenaState({
      events: [
        {
          id: `admin_sess_${action}_${Date.now()}`,
          kind: 'admin_session',
          senderId: 'admin',
          payload: { action, sessionId: session.sessionId },
        },
      ],
    });

    return sendJson(res, 200, { ok: true, session });
  } catch (error) {
    console.error('Admin session control error:', error);
    return sendJson(res, 500, { ok: false, error: 'Unable to update match session.' });
  }
}
