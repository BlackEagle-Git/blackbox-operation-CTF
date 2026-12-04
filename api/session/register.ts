import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../src/server/httpHelpers.ts';
import { extractSignalsFromRequest, registerForSession } from '../../src/server/sessionStore.ts';
import type { CountryCode } from '../../src/game/types.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  }
  try {
    const body = await readJsonBody(req);
    const signals = extractSignalsFromRequest(req, {
      deviceId: typeof body.deviceId === 'string' ? body.deviceId : '',
      hwSig: typeof body.hwSig === 'string' ? body.hwSig : '',
    });

    const result = await registerForSession({
      name: typeof body.name === 'string' ? body.name : '',
      country: (typeof body.country === 'string' ? body.country : 'usa') as CountryCode,
      isAdmin: Boolean(body.isAdmin),
      adminCode: typeof body.adminCode === 'string' ? body.adminCode : '',
      acceptedRules: Boolean(body.acceptedRules),
      signals,
    });

    return sendJson(res, result.statusCode, {
      ok: result.ok,
      error: result.error,
      isAdminVerified: result.isAdminVerified,
      resolvedName: result.resolvedName,
      session: result.session,
    });
  } catch (error) {
    console.error('Session register error:', error);
    return sendJson(res, 500, { ok: false, error: 'Unable to register operative session.' });
  }
}
