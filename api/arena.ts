import { syncArenaState } from '../src/server/arenaStore.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../src/server/httpHelpers.ts';
import type { NetworkPlayer } from '../src/game/types.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  }
  try {
    const body = await readJsonBody(req);
    const result = await syncArenaState({
      player: (body.player as NetworkPlayer | null | undefined) ?? null,
      since: typeof body.since === 'number' ? body.since : undefined,
      events: Array.isArray(body.events)
        ? (body.events as Array<{
            id: string;
            kind: string;
            senderId: string;
            payload: Record<string, unknown>;
          }>)
        : undefined,
    });
    return sendJson(res, 200, { ok: true, ...result });
  } catch (error) {
    console.warn('Arena sync error:', error);
    return sendJson(res, 200, { ok: true, serverTime: Date.now(), players: [], events: [] });
  }
}
