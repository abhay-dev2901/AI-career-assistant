import { BaseJobProvider } from './base.provider.js';
import { createEmptyJob } from '../dto/job.dto.js';
import {
  detectEmploymentType,
  detectWorkMode,
  extractSkillsFromText,
  parseSalary,
  stripHtml,
} from '../utils/normalize.js';

/**
 * Arbeitnow free public API — aggregates many EU/remote tech roles.
 * Official docs: https://www.arbeitnow.com/api/job-board-api
 *
 * Acts as a compliant alternative when Indeed/LinkedIn APIs are unavailable.
 */
export class ArbeitnowProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'Arbeitnow', slug: 'arbeitnow' });
    this.endpoint = 'https://www.arbeitnow.com/api/job-board-api';
  }

  async search({ keyword = '', location = '', remote = false, limit = 40 } = {}) {
    const url = new URL(this.endpoint);
    if (keyword) url.searchParams.set('search', keyword);
    if (location) url.searchParams.set('location', location);
    if (remote) url.searchParams.set('remote', 'true');

    const res = await this.withTimeout(
      fetch(url, { headers: { 'User-Agent': 'CareerAI/1.0' } }),
    );
    if (!res.ok) throw new Error(`Arbeitnow HTTP ${res.status}`);
    const data = await res.json();
    const jobs = data.data || [];

    return jobs.slice(0, limit).map((j) => {
      const description = stripHtml(j.description || '');
      const salary = parseSalary(j.salary);
      const mode = detectWorkMode(`${j.location || ''} ${j.remote ? 'remote' : ''}`, {
        remote: Boolean(j.remote),
      });

      return createEmptyJob({
        externalId: String(j.slug || j.url),
        title: j.title,
        company: j.company_name || 'Unknown',
        location: j.location || null,
        ...salary,
        employmentType: detectEmploymentType((j.job_types || []).join(' ') || j.title) || 'full-time',
        skills: Array.isArray(j.tags) ? j.tags : extractSkillsFromText(description),
        description,
        descriptionHtml: j.description || null,
        postedAt: j.created_at ? new Date(j.created_at * 1000) : null,
        source: this.slug,
        applyUrl: j.url,
        ...mode,
        isInternship: /intern/i.test(j.title || ''),
      });
    });
  }
}
