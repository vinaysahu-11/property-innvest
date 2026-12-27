/**
 * Lightweight process-local TTL cache for frequently requested public/configuration
 * payloads. Mutations immediately call invalidatePrefix() / del() so reads never
 * observe stale business rules or stale plan availability.
 */
class MemoryCache {
  constructor() {
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, ttlMs = 30000) {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return value;
  }

  async getOrSet(key, ttlMs, loader) {
    const cached = this.get(key);
    if (cached !== undefined) {
      return { value: cached, hit: true };
    }
    const value = await loader();
    this.set(key, value, ttlMs);
    return { value, hit: false };
  }

  del(key) {
    this.store.delete(key);
  }

  invalidatePrefix(prefix) {
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
      }
    }
  }
}

module.exports = new MemoryCache();
