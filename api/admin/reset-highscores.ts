import { clearHighScores } from '../../src/db/users.ts';
import { verifyAdminCode } from '../../src/server/adminAuth.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  }
  const body = await readJsonBody(req);
  const code = typeof body.code === 'string' ? body.code : '';
  if (!verifyAdminCode(code)) {
    return sendJson(res, 403, { ok: false, error: 'Invalid Admin access code.' });
  }
  try {
    await clearHighScores();
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Error resetting Hall of Operatives:', error);
    return sendJson(res, 500, { ok: false, error: 'Unable to reset database.' });
  }
}
