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
 * RemoteOK public JSON feed — official free API, no auth required.
 * https://remoteok.com/api
 */
export class RemoteOkProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'RemoteOK', slug: 'remoteok' });
    this.endpoint = 'https://remoteok.com/api';
  }

  async search({ keyword = '', location = '', limit = 40 } = {}) {
    const res = await this.withTimeout(
      fetch(this.endpoint, {
        headers: { 'User-Agent': 'CareerAI/1.0 (job-aggregator; respectful)' },
      }),
    );
    if (!res.ok) throw new Error(`RemoteOK HTTP ${res.status}`);
    const data = await res.json();
    const jobs = Array.isArray(data) ? data.slice(1) : []; // first item is metadata

    const q = keyword.toLowerCase().trim();
    const loc = location.toLowerCase().trim();

    return jobs
      .filter((j) => j && j.id && j.position)
      .filter((j) => {
        if (!q) return true;
        const hay = `${j.position} ${j.company} ${(j.tags || []).join(' ')} ${j.description || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .filter((j) => {
        if (!loc) return true;
        return String(j.location || '').toLowerCase().includes(loc);
      })
      .slice(0, limit)
      .map((j) => {
        const description = stripHtml(j.description || '');
        const mode = detectWorkMode(`${j.location || ''} remote`, { remote: true });
        const salary = parseSalary(
          j.salary_min || j.salary_max
            ? { min: j.salary_min, max: j.salary_max, currency: 'USD' }
            : j.salary,
        );

        return createEmptyJob({
          externalId: String(j.id),
          title: j.position,
          company: j.company || 'Unknown',
          location: j.location || 'Remote',
          ...salary,
          employmentType: detectEmploymentType(j.position) || 'full-time',
          skills: Array.isArray(j.tags) ? j.tags : extractSkillsFromText(description),
          description,
          descriptionHtml: j.description || null,
          postedAt: j.date ? new Date(j.date) : j.epoch ? new Date(j.epoch * 1000) : null,
          companyLogo: j.company_logo || null,
          source: this.slug,
          applyUrl: j.url || j.apply_url || `https://remoteok.com/remote-jobs/${j.id}`,
          companyWebsite: j.company_link || null,
          ...mode,
          isInternship: /intern/i.test(j.position || ''),
        });
      });
  }
}
