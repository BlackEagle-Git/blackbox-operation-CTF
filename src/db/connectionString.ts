export interface ParsedPostgresConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl: false | { rejectUnauthorized: boolean };
}

let warnedInvalidUrl = false;

export function normalizePostgresUrlCandidate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim();
  if (!cleaned) return undefined;

  // Strip optional surrounding single/double quotes (common when copied into env panels)
  while (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (!cleaned || /^MY_[A-Z0-9_]+$/i.test(cleaned) || /^<.*>$/.test(cleaned)) {
    return undefined;
  }

  // Handle pasted commands like: psql 'postgresql://...' or SUPABASE_DB_URL=postgresql://...
  const embeddedMatch = /(?:postgres(?:ql)?:\/\/[^\s'"]+)/i.exec(cleaned);
  if (embeddedMatch) {
    return embeddedMatch[0];
  }

  return cleaned;
}

export function getSupabaseConnectionUrl(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  const candidates = [env.SUPABASE_DB_URL, env.DATABASE_URL];
  for (const raw of candidates) {
    const normalized = normalizePostgresUrlCandidate(raw);
    if (!normalized) continue;
    try {
      parsePostgresConnectionUrl(normalized);
      return normalized;
    } catch (err) {
      if (!warnedInvalidUrl) {
        warnedInvalidUrl = true;
        console.warn(
          'Ignoring invalid PostgreSQL connection URL in environment; using fallback storage:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }
  return undefined;
}

/**
 * Parses a PostgreSQL / Supabase connection URI while safely handling:
 * - Unencoded special characters inside passwords (such as '/', '@', '*')
 * - Optional template brackets around passwords (e.g. 'postgresql://postgres:[pass]@host:5432/postgres')
 */
export function parsePostgresConnectionUrl(rawUrl: string): ParsedPostgresConfig {
  const trimmed = normalizePostgresUrlCandidate(rawUrl) ?? rawUrl.trim();
  const schemeMatch = /^postgres(?:ql)?:\/\//i.exec(trimmed);
  if (!schemeMatch) {
    throw new Error('Invalid PostgreSQL connection URL scheme.');
  }

  const withoutScheme = trimmed.slice(schemeMatch[0].length);
  const atIndex = withoutScheme.lastIndexOf('@');
  if (atIndex === -1) {
    throw new Error('PostgreSQL connection URL is missing host separator "@".');
  }

  const credentialsPart = withoutScheme.slice(0, atIndex);
  const locationPart = withoutScheme.slice(atIndex + 1);

  const colonIdx = credentialsPart.indexOf(':');
  const rawUser = colonIdx >= 0 ? credentialsPart.slice(0, colonIdx) : credentialsPart;
  let rawPass = colonIdx >= 0 ? credentialsPart.slice(colonIdx + 1) : '';
  if (rawPass.startsWith('[') && rawPass.endsWith(']') && rawPass.length >= 2) {
    rawPass = rawPass.slice(1, -1);
  }

  const decodeSafe = (val: string) => {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  const user = decodeSafe(rawUser) || 'postgres';
  const password = decodeSafe(rawPass);

  const [hostPathPart, queryPart = ''] = locationPart.split('?');
  const slashIdx = hostPathPart.indexOf('/');
  const hostPortPart = slashIdx >= 0 ? hostPathPart.slice(0, slashIdx) : hostPathPart;
  const dbName = (slashIdx >= 0 ? hostPathPart.slice(slashIdx + 1) : '') || 'postgres';

  const lastColon = hostPortPart.lastIndexOf(':');
  const host = lastColon >= 0 ? hostPortPart.slice(0, lastColon) : hostPortPart;
  const port = lastColon >= 0 ? Number(hostPortPart.slice(lastColon + 1)) || 5432 : 5432;

  if (!host) {
    throw new Error('PostgreSQL connection URL is missing database host.');
  }

  const isLocal = host === 'localhost' || host === '127.0.0.1' || host.startsWith('/');
  const sslDisabled = /(?:^|&)sslmode=disable(?:&|$)/i.test(queryPart);

  return {
    host,
    port,
    user,
    password,
    database: decodeSafe(dbName),
    ssl: isLocal || sslDisabled ? false : { rejectUnauthorized: false },
  };
}
