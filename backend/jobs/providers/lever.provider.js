import { BaseJobProvider } from './base.provider.js';
import { createEmptyJob } from '../dto/job.dto.js';
import {
  detectEmploymentType,
  detectInternshipKind,
  detectWorkMode,
  extractSkillsFromText,
  normalizeLocation,
  stripHtml,
} from '../utils/normalize.js';

/**
 * Lever Postings API — official public endpoint per company site.
 * https://api.lever.co/v0/postings/{company}?mode=json
 *
 * Configure LEVER_COMPANIES as comma-separated company slugs.
 */
export class LeverProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'Lever', slug: 'lever' });
    this.companies = (process.env.LEVER_COMPANIES ||
      'netflix,shopify,spotify,postman,gitlab,palantir,nvidia,anduril,scaleai,figma,notion,canva,atlassian,razorpay,freshworks')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async search({ keyword = '', location = '', limit = 40 } = {}) {
    const q = keyword.toLowerCase().trim();
    const loc = location.toLowerCase().trim();
    const results = [];

    await Promise.all(
      this.companies.map(async (company) => {
        try {
          const url = `https://api.lever.co/v0/postings/${company}?mode=json`;
          const res = await this.withTimeout(
            fetch(url, { headers: { 'User-Agent': 'CareerAI/1.0' } }),
            10000,
          );
          if (!res.ok) return;
          const jobs = await res.json();
          for (const j of jobs || []) {
            const title = j.text || '';
            const locName = (j.categories?.location || j.workplaceType || '') + '';
            const description = stripHtml(j.descriptionPlain || j.description || '');
            const hay = `${title} ${company} ${locName} ${description}`.toLowerCase();
            if (q && !hay.includes(q)) continue;
            if (loc && !hay.includes(loc)) continue;

            const mode = detectWorkMode(`${locName} ${j.workplaceType || ''} ${description}`);
            results.push(
              createEmptyJob({
                externalId: String(j.id),
                title,
                company: company.charAt(0).toUpperCase() + company.slice(1),
                location: normalizeLocation(locName) || locName || null,
                employmentType:
                  detectEmploymentType(`${title} ${j.categories?.commitment || ''}`) ||
                  j.categories?.commitment ||
                  'full-time',
                experience: j.categories?.team || null,
                skills: extractSkillsFromText(description),
                description,
                descriptionHtml: j.description || null,
                postedAt: j.createdAt ? new Date(j.createdAt) : null,
                companyLogo: null,
                source: this.slug,
                applyUrl: j.hostedUrl || j.applyUrl,
                companyWebsite: `https://${company}.com`,
                ...mode,
                isInternship: /intern/i.test(title),
                internshipKind: /intern/i.test(title)
                  ? detectInternshipKind(`${title} ${description}`, mode)
                  : null,
                easyApply: true,
              }),
            );
          }
        } catch (err) {
          console.warn(`[lever:${company}] ${err.message}`);
        }
      }),
    );

    return results.slice(0, limit);
  }
}
