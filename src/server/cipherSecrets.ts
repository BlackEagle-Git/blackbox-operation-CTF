import crypto from 'node:crypto';

export const BLACKBOX_SECRET_KEYS: Record<number, string> = {
  1: 'BBX01{TWO_TIME_PAD_BROKEN}',
  2: 'BBX02{LCG_STATE_LEAKED_91}',
  3: 'BBX03{SMALL_PRIMES_FACTOR}',
  4: 'BBX04{FERMAT_CLOSE_PQ_77}',
  5: 'BBX05{CUBE_ROOT_NO_PAD}',
  6: 'BBX06{COMMON_MOD_BEZOUT}',
  7: 'BBX07{SINGLE_BYTE_XOR_5A}',
  8: 'BBX08{REPEAT_4BYTE_CRIB}',
  9: 'BBX09{WEAK_SEED_PRG_1337}',
  10: 'BBX10{PRIME_SQUARE_ROOT}',
  11: 'BBX11{AFFINE_MOD26_CRACK}',
  12: 'BBX12{TINY_DH_DISCRETE}',
  13: 'BBX13{ECB_BLOCK_REPEATS}',
  14: 'BBX14{CBC_IV_XOR_LEAKED}',
  15: 'BBX15{SHARED_PRIME_GCD}',
  16: 'BBX16{VIGENERE_KEY_CRACK}',
  17: 'BBX17{TINY_PRIVATE_D_RSA}',
  18: 'BBX18{CTR_NONCE_REUSED}',
  19: 'BBX19{LINEAR_MOD256_INV}',
  20: 'BBX20{HASTAD_CRT_CUBE_E3}',
};

export function verifyBlackboxSecretKey(boxId: number, candidate: string): boolean {
  const expected = BLACKBOX_SECRET_KEYS[boxId];
  if (!expected) return false;
  const normalized = candidate.trim();
  if (normalized.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(normalized, 'utf8'), Buffer.from(expected, 'utf8'));
}
