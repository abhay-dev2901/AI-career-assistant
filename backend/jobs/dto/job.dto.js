/**
 * Shared job DTO returned by every provider and API.
 */

import { descriptionPreview, extractDescriptionSections, htmlToReadableText } from '../utils/description.js';

export function createEmptyJob(overrides = {}) {
  return {
    id: null,
    externalId: '',
    title: '',
    company: '',
    location: null,
    salary: null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: 'USD',
    employmentType: null,
    experience: null,
    skills: [],
    description: '',
    descriptionHtml: null,
    descriptionPreview: null,
    descriptionSections: null,
    postedAt: null,
    companyLogo: null,
    source: '',
    applyUrl: '',
    companyWebsite: null,
    remote: false,
    hybrid: false,
    onsite: false,
    isInternship: false,
    internshipKind: null,
    easyApply: false,
    matchScore: null,
    ...overrides,
  };
}

export function toPublicJob(job, extras = {}) {
  if (!job) return null;

  const salary =
    job.salaryRaw ||
    (job.salaryMin || job.salaryMax
      ? formatSalary(job.salaryMin, job.salaryMax, job.salaryCurrency)
      : null);

  const rawDesc = job.description || '';
  const rawHtml = job.descriptionHtml || null;
  const description =
    extras.description ||
    (rawHtml || /<\/?[a-z][\s\S]*>/i.test(rawDesc) ? htmlToReadableText(rawHtml || rawDesc) : rawDesc);
  const descriptionHtml = extras.descriptionHtml ?? rawHtml;
  const descriptionSections =
    extras.descriptionSections ||
    job.descriptionSections ||
    extractDescriptionSections(descriptionHtml || description);
  const preview =
    extras.descriptionPreview ||
    job.descriptionPreview ||
    descriptionPreview(description);

  return {
    id: job.id,
    title: job.title,
    company: job.companyName || job.company,
    location: job.location,
    salary,
    salaryMin: job.salaryMin ?? null,
    salaryMax: job.salaryMax ?? null,
    salaryCurrency: job.salaryCurrency || 'USD',
    employmentType: job.employmentType,
    experience: job.experience,
    skills: job.skills || [],
    description,
    descriptionHtml,
    descriptionPreview: preview,
    descriptionSections,
    postedAt: job.postedAt,
    companyLogo: job.companyLogo,
    source: job.sourceSlug || job.source,
    applyUrl: job.applyUrl,
    companyWebsite: job.companyWebsite,
    remote: Boolean(job.remote),
    hybrid: Boolean(job.hybrid),
    onsite: Boolean(job.onsite),
    isInternship: Boolean(job.isInternship),
    internshipKind: job.internshipKind || extras.internshipKind || detectInternshipKind(job),
    easyApply: Boolean(job.easyApply ?? extras.easyApply),
    matchScore: extras.matchScore ?? job.matchScore ?? null,
    matchingSkills: extras.matchingSkills ?? null,
    missingSkills: extras.missingSkills ?? null,
    whyFits: extras.whyFits ?? null,
    howToImprove: extras.howToImprove ?? null,
    salaryEstimate: extras.salaryEstimate ?? null,
    seniority: extras.seniority ?? job.experience ?? null,
    bookmarked: extras.bookmarked ?? false,
    applicationStatus: extras.applicationStatus ?? null,
  };
}

function detectInternshipKind(job) {
  if (!job?.isInternship && !/intern/i.test(job?.title || '') && !/intern/i.test(job?.employmentType || '')) {
    return null;
  }
  const hay = `${job.title || ''} ${job.description || ''} ${job.employmentType || ''}`.toLowerCase();
  if (/summer/.test(hay)) return 'summer';
  if (/winter/.test(hay)) return 'winter';
  if (/paid/.test(hay) && /intern/.test(hay)) return 'paid';
  if (job.remote || /\bremote\b/.test(hay)) return 'remote';
  return 'internship';
}

export function formatSalary(min, max, currency = 'USD') {
  const code = currency || 'USD';
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const fmt = (n) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 0,
    }).format(n);

  if (min && max) return `${fmt(min)} – ${fmt(max)}`;
  if (min) return `${fmt(min)}+`;
  if (max) return `Up to ${fmt(max)}`;
  return null;
}
