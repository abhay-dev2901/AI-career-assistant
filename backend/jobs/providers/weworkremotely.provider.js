import * as cheerio from 'cheerio';
import { BaseJobProvider } from './base.provider.js';
import { createEmptyJob } from '../dto/job.dto.js';
import {
  detectEmploymentType,
  detectWorkMode,
  extractSkillsFromText,
  stripHtml,
} from '../utils/normalize.js';

/**
 * We Work Remotely — public RSS feeds (officially published).
 * Prefer RSS over HTML scraping.
 */
export class WeWorkRemotelyProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'We Work Remotely', slug: 'weworkremotely' });
    this.feeds = [
      'https://weworkremotely.com/categories/remote-programming-jobs.rss',
      'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss',
      'https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss',
    ];
  }

  async search({ keyword = '', limit = 40 } = {}) {
    const q = keyword.toLowerCase().trim();
    const results = [];

    for (const feed of this.feeds) {
      try {
        const res = await this.withTimeout(
          fetch(feed, { headers: { 'User-Agent': 'CareerAI/1.0 (RSS reader)' } }),
          10000,
        );
        if (!res.ok) continue;
        const xml = await res.text();
        const $ = cheerio.load(xml, { xmlMode: true });

        $('item').each((_, el) => {
          const title = $(el).find('title').first().text().trim();
          const link = $(el).find('link').first().text().trim();
          const descriptionHtml = $(el).find('description').first().text();
          const pubDate = $(el).find('pubDate').first().text();
          const region = $(el).find('region').first().text() || 'Remote';

          // Title format often: "Company: Role"
          const [companyPart, ...rest] = title.split(':');
          const company = rest.length ? companyPart.trim() : 'Unknown';
          const role = rest.length ? rest.join(':').trim() : title;

          const hay = `${title} ${stripHtml(descriptionHtml)}`.toLowerCase();
          if (q && !hay.includes(q)) return;

          const description = stripHtml(descriptionHtml);
          results.push(
            createEmptyJob({
              externalId: link || `${company}-${role}`.slice(0, 120),
              title: role,
              company,
              location: region || 'Remote',
              employmentType: detectEmploymentType(title) || 'full-time',
              skills: extractSkillsFromText(description),
              description,
              descriptionHtml: descriptionHtml || null,
              postedAt: pubDate ? new Date(pubDate) : null,
              source: this.slug,
              applyUrl: link,
              ...detectWorkMode('remote', { remote: true }),
              isInternship: /intern/i.test(title),
            }),
          );
        });
      } catch (err) {
        console.warn(`[weworkremotely] feed failed: ${err.message}`);
      }
    }

    return results.slice(0, limit);
  }
}
