import { ensureSchema, isSqlConfigured } from '../src/db/index.ts';
import { sendJson, type ApiRequest, type ApiResponse } from '../src/server/httpHelpers.ts';

export default async function handler(_req: ApiRequest, res: ApiResponse) {
  await ensureSchema().catch(() => {});
  sendJson(res, 200, {
    ok: true,
    database: isSqlConfigured() ? 'supabase' : 'memory-fallback',
  });
}
