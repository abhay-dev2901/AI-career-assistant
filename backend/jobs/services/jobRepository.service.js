import prisma from '../../lib/prisma.js';
import { jobFingerprint } from '../utils/normalize.js';
import { normalizeJobDescription } from '../utils/description.js';
import pLimit from 'p-limit';

const sourceCache = new Map();
const companyCache = new Map();

async function upsertSource(slug, name) {
  if (sourceCache.has(slug)) return sourceCache.get(slug);
  const source = await prisma.jobSource.upsert({
    where: { slug },
    update: { name, lastSyncedAt: new Date(), isActive: true },
    create: { slug, name, lastSyncedAt: new Date() },
  });
  sourceCache.set(slug, source);
  return source;
}

async function upsertCompany({ name, website, logoUrl }) {
  if (!name) return null;
  const key = `${name}::${website || ''}`;
  if (companyCache.has(key)) return companyCache.get(key);

  const existing = await prisma.company.findFirst({
    where: { name, ...(website ? { website } : {}) },
  });
  let company;
  if (existing) {
    company = await prisma.company.update({
      where: { id: existing.id },
      data: {
        website: website || existing.website,
        logoUrl: logoUrl || existing.logoUrl,
      },
    });
  } else {
    try {
      company = await prisma.company.create({
        data: { name, website: website || null, logoUrl: logoUrl || null },
      });
    } catch {
      company = await prisma.company.findFirst({ where: { name } });
    }
  }
  if (company) companyCache.set(key, company);
  return company;
}

async function persistOne(job) {
  if (!job?.title || !job?.applyUrl) return null;

  const companyName = job.company || job.companyName || 'Unknown';
  const normalized = await normalizeJobDescription({
    description: job.description,
    descriptionHtml: job.descriptionHtml,
  });
  const fingerprint = jobFingerprint({
    title: job.title,
    company: companyName,
    applyUrl: job.applyUrl,
    description: normalized.description,
  });

  const source = await upsertSource(job.source, job.source);
  const company = await upsertCompany({
    name: companyName,
    website: job.companyWebsite,
    logoUrl: job.companyLogo,
  });

  const data = {
    externalId: String(job.externalId || fingerprint.slice(0, 24)),
    title: job.title,
    companyId: company?.id || null,
    companyName,
    location: job.location || null,
    salaryMin: job.salaryMin ?? null,
    salaryMax: job.salaryMax ?? null,
    salaryCurrency: job.salaryCurrency || 'USD',
    salaryRaw: job.salary || job.salaryRaw || null,
    employmentType: job.employmentType || null,
    experience: job.experience || null,
    skills: job.skills || [],
    description: normalized.description || job.title,
    descriptionHtml: normalized.descriptionHtml,
    postedAt: job.postedAt ? new Date(job.postedAt) : null,
    companyLogo: job.companyLogo || company?.logoUrl || null,
    sourceId: source.id,
    sourceSlug: job.source,
    applyUrl: job.applyUrl,
    companyWebsite: job.companyWebsite || null,
    remote: Boolean(job.remote),
    hybrid: Boolean(job.hybrid),
    onsite: Boolean(job.onsite),
    isInternship: Boolean(job.isInternship),
    fingerprint,
    isActive: true,
    rawPayload: {
      ...job,
      descriptionPreview: normalized.descriptionPreview,
      descriptionSections: normalized.descriptionSections,
      internshipKind: job.internshipKind || null,
    },
  };


  return prisma.job.upsert({
    where: { fingerprint },
    update: { ...data, updatedAt: new Date() },
    create: data,
  });
}

export async function persistProviderJobs(rawJobs = []) {
  const limit = pLimit(8);
  const results = await Promise.all(
    rawJobs.map((job) =>
      limit(async () => {
        try {
          return await persistOne(job);
        } catch (err) {
          console.warn('[persistJob]', err.message);
          return null;
        }
      }),
    ),
  );
  return results.filter(Boolean);
}

export async function getJobById(id) {
  return prisma.job.findUnique({
    where: { id },
    include: { company: true, source: true },
  });
}

export async function listJobsFromDb(filters = {}, { take = 40, skip = 0 } = {}) {
  const where = { isActive: true };

  if (filters.keyword || filters.q || filters.role) {
    const q = filters.keyword || filters.q || filters.role;
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { companyName: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
    ];
  }
  if (filters.company) {
    where.companyName = { contains: filters.company, mode: 'insensitive' };
  }
  if (filters.location) {
    where.OR = [
      ...(where.OR || []),
      { location: { contains: filters.location, mode: 'insensitive' } },
      { remote: true },
    ];
  }
  if (filters.remote === true || filters.remote === 'true') where.remote = true;
  if (filters.hybrid === true || filters.hybrid === 'true') where.hybrid = true;
  if (filters.employmentType || filters.type) {
    where.employmentType = {
      contains: filters.employmentType || filters.type,
      mode: 'insensitive',
    };
  }
  if (filters.salaryMin) {
    where.OR = [
      ...(where.OR || []),
      { salaryMin: { gte: Number(filters.salaryMin) } },
      { salaryMax: { gte: Number(filters.salaryMin) } },
    ];
  }

  const orderBy =
    filters.sort === 'latest'
      ? { postedAt: 'desc' }
      : filters.sort === 'salary'
        ? { salaryMax: 'desc' }
        : { postedAt: 'desc' };

  const [items, total] = await Promise.all([
    prisma.job.findMany({ where, orderBy, take, skip }),
    prisma.job.count({ where }),
  ]);

  return { items, total };
}
