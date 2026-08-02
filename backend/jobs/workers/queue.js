import { Queue, Worker } from 'bullmq';
import { getActiveProviders } from '../providers/index.js';

const QUEUE_NAME = 'job-scrape';
let queue = null;
let worker = null;
const inflight = new Map();

function redisConnection() {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  // BullMQ wants connection options; URL string works with ioredis
  return { url, maxRetriesPerRequest: null };
}

export function getScrapeQueue() {
  if (queue) return queue;
  const connection = redisConnection();
  if (!connection) return null;
  queue = new Queue(QUEUE_NAME, { connection });
  return queue;
}

export async function startScrapeWorker(onJobsFetched) {
  if (worker) return worker;
  const connection = redisConnection();
  if (!connection) {
    console.warn('[queue] REDIS_URL missing — scrape worker disabled (sync fallback active)');
    return null;
  }

  worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const { filters } = job.data;
      const providers = getActiveProviders();
      const settled = await Promise.allSettled(
        providers.map((p) =>
          p.search({
            keyword: filters.keyword || filters.role || filters.q || '',
            location: filters.location || '',
            remote: filters.remote === true || filters.remote === 'true',
            limit: 40,
          }),
        ),
      );

      const jobs = [];
      for (const r of settled) {
        if (r.status === 'fulfilled' && Array.isArray(r.value)) jobs.push(...r.value);
      }
      if (typeof onJobsFetched === 'function') {
        await onJobsFetched(jobs, filters);
      }
      return { count: jobs.length };
    },
    {
      connection,
      concurrency: 2,
      limiter: { max: 10, duration: 60_000 },
    },
  );

  worker.on('failed', (job, err) => {
    console.error(`[queue] job ${job?.id} failed:`, err.message);
  });

  console.log('[queue] scrape worker started');
  return worker;
}

/**
 * Run provider fan-out with single-flight per cache key.
 * Uses BullMQ when Redis is available; otherwise runs inline.
 */
export async function fetchJobsFromProviders(filters, { persist } = {}) {
  const key = JSON.stringify({
    keyword: filters.keyword || filters.role || filters.q || '',
    location: filters.location || '',
    remote: Boolean(filters.remote),
  });

  if (inflight.has(key)) return inflight.get(key);

  const run = (async () => {
    const providers = getActiveProviders();
    const settled = await Promise.allSettled(
      providers.map(async (p) => {
        try {
          return await p.search({
            keyword: filters.keyword || filters.role || filters.q || '',
            location: filters.location || '',
            remote: filters.remote === true || filters.remote === 'true',
            limit: 40,
          });
        } catch (err) {
          console.warn(`[provider:${p.slug}] ${err.message}`);
          return [];
        }
      }),
    );

    const jobs = [];
    const errors = [];
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') jobs.push(...(r.value || []));
      else errors.push({ provider: providers[i].slug, error: r.reason?.message });
    });

    if (typeof persist === 'function') {
      await persist(jobs);
    }

    // Optionally enqueue background refresh
    const q = getScrapeQueue();
    if (q) {
      q.add(
        'refresh',
        { filters },
        {
          removeOnComplete: 100,
          removeOnFail: 50,
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        },
      ).catch(() => {});
    }

    return { jobs, errors, providers: providers.map((p) => p.slug) };
  })();

  inflight.set(key, run);
  try {
    return await run;
  } finally {
    inflight.delete(key);
  }
}
