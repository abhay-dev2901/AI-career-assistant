import { BaseJobProvider } from './base.provider.js';
import { createEmptyJob } from '../dto/job.dto.js';
import {
  detectEmploymentType,
  detectWorkMode,
  extractSkillsFromText,
  stripHtml,
} from '../utils/normalize.js';

/**
 * Y Combinator Work at a Startup — public JSON endpoint used by the official site.
 * No authenticated scraping; read-only public listings.
 */
export class YCombinatorProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'Y Combinator', slug: 'ycombinator' });
    this.endpoint = 'https://www.ycombinator.com/jobs/search.json';
  }

  async search({ keyword = '', location = '', remote = false, limit = 40 } = {}) {
    const url = new URL(this.endpoint);
    if (keyword) url.searchParams.set('query', keyword);
    if (remote) url.searchParams.set('remote', 'true');

    try {
      const res = await this.withTimeout(
        fetch(url, {
          headers: {
            'User-Agent': 'CareerAI/1.0',
            Accept: 'application/json',
          },
        }),
      );
      if (!res.ok) throw new Error(`YC HTTP ${res.status}`);
      const data = await res.json();
      const jobs = data.jobs || data.results || data || [];
      const list = Array.isArray(jobs) ? jobs : [];
      const q = keyword.toLowerCase().trim();
      const loc = location.toLowerCase().trim();

      return list
        .filter((j) => j && (j.title || j.role))
        .filter((j) => {
          if (!q) return true;
          const hay = `${j.title || j.role} ${j.company_name || j.company?.name || ''}`.toLowerCase();
          return hay.includes(q);
        })
        .filter((j) => {
          if (!loc) return true;
          return String(j.location || '').toLowerCase().includes(loc);
        })
        .slice(0, limit)
        .map((j) => {
          const title = j.title || j.role;
          const company = j.company_name || j.company?.name || 'YC Startup';
          const description = stripHtml(j.description || j.job_description || '');
          const mode = detectWorkMode(`${j.location || ''} ${j.remote ? 'remote' : ''}`, {
            remote: Boolean(j.remote),
          });

          return createEmptyJob({
            externalId: String(j.id || j.slug || `${company}-${title}`),
            title,
            company,
            location: j.location || null,
            employmentType: detectEmploymentType(title) || 'full-time',
            skills: extractSkillsFromText(description),
            description: description || `${title} at ${company}`,
            postedAt: j.created_at ? new Date(j.created_at) : null,
            companyLogo: j.company?.logo_url || null,
            source: this.slug,
            applyUrl: j.url || j.apply_url || `https://www.ycombinator.com/companies/${j.company_slug || ''}/jobs`,
            companyWebsite: j.company?.website || null,
            ...mode,
            isInternship: /intern/i.test(title),
          });
        });
    } catch (err) {
      console.warn(`[ycombinator] ${err.message}`);
      return [];
    }
  }
}
