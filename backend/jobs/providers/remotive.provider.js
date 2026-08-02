import { BaseJobProvider } from './base.provider.js';
import { createEmptyJob } from '../dto/job.dto.js';
import {
  detectEmploymentType,
  detectWorkMode,
  extractSkillsFromText,
  stripHtml,
} from '../utils/normalize.js';

/**
 * Remotive public API — official free endpoint.
 * https://remotive.com/api/remote-jobs
 */
export class RemotiveProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'Remotive', slug: 'remotive' });
    this.endpoint = 'https://remotive.com/api/remote-jobs';
  }

  async search({ keyword = '', limit = 40 } = {}) {
    const url = new URL(this.endpoint);
    if (keyword) url.searchParams.set('search', keyword);
    url.searchParams.set('limit', String(Math.min(limit, 50)));

    const res = await this.withTimeout(
      fetch(url, { headers: { 'User-Agent': 'CareerAI/1.0' } }),
    );
    if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
    const data = await res.json();
    const jobs = data.jobs || [];

    return jobs.slice(0, limit).map((j) => {
      const description = stripHtml(j.description || '');
      const mode = detectWorkMode(j.candidate_required_location || 'remote', { remote: true });

      return createEmptyJob({
        externalId: String(j.id),
        title: j.title,
        company: j.company_name || 'Unknown',
        location: j.candidate_required_location || 'Worldwide',
        salaryRaw: j.salary || null,
        employmentType: detectEmploymentType(j.job_type || j.title) || j.job_type || 'full-time',
        skills: Array.isArray(j.tags) ? j.tags : extractSkillsFromText(description),
        description,
        descriptionHtml: j.description || null,
        postedAt: j.publication_date ? new Date(j.publication_date) : null,
        companyLogo: j.company_logo || null,
        source: this.slug,
        applyUrl: j.url || j.apply_url,
        companyWebsite: j.company_logo_url ? null : null,
        ...mode,
        isInternship: /intern/i.test(`${j.title} ${j.job_type || ''}`),
      });
    });
  }
}
