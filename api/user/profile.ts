import { getOrCreateUser } from '../../src/db/users.ts';
import {
  readJsonBody,
  sendJson,
  verifyRequestFirebaseUser,
  type ApiRequest,
  type ApiResponse,
} from '../../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const user = await verifyRequestFirebaseUser(req);
  if (!user) {
    return sendJson(res, 401, { error: 'Unauthorized: Invalid or missing token.' });
  }

  try {
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const rawName = typeof body.displayName === 'string' ? body.displayName : 'Operative';
      const gender = body.gender === 'female' ? 'female' : 'male';
      const country = typeof body.country === 'string' ? body.country : 'usa';
      const profile = await getOrCreateUser(user.uid, user.email || '', rawName, gender, country);
      return sendJson(res, 200, { profile });
    }
    const profile = await getOrCreateUser(user.uid, user.email || '');
    return sendJson(res, 200, { profile });
  } catch (error) {
    console.error('Failed to load/save user profile:', error);
    return sendJson(res, 500, { error: 'Failed to sync operative profile.' });
  }
}
