import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';

/** One cached value and the time (epoch ms) after which it is stale. */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Very small in-memory cache with per-entry expiry (lives in one server process, lost on restart).
 * Keys are plain strings; related keys share a prefix so they can be cleared together (delByPrefix).
 * Set APP_CACHE_ENABLED=false to turn caching off.
 */
@Injectable()
export class AppCacheService {
  // key -> cached entry.
  private readonly store = new Map<string, CacheEntry<unknown>>();
  // Master switch from the environment (on unless APP_CACHE_ENABLED is "false").
  private readonly enabled = process.env.APP_CACHE_ENABLED !== 'false';

  /** Returns the cached value, or undefined when missing/expired/disabled (expired entries are removed). */
  get<T>(key: string): T | undefined {
    if (!this.enabled) return undefined;

    const entry = this.store.get(key);
    if (!entry) return undefined;

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return entry.value as T;
  }

  /**
   * Stores a value for `ttlSeconds` seconds and returns it. First removes expired entries, and when the
   * cache already holds 500 entries it evicts the oldest one, so memory stays bounded.
   */
  set<T>(key: string, value: T, ttlSeconds: number): T {
    if (!this.enabled || ttlSeconds <= 0) return value;
    // Current time, used to find expired entries.
    const now = Date.now();
    for (const [existingKey, entry] of this.store) {
      if (entry.expiresAt <= now) this.store.delete(existingKey);
    }
    if (this.store.size >= 500 && !this.store.has(key)) {
      this.store.delete(this.store.keys().next().value!);
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });

    return value;
  }

  /** Removes one cache entry. */
  del(key: string) {
    this.store.delete(key);
  }

  /** Removes every entry whose key starts with `prefix` (used to invalidate a group of caches). */
  delByPrefix(prefix: string) {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  /**
   * "Get or compute": returns the cached value if present, otherwise runs `factory`, caches its
   * result for `ttlSeconds` seconds and returns it.
   */
  async remember<T>(
    key: string,
    ttlSeconds: number,
    factory: () => Promise<T>,
  ): Promise<T> {
    // Value already in the cache, if any.
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;

    // Freshly computed value.
    const value = await factory();
    return this.set(key, value, ttlSeconds);
  }

  /** Short (16 hex chars) fingerprint of any value; the same data gives the same hash regardless of key order. Used to build cache keys. */
  stableHash(value: unknown): string {
    return createHash('sha1')
      .update(this.stableStringify(value))
      .digest('hex')
      .slice(0, 16);
  }

  /** JSON.stringify variant that sorts object keys so equal objects always produce the same text. */
  private stableStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }

    if (Array.isArray(value)) {
      return `[${value.map((item) => this.stableStringify(item)).join(',')}]`;
    }

    // The object viewed as key/value pairs.
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${this.stableStringify(record[key])}`)
      .join(',')}}`;
  }
}
