import type { NodeApis } from '../node';

export function base64Url(bytes: Buffer): string {
  return bytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 32 random bytes, base64url: 43 characters, the shortest verifier RFC 7636 allows, with 256 bits of entropy.
export function randomToken(node: Pick<NodeApis, 'crypto'>): string {
  return base64Url(node.crypto.randomBytes(32));
}

export function codeChallenge(node: Pick<NodeApis, 'crypto'>, verifier: string): string {
  return base64Url(node.crypto.createHash('sha256').update(verifier, 'ascii').digest());
}
