import Redis from 'ioredis';

let redis = null;
let memoryStore = new Map();
let warned = false;

export function getRedis() {
  if (redis) return redis;
  const url = process.env.REDIS_URL;
  if (!url) {
    if (!warned) {
      console.warn('[cache] REDIS_URL not set — using in-memory cache fallback');
      warned = true;
    }
    return null;
  }

  try {
    redis = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: true,
    });
    redis.on('error', (err) => {
      console.warn('[redis]', err.message);
    });
    redis.connect().catch(() => {});
    return redis;
  } catch (err) {
    console.warn('[redis] init failed:', err.message);
    return null;
  }
}

export async function cacheGet(key) {
  const client = getRedis();
  if (client) {
    try {
      const raw = await client.get(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      // fall through to memory
    }
  }
  const hit = memoryStore.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return hit.value;
}

export async function cacheSet(key, value, ttlSeconds = 300) {
  const client = getRedis();
  if (client) {
    try {
      await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return;
    } catch {
      // fall through
    }
  }
  memoryStore.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function cacheDel(patternOrKey) {
  const client = getRedis();
  if (client) {
    try {
      if (patternOrKey.includes('*')) {
        const keys = await client.keys(patternOrKey);
        if (keys.length) await client.del(...keys);
      } else {
        await client.del(patternOrKey);
      }
      return;
    } catch {
      // fall through
    }
  }
  if (patternOrKey.includes('*')) {
    const prefix = patternOrKey.replace('*', '');
    for (const k of memoryStore.keys()) {
      if (k.startsWith(prefix)) memoryStore.delete(k);
    }
  } else {
    memoryStore.delete(patternOrKey);
  }
}

export function buildSearchCacheKey(filters) {
  const normalized = {
    keyword: (filters.keyword || filters.q || '').toLowerCase().trim(),
    role: (filters.role || '').toLowerCase().trim(),
    company: (filters.company || '').toLowerCase().trim(),
    location: (filters.location || '').toLowerCase().trim(),
    remote: Boolean(filters.remote),
    hybrid: Boolean(filters.hybrid),
    onsite: Boolean(filters.onsite),
    experience: filters.experience || '',
    salaryMin: filters.salaryMin || '',
    skills: (filters.skills || '').toString().toLowerCase(),
    employmentType: filters.employmentType || filters.type || '',
    datePosted: filters.datePosted || '',
    sort: filters.sort || 'relevance',
  };
  return `jobs:search:${Buffer.from(JSON.stringify(normalized)).toString('base64url')}`;
}
