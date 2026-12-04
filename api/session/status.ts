import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../src/server/httpHelpers.ts';
import { extractSignalsFromRequest, getSessionStatus } from '../../src/server/sessionStore.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const deviceId =
      typeof body.deviceId === 'string'
        ? body.deviceId
        : typeof req.query?.deviceId === 'string'
          ? req.query.deviceId
          : '';
    const hwSig =
      typeof body.hwSig === 'string'
        ? body.hwSig
        : typeof req.query?.hwSig === 'string'
          ? req.query.hwSig
          : '';

    const signals = extractSignalsFromRequest(req, { deviceId, hwSig });
    const session = await getSessionStatus(signals);
    return sendJson(res, 200, { ok: true, session });
  } catch (error) {
    console.error('Session status error:', error);
    return sendJson(res, 500, { ok: false, error: 'Unable to check match session.' });
  }
}
