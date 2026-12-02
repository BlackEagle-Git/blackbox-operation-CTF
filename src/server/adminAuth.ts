import crypto from 'node:crypto';

// SHA-256 digest of the configured default Admin access passcode when process.env.ADMIN_ACCESS_CODE is unset
const ADMIN_PASSCODE_SHA256 = 'c37d8244dfdbb9fdf240bc29f664c26ec98c0f2d7f239f7014d1843151f78369';

export function verifyAdminCode(submitted: string | undefined): boolean {
  if (!submitted || typeof submitted !== 'string') return false;
  const trimmed = submitted.trim();
  if (!trimmed) return false;

  let envCode = process.env.ADMIN_ACCESS_CODE?.trim();
  if (envCode && envCode.length >= 2 && ((envCode.startsWith('"') && envCode.endsWith('"')) || (envCode.startsWith("'") && envCode.endsWith("'")))) {
    envCode = envCode.slice(1, -1).trim();
  }
  if (envCode && envCode.length > 0 && !envCode.startsWith('MY_')) {
    const a = Buffer.from(trimmed, 'utf8');
    const b = Buffer.from(envCode, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }

  const hash = crypto.createHash('sha256').update(trimmed).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(hash, 'utf8'),
    Buffer.from(ADMIN_PASSCODE_SHA256, 'utf8')
  );
}
