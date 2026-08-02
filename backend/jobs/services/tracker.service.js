import prisma from '../../lib/prisma.js';
import { toPublicJob } from '../dto/job.dto.js';

const VALID_STATUSES = ['wishlist', 'applied', 'interview', 'offer', 'rejected'];

export async function bookmarkJob(userId, jobId, notes) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });

  const bm = await prisma.jobBookmark.upsert({
    where: { userId_jobId: { userId: Number(userId), jobId } },
    update: { notes: notes || undefined },
    create: { userId: Number(userId), jobId, notes: notes || null },
    include: { job: true },
  });
  return toPublicJob(bm.job, { bookmarked: true });
}

export async function removeBookmark(userId, jobId) {
  await prisma.jobBookmark.deleteMany({
    where: { userId: Number(userId), jobId },
  });
  return { success: true };
}

export async function listBookmarks(userId) {
  const rows = await prisma.jobBookmark.findMany({
    where: { userId: Number(userId) },
    include: { job: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => toPublicJob(r.job, { bookmarked: true }));
}

export async function trackApplication(userId, { jobId, status = 'applied', notes }) {
  if (!VALID_STATUSES.includes(status)) {
    throw Object.assign(new Error(`Invalid status. Use: ${VALID_STATUSES.join(', ')}`), { status: 400 });
  }
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });

  const existing = await prisma.jobApplication.findUnique({
    where: { userId_jobId: { userId: Number(userId), jobId } },
  });

  const timeline = Array.isArray(existing?.timeline) ? [...existing.timeline] : [];
  timeline.push({ status, at: new Date().toISOString(), notes: notes || null });

  const stamp = {};
  if (status === 'applied') stamp.appliedAt = new Date();
  if (status === 'interview') stamp.interviewAt = new Date();
  if (status === 'offer') stamp.offerAt = new Date();
  if (status === 'rejected') stamp.rejectedAt = new Date();

  const app = await prisma.jobApplication.upsert({
    where: { userId_jobId: { userId: Number(userId), jobId } },
    update: { status, notes: notes ?? existing?.notes, timeline, ...stamp },
    create: {
      userId: Number(userId),
      jobId,
      status,
      notes: notes || null,
      timeline,
      ...stamp,
    },
    include: { job: true },
  });

  return {
    id: app.id,
    status: app.status,
    notes: app.notes,
    timeline: app.timeline,
    appliedAt: app.appliedAt,
    interviewAt: app.interviewAt,
    offerAt: app.offerAt,
    rejectedAt: app.rejectedAt,
    job: toPublicJob(app.job, { applicationStatus: app.status }),
  };
}

export async function listApplications(userId, status) {
  const rows = await prisma.jobApplication.findMany({
    where: {
      userId: Number(userId),
      ...(status ? { status } : {}),
    },
    include: { job: true },
    orderBy: { updatedAt: 'desc' },
  });
  return rows.map((a) => ({
    id: a.id,
    status: a.status,
    notes: a.notes,
    timeline: a.timeline,
    appliedAt: a.appliedAt,
    interviewAt: a.interviewAt,
    offerAt: a.offerAt,
    rejectedAt: a.rejectedAt,
    updatedAt: a.updatedAt,
    job: toPublicJob(a.job, { applicationStatus: a.status }),
  }));
}

export async function getSearchHistory(userId, limit = 20) {
  return prisma.searchHistory.findMany({
    where: { userId: Number(userId) },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Number(limit) || 20, 50),
  });
}

export async function getTrackerAnalytics(userId) {
  const apps = await prisma.jobApplication.findMany({
    where: { userId: Number(userId) },
    include: { job: true },
  });

  const total = apps.length;
  const byStatus = VALID_STATUSES.reduce((acc, s) => {
    acc[s] = apps.filter((a) => a.status === s).length;
    return acc;
  }, {});

  const applied = byStatus.applied + byStatus.interview + byStatus.offer + byStatus.rejected;
  const responses = byStatus.interview + byStatus.offer + byStatus.rejected;
  const interviews = byStatus.interview + byStatus.offer;

  const skillCounts = {};
  for (const a of apps) {
    for (const s of a.job?.skills || []) {
      skillCounts[s] = (skillCounts[s] || 0) + 1;
    }
  }
  const topSkills = Object.entries(skillCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([skill, count]) => ({ skill, count }));

  const analyses = await prisma.resumeAnalysis.findMany({
    where: { userId: String(userId) },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  const avgResumeScore = analyses.length
    ? Math.round(analyses.reduce((s, a) => s + a.score, 0) / analyses.length)
    : null;

  return {
    applicationsSent: applied,
    responseRate: applied ? Math.round((responses / applied) * 100) : 0,
    interviewRate: applied ? Math.round((interviews / applied) * 100) : 0,
    byStatus,
    total,
    topSkills,
    avgResumeScore,
    missingSkills: analyses[0]?.missingSkills || [],
  };
}
