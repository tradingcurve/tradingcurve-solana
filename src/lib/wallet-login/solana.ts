import { createPublicKey, verify } from 'node:crypto';

/**
 * Sign in with a Solana wallet (Phantom, Solflare, Backpack): checks that the wallet signed our
 * one time message. A Solana address is the wallet's ed25519 public key written in base58, so
 * the check needs no library: Node verifies ed25519 itself.
 */
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

export function base58Decode(s: string): Uint8Array | null {
  if (!s) return null;
  const bytes: number[] = [0];
  for (const ch of s) {
    const v = MAP.get(ch);
    if (v === undefined) return null;
    let carry = v;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const ch of s) {
    if (ch !== '1') break;
    bytes.push(0);
  }
  return Uint8Array.from(bytes.reverse());
}

/** A Solana wallet address: base58 of a 32 byte key. */
export function isSolanaWallet(address: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  return base58Decode(address)?.length === 32;
}

/** True when `signatureB64` is the wallet's ed25519 signature of `message` (UTF-8). */
export function verifySolanaSignature(address: string, message: string, signatureB64: string): boolean {
  try {
    const pub = base58Decode(address);
    const sig = Buffer.from(signatureB64, 'base64');
    if (!pub || pub.length !== 32 || sig.length !== 64) return false;
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(pub).toString('base64url') }, format: 'jwk' });
    return verify(null, Buffer.from(message, 'utf8'), key, sig);
  } catch {
    return false;
  }
}
