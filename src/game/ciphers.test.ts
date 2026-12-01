import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { BLACKBOX_CHALLENGES } from './cipherChallenges.ts';
import { verifyBlackboxSecretKey } from '../server/cipherSecrets.ts';

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let res = 1n;
  base = ((base % mod) + mod) % mod;
  while (exp > 0n) {
    if (exp & 1n) res = (res * base) % mod;
    base = (base * base) % mod;
    exp >>= 1n;
  }
  return res;
}

function egcd(a: bigint, b: bigint): [bigint, bigint, bigint] {
  if (b === 0n) return [a, 1n, 0n];
  const [g, x, y] = egcd(b, a % b);
  return [g, y, x - (a / b) * y];
}

function modInv(a: bigint, m: bigint): bigint {
  const [g, x] = egcd(((a % m) + m) % m, m);
  if (g !== 1n) throw new Error('No inverse');
  return ((x % m) + m) % m;
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

function icbrt(n: bigint): bigint {
  let lo = 0n;
  let hi = 1n;
  while (hi ** 3n <= n) hi <<= 1n;
  while (lo + 1n < hi) {
    const mid = (lo + hi) >> 1n;
    if (mid ** 3n <= n) lo = mid;
    else hi = mid;
  }
  return lo;
}

function bigIntToUtf8(b: bigint): string {
  let h = b.toString(16);
  if (h.length % 2) h = '0' + h;
  return Buffer.from(h, 'hex').toString('utf8');
}

function parseParams(payload: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of payload.split('\n')) {
    const m = line.match(/^([a-zA-Z0-9_]+)\s*=\s*(.+)$/);
    if (m) map[m[1]] = m[2].replace(/^"|"$/g, '').split('  (')[0].trim();
  }
  return map;
}

test('all 20 blackboxes exist and are mathematically solvable from their public payloads', () => {
  assert.equal(BLACKBOX_CHALLENGES.length, 20);

  // 1: OTP two-time pad
  {
    const p = parseParams(BLACKBOX_CHALLENGES[0].payload);
    const m1 = Buffer.from(p.known_plaintext, 'utf8');
    const c1 = Buffer.from(p.c1_hex, 'hex');
    const c2 = Buffer.from(p.c2_hex, 'hex');
    const key = Buffer.from(m1.map((v, i) => v ^ c1[i]));
    const pt = Buffer.from(c2.map((v, i) => v ^ key[i])).toString('utf8');
    assert.equal(verifyBlackboxSecretKey(1, pt), true);
  }

  // 2: LCG PRG state recovery
  {
    const ct = Buffer.from(parseParams(BLACKBOX_CHALLENGES[1].payload).ct_hex, 'hex');
    const prefix = Buffer.from('BBX02{', 'utf8');
    const b0 = ct[0] ^ prefix[0];
    const b1 = ct[1] ^ prefix[1];
    let recovered = '';
    for (let lo = 0; lo < 256; lo++) {
      let s = (b0 << 8) | lo;
      const next = (25173 * s + 13849) % 65536;
      if (((next >> 8) & 0xff) === b1) {
        // Test full decrypt
        let cur = s;
        const out = [ct[0] ^ ((cur >> 8) & 0xff)];
        for (let i = 1; i < ct.length; i++) {
          cur = (25173 * cur + 13849) % 65536;
          out.push(ct[i] ^ ((cur >> 8) & 0xff));
        }
        const cand = Buffer.from(out).toString('utf8');
        if (cand.startsWith('BBX02{') && cand.endsWith('}')) {
          recovered = cand;
          break;
        }
      }
    }
    assert.equal(verifyBlackboxSecretKey(2, recovered), true);
  }

  // 3: RSA small prime factor
  {
    const p = parseParams(BLACKBOX_CHALLENGES[2].payload);
    const n = BigInt(p.n), e = BigInt(p.e), c = BigInt(p.c);
    let fac = 0n;
    for (let d = 3n; d < 200000n; d += 2n) {
      if (n % d === 0n) { fac = d; break; }
    }
    const q = n / fac;
    const d = modInv(e, (fac - 1n) * (q - 1n));
    assert.equal(verifyBlackboxSecretKey(3, bigIntToUtf8(modPow(c, d, n))), true);
  }

  // 4: RSA Fermat close primes
  {
    const p = parseParams(BLACKBOX_CHALLENGES[3].payload);
    const n = BigInt(p.n), e = BigInt(p.e), c = BigInt(p.c);
    let a = isqrt(n);
    if (a * a < n) a += 1n;
    while (true) {
      const b2 = a * a - n;
      const b = isqrt(b2);
      if (b * b === b2) {
        const p1 = a - b, q1 = a + b;
        const d = modInv(e, (p1 - 1n) * (q1 - 1n));
        assert.equal(verifyBlackboxSecretKey(4, bigIntToUtf8(modPow(c, d, n))), true);
        break;
      }
      a += 1n;
    }
  }

  // 5: RSA e=3 cube root
  {
    const p = parseParams(BLACKBOX_CHALLENGES[4].payload);
    const c = BigInt(p.c);
    assert.equal(verifyBlackboxSecretKey(5, bigIntToUtf8(icbrt(c))), true);
  }

  // 6: RSA Common Modulus
  {
    const p = parseParams(BLACKBOX_CHALLENGES[5].payload);
    const n = BigInt(p.n), e1 = BigInt(p.e1), c1 = BigInt(p.c1), e2 = BigInt(p.e2), c2 = BigInt(p.c2);
    const [, s1, s2] = egcd(e1, e2);
    const part1 = s1 < 0n ? modPow(modInv(c1, n), -s1, n) : modPow(c1, s1, n);
    const part2 = s2 < 0n ? modPow(modInv(c2, n), -s2, n) : modPow(c2, s2, n);
    const m = (part1 * part2) % n;
    assert.equal(verifyBlackboxSecretKey(6, bigIntToUtf8(m)), true);
  }

  // 7: Single-byte XOR
  {
    const ct = Buffer.from(parseParams(BLACKBOX_CHALLENGES[6].payload).ct_hex, 'hex');
    let found = '';
    for (let k = 0; k < 256; k++) {
      const s = Buffer.from(ct.map((b) => b ^ k)).toString('utf8');
      if (s.startsWith('BBX07{')) { found = s; break; }
    }
    assert.equal(verifyBlackboxSecretKey(7, found), true);
  }

  // 8: 4-byte repeating XOR
  {
    const ct = Buffer.from(parseParams(BLACKBOX_CHALLENGES[7].payload).ct_hex, 'hex');
    const crib = Buffer.from('BBX08{', 'utf8');
    const key = [0, 1, 2, 3].map((i) => ct[i] ^ crib[i]);
    const pt = Buffer.from(ct.map((b, i) => b ^ key[i % 4])).toString('utf8');
    assert.equal(verifyBlackboxSecretKey(8, pt), true);
  }

  // 9: 16-bit seed PRG
  {
    const ct = Buffer.from(parseParams(BLACKBOX_CHALLENGES[8].payload).ct_hex, 'hex');
    const crib = Buffer.from('BBX09{', 'utf8');
    let pt = '';
    for (let seed = 0; seed < 65536; seed++) {
      let x = seed;
      let ok = true;
      for (let i = 0; i < crib.length; i++) {
        x = (x * 75 + 74) % 65537;
        if ((ct[i] ^ (x & 0xff)) !== crib[i]) { ok = false; break; }
      }
      if (ok) {
        x = seed;
        const out = [];
        for (let i = 0; i < ct.length; i++) {
          x = (x * 75 + 74) % 65537;
          out.push(ct[i] ^ (x & 0xff));
        }
        pt = Buffer.from(out).toString('utf8');
        break;
      }
    }
    assert.equal(verifyBlackboxSecretKey(9, pt), true);
  }

  // 10: RSA prime square n = p^2
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[9].payload);
    const n = BigInt(pm.n), e = BigInt(pm.e), c = BigInt(pm.c);
    const p = isqrt(n);
    const phi = p * (p - 1n);
    const d = modInv(e, phi);
    assert.equal(verifyBlackboxSecretKey(10, bigIntToUtf8(modPow(c, d, n))), true);
  }

  // 11: Affine cipher
  {
    const ct = parseParams(BLACKBOX_CHALLENGES[10].payload).ct;
    const invA = 15; // 7 * 15 = 105 === 1 mod 26
    const pt = ct.replace(/[A-Z]/g, (ch) => {
      const y = ch.charCodeAt(0) - 65;
      return String.fromCharCode((((invA * (y - 11)) % 26 + 26) % 26) + 65);
    });
    assert.equal(verifyBlackboxSecretKey(11, pt), true);
  }

  // 12: Tiny DH discrete log
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[11].payload);
    const p = BigInt(pm.p), g = BigInt(pm.g), A = BigInt(pm.A), B = BigInt(pm.B);
    const ct = Buffer.from(pm.ct_hex, 'hex');
    let cur = 1n, a = 0n;
    for (let i = 0n; i < p; i++) {
      if (cur === A) { a = i; break; }
      cur = (cur * g) % p;
    }
    const S = modPow(B, a, p);
    const key = crypto.createHash('sha256').update(S.toString()).digest();
    const pt = Buffer.from(ct.map((v, i) => v ^ key[i])).toString('utf8');
    assert.equal(verifyBlackboxSecretKey(12, pt), true);
  }

  // 13: ECB block table
  {
    const payload = BLACKBOX_CHALLENGES[12].payload;
    const blocksMatch = payload.match(/ct_blocks = \[([^\]]+)\]/);
    assert.ok(blocksMatch);
    const ctBlocks = blocksMatch[1].split(',').map((s) => s.trim());
    const table: Record<string, string> = {};
    for (const line of payload.split('\n')) {
      const m = line.match(/^(.{4}) -> ([0-9a-f]{8})$/);
      if (m) table[m[2]] = m[1];
    }
    const pt = ctBlocks.map((b) => table[b]).join('');
    assert.equal(verifyBlackboxSecretKey(13, pt), true);
  }

  // 14: CBC IV XOR linear
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[13].payload);
    const iv = Buffer.from(pm.iv_hex, 'hex');
    const ct = Buffer.from(pm.ct_hex, 'hex');
    const p0 = Buffer.from(pm.known_prefix_8B, 'utf8');
    const c0 = ct.subarray(0, 8);
    const key = Buffer.from(c0.map((v, i) => v ^ p0[i] ^ iv[i]));
    let prev = iv;
    const out: Buffer[] = [];
    for (let off = 0; off < ct.length; off += 8) {
      const ci = ct.subarray(off, off + 8);
      const pi = Buffer.from(ci.map((v, i) => v ^ key[i] ^ prev[i]));
      out.push(pi);
      prev = ci;
    }
    assert.equal(verifyBlackboxSecretKey(14, Buffer.concat(out).toString('utf8')), true);
  }

  // 15: Shared Prime Batch GCD
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[14].payload);
    const n1 = BigInt(pm.n1), n2 = BigInt(pm.n2), e = BigInt(pm.e), c1 = BigInt(pm.c1);
    const [p] = egcd(n1, n2);
    const q1 = n1 / p;
    const d = modInv(e, (p - 1n) * (q1 - 1n));
    assert.equal(verifyBlackboxSecretKey(15, bigIntToUtf8(modPow(c1, d, n1))), true);
  }

  // 16: Vigenere key recovery
  {
    const ct = parseParams(BLACKBOX_CHALLENGES[15].payload).ct;
    const ctLetters = ct.replace(/[^A-Z]/g, '');
    const crib = 'BBXVIG';
    const keyShifts = Array.from({ length: 6 }, (_, i) => (ctLetters.charCodeAt(i) - crib.charCodeAt(i) + 26) % 26);
    let ki = 0;
    const pt = ct.replace(/[A-Z]/g, (ch) => {
      const k = keyShifts[ki++ % 6];
      return String.fromCharCode(((ch.charCodeAt(0) - 65 - k + 26) % 26) + 65);
    });
    assert.equal(verifyBlackboxSecretKey(16, pt), true);
  }

  // 17: RSA tiny d
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[16].payload);
    const n = BigInt(pm.n), c = BigInt(pm.c);
    let pt = '';
    for (let d = 1n; d < 20n; d++) {
      const cand = bigIntToUtf8(modPow(c, d, n));
      if (cand.startsWith('BBX17{')) { pt = cand; break; }
    }
    assert.equal(verifyBlackboxSecretKey(17, pt), true);
  }

  // 18: CTR nonce reuse
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[17].payload);
    const m1 = Buffer.from(pm.known_msg1, 'utf8');
    const c1 = Buffer.from(pm.c1_hex, 'hex');
    const c2 = Buffer.from(pm.c2_hex, 'hex');
    const pt = Buffer.from(c2.map((v, i) => v ^ c1[i] ^ m1[i])).toString('utf8');
    assert.equal(verifyBlackboxSecretKey(18, pt), true);
  }

  // 19: Linear mod 256
  {
    const ct = Buffer.from(parseParams(BLACKBOX_CHALLENGES[18].payload).ct_hex, 'hex');
    const inv = Number(modInv(131n, 256n));
    const pt = Buffer.from(ct.map((b) => ((b - 17 + 256) * inv) % 256)).toString('utf8');
    assert.equal(verifyBlackboxSecretKey(19, pt), true);
  }

  // 20: Hastad Broadcast CRT e=3
  {
    const pm = parseParams(BLACKBOX_CHALLENGES[19].payload);
    const n1 = BigInt(pm.n1), c1 = BigInt(pm.c1);
    const n2 = BigInt(pm.n2), c2 = BigInt(pm.c2);
    const n3 = BigInt(pm.n3), c3 = BigInt(pm.c3);
    const N = n1 * n2 * n3;
    const N1 = n2 * n3, N2 = n1 * n3, N3 = n1 * n2;
    const x =
      (c1 * N1 * modInv(N1, n1) + c2 * N2 * modInv(N2, n2) + c3 * N3 * modInv(N3, n3)) % N;
    assert.equal(verifyBlackboxSecretKey(20, bigIntToUtf8(icbrt(x))), true);
  }
});
