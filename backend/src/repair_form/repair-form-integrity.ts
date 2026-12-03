import { createHash } from 'crypto';

/**
 * Tamper evidence for repair forms. Every frozen version stores a SHA-256 fingerprint computed over its
 * number, event, actor, time, snapshot AND the previous version's fingerprint. Changing, removing or
 * reordering any version therefore breaks the chain, which `verifyChain` detects on every read.
 */

/** JSON with object keys sorted at every level (and Dates as ISO strings), so equal data hashes equally. */
export function canonicalJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`;
}

/** SHA-256 of a string (UTF-8) or bytes, as 64 lowercase hex characters. */
export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** The fields a version fingerprint covers. */
export interface VersionHashInput {
  versionNo: number;
  event: string;
  actorId: string | null;
  createdAt: Date;
  snapshot: string;
  prevHash: string | null;
}

/** Fingerprint of one version. */
export function computeVersionHash(input: VersionHashInput): string {
  return sha256Hex(
    canonicalJson({
      versionNo: input.versionNo,
      event: input.event,
      actorId: input.actorId ?? null,
      createdAt: new Date(input.createdAt),
      snapshot: input.snapshot,
      prevHash: input.prevHash ?? null,
    }),
  );
}

/** A stored version as far as verification needs it. */
export interface VersionLike {
  versionNo: number;
  event: string;
  actorRef: string | null;
  createdAt: Date;
  snapshot: string;
  prevHash: string | null;
  contentHash: string;
}

/**
 * 'OK' when versions are numbered 1..N without gaps, each links to the previous fingerprint (the first to
 * none) and every stored fingerprint matches a fresh computation; otherwise 'BROKEN'.
 */
export function verifyChain(versions: VersionLike[]): 'OK' | 'BROKEN' {
  if (!versions.length) return 'BROKEN';
  const sorted = [...versions].sort((a, b) => a.versionNo - b.versionNo);
  let prev: string | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const version = sorted[i];
    if (version.versionNo !== i + 1) return 'BROKEN';
    if ((version.prevHash ?? null) !== prev) return 'BROKEN';
    const expected = computeVersionHash({
      versionNo: version.versionNo,
      event: version.event,
      actorId: version.actorRef,
      createdAt: version.createdAt,
      snapshot: version.snapshot,
      prevHash: version.prevHash,
    });
    if (expected !== version.contentHash) return 'BROKEN';
    prev = version.contentHash;
  }
  return 'OK';
}
