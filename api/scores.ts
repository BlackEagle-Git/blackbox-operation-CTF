import { recordMatchScore } from '../src/db/users.ts';
import {
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../src/server/httpHelpers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const body = await readJsonBody(req);
    const rawDeviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const uid = rawDeviceId ? `op_${rawDeviceId.slice(0, 64)}` : null;
    const playerName = typeof body.playerName === 'string' ? body.playerName : 'Operative';
    const country = typeof body.country === 'string' ? body.country : 'usa';
    const score = Number(body.score) || 0;
    const kills = Number(body.kills) || 0;
    const cardsCollected = Number(body.cardsCollected) || 0;
    const isWinner = Boolean(body.isWinner);

    const saved = await recordMatchScore({
      uid,
      email: '',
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

