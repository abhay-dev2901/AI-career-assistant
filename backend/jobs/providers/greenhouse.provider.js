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

function normalizeLoc(locName) {
  return normalizeLocation(locName) || locName || null;
}

/**
 * Greenhouse Job Board API — official public endpoint per company board token.
 * https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs
 *
 * Configure GREENHOUSE_BOARDS as comma-separated board tokens.
 */
export class GreenhouseProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'Greenhouse', slug: 'greenhouse' });
    this.boards = (process.env.GREENHOUSE_BOARDS ||
      'airbnb,stripe,discord,notion,figma,datadog,cloudflare,hashicorp,anthropic,openai,ramp,brex,coinbase,robinhood,doordash,uber,lyft,airtable,asana,dropbox,pinterest,reddit,twilio,okta,databricks,snowflake,plaid,gusto,rippling,browserstack,freshworks,zoho,postman')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async search({ keyword = '', location = '', limit = 40 } = {}) {
    const q = keyword.toLowerCase().trim();
    const loc = location.toLowerCase().trim();
    const results = [];

    await Promise.all(
      this.boards.map(async (board) => {
        try {
          const url = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
          const res = await this.withTimeout(
            fetch(url, { headers: { 'User-Agent': 'CareerAI/1.0' } }),
            10000,
          );
          if (!res.ok) return;
          const data = await res.json();
          for (const j of data.jobs || []) {
            const title = j.title || '';
            const company = board;
            const locName = j.location?.name || '';
            const description = stripHtml(j.content || '');
            const hay = `${title} ${company} ${locName} ${description}`.toLowerCase();
            if (q && !hay.includes(q)) continue;
            if (loc && !locName.toLowerCase().includes(loc) && !hay.includes(loc)) continue;

            const mode = detectWorkMode(`${locName} ${title} ${description}`);
            results.push(
              createEmptyJob({
                externalId: String(j.id),
                title,
                company: company.charAt(0).toUpperCase() + company.slice(1),
                location: normalizeLoc(locName),
                employmentType: detectEmploymentType(`${title} ${j.metadata || ''}`) || 'full-time',
                skills: extractSkillsFromText(description),
                description,
                descriptionHtml: j.content || null,
                postedAt: j.updated_at ? new Date(j.updated_at) : null,
                source: this.slug,
                applyUrl: j.absolute_url || `https://boards.greenhouse.io/${board}/jobs/${j.id}`,
                companyWebsite: `https://${board}.com`,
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
          console.warn(`[greenhouse:${board}] ${err.message}`);
        }
      }),
    );

    return results.slice(0, limit);
  }
}
