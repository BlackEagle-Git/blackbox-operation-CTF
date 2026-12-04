import { getOrCreateUser } from '../../src/db/users.ts';
import {
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const qDevice = req.query?.deviceId;
    const rawDeviceId =
      typeof body.deviceId === 'string'
        ? body.deviceId.trim()
        : typeof qDevice === 'string'
          ? qDevice.trim()
          : '';
    if (!rawDeviceId) {
      return sendJson(res, 400, { error: 'Missing operative deviceId.' });
    }
    const uid = `op_${rawDeviceId.slice(0, 64)}`;

    if (req.method === 'POST') {
      const rawName = typeof body.displayName === 'string' ? body.displayName : 'Operative';
      const gender = body.gender === 'female' ? 'female' : 'male';
      const country = typeof body.country === 'string' ? body.country : 'usa';
      const profile = await getOrCreateUser(uid, '', rawName, gender, country);
      return sendJson(res, 200, { profile });
    }
    const profile = await getOrCreateUser(uid, '');
    return sendJson(res, 200, { profile });
  } catch (error) {
    console.error('Failed to load/save user profile:', error);
    return sendJson(res, 500, { error: 'Failed to sync operative profile.' });
  }
}

