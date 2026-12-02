import { getTopHighScores } from '../src/db/users.ts';
import { sendJson, type ApiRequest, type ApiResponse } from '../src/server/httpHelpers.ts';

export default async function handler(_req: ApiRequest, res: ApiResponse) {
  try {
    const scores = await getTopHighScores(15);
    return sendJson(res, 200, { scores });
  } catch (error) {
    console.error('Error loading high scores:', error);
    return sendJson(res, 500, { error: 'Unable to load high scores.' });
  }
}
