import { syncArenaState } from '../src/server/arenaStore.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../src/server/httpHelpers.ts';
import { extractSignalsFromRequest, getSessionStatus, markParticipantDead } from '../src/server/sessionStore.ts';
import type { CountryCode, NetworkCompanion, NetworkPlayer } from '../src/game/types.ts';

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

    if (body.deadReport && typeof body.deadReport === 'object') {
      const dr = body.deadReport as Record<string, unknown>;
      const respawnMs = Math.max(1000, Number(dr.respawnMs) || 60000);
      const respawnMessage = typeof dr.respawnMessage === 'string' ? dr.respawnMessage : '';
      const playerObj = body.player as NetworkPlayer | null | undefined;
      if (!playerObj?.isAdmin) {
        await markParticipantDead(
          signals,
          respawnMs,
          respawnMessage,
          typeof dr.playerName === 'string' ? dr.playerName : playerObj?.name,
          (typeof dr.country === 'string' ? dr.country : playerObj?.country) as CountryCode | undefined
        );
      }
    }

    const [result, session] = await Promise.all([
      syncArenaState({
        player: (body.player as NetworkPlayer | null | undefined) ?? null,
        companion: (body.companion as NetworkCompanion | null | undefined) ?? null,
        since: typeof body.since === 'number' ? body.since : undefined,
        events: Array.isArray(body.events)
          ? (body.events as Array<{
              id: string;
              kind: string;
              senderId: string;
              payload: Record<string, unknown>;
            }>)
          : undefined,
      }),
      getSessionStatus(signals),
    ]);

    return sendJson(res, 200, { ok: true, ...result, session });
  } catch (error) {
    console.warn('Arena sync error:', error);
    return sendJson(res, 200, { ok: true, serverTime: Date.now(), players: [], companions: [], mines: [], events: [] });
  }
}
