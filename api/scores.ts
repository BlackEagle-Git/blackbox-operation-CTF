import { recordMatchScore } from '../src/db/users.ts';
import {
  readJsonBody,
  sendJson,
  verifyRequestFirebaseUser,
  type ApiRequest,
  type ApiResponse,
} from '../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  const user = await verifyRequestFirebaseUser(req);
  if (!user) {
    return sendJson(res, 401, { error: 'Unauthorized: Invalid or missing token.' });
  }
  try {
    const body = await readJsonBody(req);
    const playerName = typeof body.playerName === 'string' ? body.playerName : 'Operative';
    const country = typeof body.country === 'string' ? body.country : 'usa';
    const score = Number(body.score) || 0;
    const kills = Number(body.kills) || 0;
    const cardsCollected = Number(body.cardsCollected) || 0;
    const isWinner = Boolean(body.isWinner);

    const saved = await recordMatchScore({
      uid: user.uid,
      email: user.email || '',
      playerName,
      country,
      score,
      kills,
      cardsCollected,
      isWinner,
    });
    return sendJson(res, 200, { saved });
  } catch (error) {
    console.error('Failed to save match score:', error);
    return sendJson(res, 500, { error: 'Failed to save score.' });
  }
}
