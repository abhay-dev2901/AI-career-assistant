import prisma from '../../lib/prisma.js';
import { toPublicJob } from '../dto/job.dto.js';
import { decodeCursor, encodeCursor } from '../utils/normalize.js';
import { cacheGet, cacheSet, buildSearchCacheKey, cacheDel } from './cache.service.js';
import { deduplicateJobs, filterJobs, sortJobs } from './dedup.service.js';
import { fetchJobsFromProviders } from '../workers/queue.js';
import { persistProviderJobs, getJobById, listJobsFromDb } from './jobRepository.service.js';
import {
  scoreJobAgainstProfile,
  loadUserProfile,
  buildWhyFits,
  buildHowToImprove,
  detectSeniority,
  estimateSalaryBand,
} from './recommendation.service.js';

const CACHE_TTL = Number(process.env.JOB_SEARCH_CACHE_TTL || 300);

function pageSlice(items, cursor, limit) {
  const limitN = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const decoded = decodeCursor(cursor);
  const offset = decoded?.offset || 0;
  const slice = items.slice(offset, offset + limitN);
  const nextOffset = offset + limitN;
  const nextCursor = nextOffset < items.length ? encodeCursor({ offset: nextOffset }) : null;
  return { items: slice, nextCursor, total: items.length };
}

async function attachMatchScores(jobs, userId) {
  if (!userId || !jobs.length) return jobs.map((j) => ({ job: j, extras: {} }));

  const profile = await loadUserProfile(userId);
  if (!profile) return jobs.map((j) => ({ job: j, extras: {} }));

  return jobs.map((job) => {
    const result = scoreJobAgainstProfile(profile, {
      ...job,
      companyName: job.company || job.companyName,
    });
    return {
      job: { ...job, matchScore: result.matchScore },
      extras: {
        matchScore: result.matchScore,
        matchingSkills: result.matchingSkills,
        missingSkills: result.missingSkills,
        whyFits: buildWhyFits(result, job),
        howToImprove: buildHowToImprove(result.missingSkills),
        seniority: detectSeniority(job),
        salaryEstimate:
          job.salaryRaw ||
          (job.salaryMin || job.salaryMax
            ? `${job.salaryMin || '?'} - ${job.salaryMax || '?'} ${job.salaryCurrency || 'USD'}`
            : estimateSalaryBand(job)),
      },
    };
  });
}

export async function searchJobs(filters = {}, { userId } = {}) {
  const cacheKey = buildSearchCacheKey(filters);
  const cached = await cacheGet(cacheKey);

  let allJobs;
  let fromCache = false;
  let providerErrors = [];

  if (cached?.jobs?.length) {
    allJobs = cached.jobs;
    fromCache = true;
  } else {
    const { jobs, errors } = await fetchJobsFromProviders(filters);
    providerErrors = errors || [];

    const deduped = deduplicateJobs(jobs);
    const persisted = await persistProviderJobs(deduped);

    let merged = persisted.map((row) => ({
      ...row,
      company: row.companyName,
      source: row.sourceSlug,
      descriptionPreview: row.rawPayload?.descriptionPreview,
      descriptionSections: row.rawPayload?.descriptionSections,
      internshipKind: row.rawPayload?.internshipKind,
    }));

    if (!merged.length) {
      merged = deduped.map((j) => ({
        ...j,
        companyName: j.company || j.companyName,
      }));
    }

    try {
      const db = await listJobsFromDb(filters, { take: 200, skip: 0 });
      merged = deduplicateJobs([
        ...merged,
        ...db.items.map((row) => ({
          ...row,
          company: row.companyName,
          source: row.sourceSlug,
          descriptionPreview: row.rawPayload?.descriptionPreview,
          descriptionSections: row.rawPayload?.descriptionSections,
          internshipKind: row.rawPayload?.internshipKind,
        })),
      ]);
    } catch (err) {
      console.warn('[search] db merge skipped:', err.message);
    }

    const filtered = filterJobs(merged, filters);
    allJobs = sortJobs(
      filtered,
      filters.sort || 'relevance',
      filters.keyword || filters.role || filters.q,
    );

    await cacheSet(cacheKey, { jobs: allJobs, at: Date.now() }, CACHE_TTL);
  }

  if (userId) {
    prisma.searchHistory
      .create({
        data: {
          userId: Number(userId),
          query: filters.keyword || filters.role || filters.q || '',
          filters,
          resultCount: allJobs.length,
        },
      })
      .catch(() => {});
  }

  const { items, nextCursor, total } = pageSlice(allJobs, filters.cursor, filters.limit || 20);
  const scored = await attachMatchScores(items, userId);

  let bookmarkSet = new Set();
  if (userId && items.length) {
    const ids = items.map((j) => j.id).filter(Boolean);
    if (ids.length) {
      const bookmarks = await prisma.jobBookmark.findMany({
        where: { userId: Number(userId), jobId: { in: ids } },
        select: { jobId: true },
      });
      bookmarkSet = new Set(bookmarks.map((b) => b.jobId));
    }
  }

  // Re-sort page by match when requested
  let publicJobs = scored.map(({ job: j, extras }) =>
    toPublicJob(
      {
        ...j,
        companyName: j.company || j.companyName,
        sourceSlug: j.source || j.sourceSlug,
      },
      {
        ...extras,
        bookmarked: j.id ? bookmarkSet.has(j.id) : false,
      },
    ),
  );

  if (filters.sort === 'match') {
    publicJobs = publicJobs.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
  }

  return {
    jobs: publicJobs,
    pagination: {
      nextCursor,
      total,
      limit: Math.min(Math.max(Number(filters.limit) || 20, 1), 50),
    },
    meta: {
      fromCache,
      cacheTtlSeconds: CACHE_TTL,
      providerErrors,
      personalized: Boolean(userId),
    },
  };
}

export async function getJobDetails(jobId, { userId } = {}) {
  const job = await getJobById(jobId);
  if (!job) return null;

  let bookmarked = false;
  let applicationStatus = null;
  let extras = {
    descriptionPreview: job.rawPayload?.descriptionPreview,
    descriptionSections: job.rawPayload?.descriptionSections,
    internshipKind: job.rawPayload?.internshipKind,
  };

  if (userId) {
    const [bm, app, scored] = await Promise.all([
      prisma.jobBookmark.findUnique({
        where: { userId_jobId: { userId: Number(userId), jobId } },
      }),
      prisma.jobApplication.findUnique({
        where: { userId_jobId: { userId: Number(userId), jobId } },
      }),
      attachMatchScores([job], userId),
    ]);
    bookmarked = Boolean(bm);
    applicationStatus = app?.status || null;
    extras = { ...extras, ...scored[0]?.extras };
  }

  return toPublicJob(job, { ...extras, bookmarked, applicationStatus });
}

export async function refreshJobs(filters = {}) {
  await cacheDel('jobs:search:*');
  const { jobs, errors, providers } = await fetchJobsFromProviders(filters, {
    persist: persistProviderJobs,
  });
  const deduped = deduplicateJobs(jobs);
  return {
    count: deduped.length,
    providers,
    errors,
  };
}
