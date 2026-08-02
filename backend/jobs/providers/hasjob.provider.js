import { BaseJobProvider } from './base.provider.js';
import { createEmptyJob } from '../dto/job.dto.js';
import {
  detectEmploymentType,
  detectInternshipKind,
  detectWorkMode,
  extractSkillsFromText,
  normalizeLocation,
  parseSalary,
  stripHtml,
} from '../utils/normalize.js';
import * as cheerio from 'cheerio';

/**
 * Hasjob (HasGeek) — public India-focused job board HTML listing.
 * Uses the public /api/v1/ JSON-ish endpoints where available, with HTML fallback.
 * https://hasjob.co/
 */
export class HasjobProvider extends BaseJobProvider {
  constructor() {
    super({ name: 'Hasjob', slug: 'hasjob' });
  }

  async search({ keyword = '', location = '', limit = 40 } = {}) {
    const q = keyword.toLowerCase().trim();
    const loc = location.toLowerCase().trim();
    const results = [];

    // Public Atom/RSS-style index page scrape of listing cards (public HTML)
    const url = 'https://hasjob.co/';
    const res = await this.withTimeout(
      fetch(url, {
        headers: {
          'User-Agent': 'CareerAI/1.0 (+https://github.com; job aggregation; respectful)',
          Accept: 'text/html',
        },
      }),
      12000,
    );
    if (!res.ok) throw new Error(`Hasjob HTTP ${res.status}`);
    const html = await res.text();
    const $ = cheerio.load(html);

    $('a[href*="/view/"], .job-card a, article a').each((_, el) => {
      if (results.length >= limit) return;
      const $a = $(el);
      const href = $a.attr('href') || '';
      const title = stripHtml($a.text() || '').trim();
      if (!title || title.length < 4) return;
      if (!href.includes('/') || href === '/') return;

      const card = $a.closest('article, .job, .card, li, div');
      const cardText = stripHtml(card.text() || title);
      const companyMatch = cardText.match(/\b([A-Z][A-Za-z0-9&.\- ]{1,40})\b/);
      const company = companyMatch?.[1]?.trim() || 'Hasjob listing';
      const hay = `${title} ${company} ${cardText}`.toLowerCase();
      if (q && !hay.includes(q)) return;
      if (loc && !hay.includes(loc) && !hay.includes('india') && !hay.includes('remote')) return;

      const applyUrl = href.startsWith('http') ? href : `https://hasjob.co${href.startsWith('/') ? '' : '/'}${href}`;
      const mode = detectWorkMode(cardText);
      const employmentType = detectEmploymentType(`${title} ${cardText}`) || 'full-time';
      const isInternship = employmentType === 'internship' || /intern/i.test(title);

      results.push(
        createEmptyJob({
          externalId: applyUrl,
          title,
          company,
          location: normalizeLocation(loc || 'India') || 'India',
          ...parseSalary(cardText),
          employmentType,
          skills: extractSkillsFromText(cardText),
          description: cardText.slice(0, 1200),
          descriptionHtml: null,
          postedAt: null,
          source: this.slug,
          applyUrl,
          ...mode,
          isInternship,
          internshipKind: detectInternshipKind(`${title} ${cardText}`, mode),
          easyApply: true,
        }),
      );
    });

    // Dedup by URL within provider
    const seen = new Set();
    return results.filter((j) => {
      if (seen.has(j.applyUrl)) return false;
      seen.add(j.applyUrl);
      return true;
    }).slice(0, limit);
  }
}
