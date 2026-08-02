import {
  normalizeCompany,
  normalizeTitle,
  normalizeUrl,
  normalizeWhitespace,
  isIndiaRelevant,
  detectInternshipKind,
} from '../utils/normalize.js';

function similarText(a, b) {
  const aa = normalizeWhitespace(a || '').toLowerCase();
  const bb = normalizeWhitespace(b || '').toLowerCase();
  if (!aa || !bb) return 0;
  if (aa === bb) return 1;
  const shorter = aa.length < bb.length ? aa : bb;
  const longer = aa.length < bb.length ? bb : aa;
  if (longer.includes(shorter) && shorter.length > 40) return 0.85;
  const tokensA = new Set(aa.split(/\s+/).filter((t) => t.length > 3));
  const tokensB = new Set(bb.split(/\s+/).filter((t) => t.length > 3));
  if (!tokensA.size || !tokensB.size) return 0;
  let inter = 0;
  for (const t of tokensA) if (tokensB.has(t)) inter += 1;
  return inter / Math.max(tokensA.size, tokensB.size);
}

const SOURCE_QUALITY = {
  adzuna: 12,
  greenhouse: 10,
  lever: 10,
  ycombinator: 9,
  remotive: 6,
  remoteok: 5,
  weworkremotely: 5,
  arbeitnow: 5,
  hasjob: 8,
};

/**
 * Deduplicate jobs by title+company, similar description, or similar apply URL.
 * Prefer higher-quality / richer listings when duplicates collide.
 */
export function deduplicateJobs(jobs = []) {
  const kept = [];
  const seenUrls = new Set();
  const seenTitleCompany = new Set();

  const ranked = [...jobs].sort((a, b) => {
    const qa = SOURCE_QUALITY[a.source || a.sourceSlug] || 0;
    const qb = SOURCE_QUALITY[b.source || b.sourceSlug] || 0;
    if (qb !== qa) return qb - qa;
    const da = (a.description || '').length;
    const db = (b.description || '').length;
    return db - da;
  });

  for (const job of ranked) {
    const titleKey = `${normalizeTitle(job.title)}::${normalizeCompany(job.company || job.companyName)}`;
    const urlKey = normalizeUrl(job.applyUrl);

    if (titleKey !== '::' && seenTitleCompany.has(titleKey)) continue;
    if (urlKey && seenUrls.has(urlKey)) continue;

    const isDup = kept.some((existing) => {
      const sameTitleCompany =
        normalizeTitle(existing.title) === normalizeTitle(job.title) &&
        normalizeCompany(existing.company || existing.companyName) ===
          normalizeCompany(job.company || job.companyName);

      const urlSimilar =
        urlKey &&
        normalizeUrl(existing.applyUrl) &&
        (urlKey === normalizeUrl(existing.applyUrl) ||
          urlKey.includes(normalizeUrl(existing.applyUrl)) ||
          normalizeUrl(existing.applyUrl).includes(urlKey));

      const descSimilar = similarText(existing.description, job.description) >= 0.72;

      return sameTitleCompany || urlSimilar || (sameTitleCompany && descSimilar);
    });

    if (isDup) continue;

    if (titleKey !== '::') seenTitleCompany.add(titleKey);
    if (urlKey) seenUrls.add(urlKey);
    kept.push(job);
  }

  return kept;
}

const EARLY_CAREER_ROLES = [
  'software engineer',
  'backend',
  'frontend',
  'full stack',
  'fullstack',
  'ai',
  'ml',
  'machine learning',
  'react',
  'node',
  'java',
  'python',
  'intern',
  'new grad',
  'graduate',
  'fresher',
];

export function sortJobs(jobs, sort = 'relevance', keyword = '') {
  const q = (keyword || '').toLowerCase().trim();
  const scored = jobs.map((job) => {
    let relevance = job.matchScore || 0;
    if (q) {
      const hay = `${job.title} ${job.company || job.companyName} ${(job.skills || []).join(' ')}`.toLowerCase();
      if (hay.includes(q)) relevance += 30;
      if ((job.title || '').toLowerCase().includes(q)) relevance += 20;
    }

    // Prioritize India + early-career software roles
    if (isIndiaRelevant(job)) relevance += 25;
    if (job.remote && isIndiaRelevant(job)) relevance += 8;
    if (job.isInternship || /intern/i.test(job.title || '')) relevance += 12;
    if (/new\s*grad|fresher|0[-–—]?2|graduate/i.test(`${job.title} ${job.experience || ''}`)) {
      relevance += 10;
    }
    const titleLower = (job.title || '').toLowerCase();
    if (EARLY_CAREER_ROLES.some((r) => titleLower.includes(r))) relevance += 6;
    relevance += SOURCE_QUALITY[job.source || job.sourceSlug] || 0;
    if (job.remote) relevance += 5;
    if (job.companyLogo) relevance += 2;
    if (job.salaryMin || job.salaryMax || job.salaryRaw) relevance += 3;

    return { job, relevance };
  });

  scored.sort((a, b) => {
    if (sort === 'latest') {
      const da = a.job.postedAt ? new Date(a.job.postedAt).getTime() : 0;
      const db = b.job.postedAt ? new Date(b.job.postedAt).getTime() : 0;
      return db - da;
    }
    if (sort === 'salary') {
      const sa = a.job.salaryMax || a.job.salaryMin || 0;
      const sb = b.job.salaryMax || b.job.salaryMin || 0;
      return sb - sa;
    }
    if (sort === 'match') {
      return (b.job.matchScore || 0) - (a.job.matchScore || 0);
    }
    if (b.relevance !== a.relevance) return b.relevance - a.relevance;
    const da = a.job.postedAt ? new Date(a.job.postedAt).getTime() : 0;
    const db = b.job.postedAt ? new Date(b.job.postedAt).getTime() : 0;
    return db - da;
  });

  return scored.map((s) => s.job);
}

export function filterJobs(jobs, filters = {}) {
  let result = [...jobs];

  if (filters.company) {
    const c = filters.company.toLowerCase();
    result = result.filter((j) => (j.company || j.companyName || '').toLowerCase().includes(c));
  }
  if (filters.role) {
    const r = filters.role.toLowerCase();
    result = result.filter((j) => (j.title || '').toLowerCase().includes(r));
  }
  if (filters.location) {
    const l = filters.location.toLowerCase();
    result = result.filter(
      (j) =>
        (j.location || '').toLowerCase().includes(l) ||
        j.remote ||
        (l.includes('india') && isIndiaRelevant(j)),
    );
  }
  if (filters.indiaOnly === true || filters.indiaOnly === 'true') {
    result = result.filter((j) => isIndiaRelevant(j) || j.remote);
  }
  if (filters.remote === true || filters.remote === 'true') {
    result = result.filter((j) => j.remote);
  }
  if (filters.hybrid === true || filters.hybrid === 'true') {
    result = result.filter((j) => j.hybrid);
  }
  if (filters.onsite === true || filters.onsite === 'true') {
    result = result.filter((j) => j.onsite && !j.remote);
  }
  if (filters.employmentType || filters.type) {
    const t = (filters.employmentType || filters.type).toLowerCase();
    result = result.filter(
      (j) =>
        (j.employmentType || '').toLowerCase().includes(t) ||
        (t === 'internship' && j.isInternship) ||
        (t === 'internship' && /intern/i.test(j.title || '')),
    );
  }
  if (filters.internshipKind) {
    const kind = String(filters.internshipKind).toLowerCase();
    result = result.filter((j) => {
      const detected =
        j.internshipKind ||
        detectInternshipKind(`${j.title} ${j.description} ${j.employmentType || ''}`, {
          remote: j.remote,
        });
      if (kind === 'internship') return j.isInternship || /intern/i.test(j.title || '');
      if (kind === 'remote') return (j.isInternship || /intern/i.test(j.title || '')) && j.remote;
      return detected === kind || String(j.employmentType || '').toLowerCase().includes(kind);
    });
  }
  if (filters.experience) {
    const e = filters.experience.toLowerCase();
    result = result.filter(
      (j) =>
        (j.experience || '').toLowerCase().includes(e) ||
        (j.title || '').toLowerCase().includes(e) ||
        (j.description || '').toLowerCase().includes(e) ||
        (e.includes('0') && /intern|fresher|new\s*grad|junior|entry/i.test(`${j.title} ${j.experience || ''}`)),
    );
  }
  if (filters.salaryMin) {
    const min = Number(filters.salaryMin);
    result = result.filter((j) => (j.salaryMax || j.salaryMin || 0) >= min);
  }
  if (filters.skills) {
    const wanted = String(filters.skills)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (wanted.length) {
      result = result.filter((j) => {
        const have = (j.skills || []).map((s) => s.toLowerCase());
        const desc = (j.description || '').toLowerCase();
        return wanted.some((w) => have.some((h) => h.includes(w)) || desc.includes(w));
      });
    }
  }
  if (filters.datePosted) {
    const days = Number(filters.datePosted);
    if (!Number.isNaN(days) && days > 0) {
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      result = result.filter((j) => !j.postedAt || new Date(j.postedAt).getTime() >= cutoff);
    }
  }

  return result;
}
