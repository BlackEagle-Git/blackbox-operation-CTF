import { verifyAdminCode } from '../../src/server/adminAuth.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { valid: false, error: 'Method not allowed.' });
  }
  const body = await readJsonBody(req);
  const code = typeof body.code === 'string' ? body.code : '';
  if (verifyAdminCode(code)) {
    return sendJson(res, 200, { valid: true });
  }
  return sendJson(res, 403, { valid: false, error: 'Invalid Admin access code.' });
}
