import { verifyBlackboxSecretKey } from '../../src/server/cipherSecrets.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { valid: false, error: 'Method not allowed.' });
  }
  const body = await readJsonBody(req);
  const boxId = Number(body.boxId);
  const key = typeof body.key === 'string' ? body.key : '';
  if (!Number.isInteger(boxId) || boxId < 1 || boxId > 20) {
    return sendJson(res, 400, { valid: false, error: 'Invalid Blackbox ID.' });
  }
  const valid = verifyBlackboxSecretKey(boxId, key);
  return sendJson(res, 200, { valid, boxId });
}
