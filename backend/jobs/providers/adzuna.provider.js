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
 * Adzuna Jobs API — official partner API covering Indeed-like inventory
 * across many countries (including India via Adzuna IN).
 *
 * Requires ADZUNA_APP_ID + ADZUNA_APP_KEY.
 * Docs: https://developer.adzuna.com/
 *
 * This is the compliant alternative to scraping Indeed / Naukri / LinkedIn.
 */
export class AdzunaProvider extends BaseJobProvider {
  constructor() {
    super({
      name: 'Adzuna',
      slug: 'adzuna',
      enabled: Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY),
    });
    this.appId = process.env.ADZUNA_APP_ID;
    this.appKey = process.env.ADZUNA_APP_KEY;
    this.country = process.env.ADZUNA_COUNTRY || 'in';
  }

  async search({ keyword = 'software engineer', location = '', limit = 40 } = {}) {
    if (!this.enabled) return [];

    const url = new URL(`https://api.adzuna.com/v1/api/jobs/${this.country}/search/1`);
    url.searchParams.set('app_id', this.appId);
    url.searchParams.set('app_key', this.appKey);
    url.searchParams.set('results_per_page', String(Math.min(limit, 50)));
    url.searchParams.set('what', keyword || 'software engineer');
    if (location) url.searchParams.set('where', location);
    url.searchParams.set('content-type', 'application/json');

    const res = await this.withTimeout(fetch(url.toString()));
    if (!res.ok) throw new Error(`Adzuna HTTP ${res.status}`);
    const data = await res.json();

    return (data.results || []).map((j) => {
      const description = stripHtml(j.description || '');
      const salary = parseSalary({
        min: j.salary_min,
        max: j.salary_max,
        currency: 'INR',
      });
      const mode = detectWorkMode(`${j.location?.display_name || ''} ${description}`);

      return createEmptyJob({
        externalId: String(j.id),
        title: j.title,
        company: j.company?.display_name || 'Unknown',
        location: j.location?.display_name || null,
        ...salary,
        employmentType: detectEmploymentType(j.contract_time || j.title) || j.contract_time || 'full-time',
        skills: extractSkillsFromText(description),
        description,
        postedAt: j.created ? new Date(j.created) : null,
        source: this.slug,
        applyUrl: j.redirect_url || j.adref,
        companyWebsite: null,
        ...mode,
        isInternship: /intern/i.test(j.title || ''),
      });
    });
  }
}
