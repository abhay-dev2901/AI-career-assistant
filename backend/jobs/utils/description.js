import * as cheerio from 'cheerio';
import { sanitizeDescriptionHtml, stripHtml, normalizeWhitespace } from './normalize.js';

const SECTION_ALIASES = {
  about: [
    'about',
    'about the role',
    'about the job',
    'about us',
    'the role',
    'overview',
    'job description',
    'who we are',
    'company',
  ],
  responsibilities: [
    'responsibilities',
    'what you will do',
    "what you'll do",
    'what youll do',
    'you will',
    'role responsibilities',
    'key responsibilities',
    'duties',
    'day to day',
    'in this role',
  ],
  requirements: [
    'requirements',
    'qualifications',
    'what we look for',
    'must have',
    'minimum qualifications',
    'required skills',
    'you have',
    'who you are',
    'basic qualifications',
  ],
  preferred: [
    'preferred',
    'nice to have',
    'bonus',
    'preferred qualifications',
    'preferred skills',
    'good to have',
    'plus',
  ],
  benefits: [
    'benefits',
    'perks',
    'what we offer',
    'compensation and benefits',
    'why join',
    'our offer',
  ],
  salary: [
    'salary',
    'compensation',
    'pay',
    'ctc',
    'package',
    'remuneration',
  ],
};

function matchSectionKey(heading) {
  const h = normalizeWhitespace(heading).toLowerCase().replace(/[:\-–—|]+$/g, '');
  for (const [key, aliases] of Object.entries(SECTION_ALIASES)) {
    if (aliases.some((a) => h === a || h.startsWith(a) || h.includes(a))) return key;
  }
  return null;
}

function blockToMarkdown($el) {
  const tag = ($el.prop('tagName') || '').toLowerCase();
  if (tag === 'ul' || tag === 'ol') {
    const items = [];
    $el.find('> li').each((_, li) => {
      const text = normalizeWhitespace(cheerio.load(li).text());
      if (text) items.push(`• ${text}`);
    });
    return items.join('\n');
  }
  if (/^h[1-6]$/.test(tag)) {
    const text = normalizeWhitespace($el.text());
    return text ? `\n## ${text}\n` : '';
  }
  if (tag === 'br') return '\n';
  const text = normalizeWhitespace($el.text());
  return text;
}

/**
 * Convert HTML (or plain text) into clean readable text with paragraphs/bullets.
 */
export function htmlToReadableText(input = '') {
  const raw = String(input || '');
  if (!raw.trim()) return '';

  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (!looksLikeHtml) {
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const $ = cheerio.load(raw);
  $('script, style, noscript, iframe, svg').remove();
  $('[style]').removeAttr('style');
  $('*').each((_, el) => {
    const attribs = el.attribs || {};
    for (const attr of Object.keys(attribs)) {
      if (attr.startsWith('on') || attr === 'class' || attr === 'id') {
        $(el).removeAttr(attr);
      }
    }
  });

  const parts = [];
  const root = $('body').length ? $('body') : $.root();

  root.children().each((_, el) => {
    const $el = $(el);
    const md = blockToMarkdown($el);
    if (md) parts.push(md);

    // Nested blocks not covered by direct children walk for deep trees
    if (!['ul', 'ol', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'section'].includes(($el.prop('tagName') || '').toLowerCase())) {
      return;
    }
  });

  // Fallback: walk all block-ish nodes if children walk yielded little
  if (parts.join('').trim().length < 40) {
    const fallback = [];
    root.find('h1,h2,h3,h4,h5,h6,p,li').each((_, el) => {
      const $el = $(el);
      const tag = ($el.prop('tagName') || '').toLowerCase();
      const text = normalizeWhitespace($el.text());
      if (!text) return;
      if (/^h[1-6]$/.test(tag)) fallback.push(`\n## ${text}\n`);
      else if (tag === 'li') fallback.push(`• ${text}`);
      else fallback.push(text);
    });
    if (fallback.length) {
      return fallback.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    return stripHtml(raw);
  }

  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extract common JD sections from HTML or readable text.
 */
export function extractDescriptionSections(input = '') {
  const sections = {
    about: null,
    responsibilities: null,
    requirements: null,
    preferred: null,
    benefits: null,
    salary: null,
  };

  const raw = String(input || '');
  if (!raw.trim()) return sections;

  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  const buckets = new Map();
  let current = 'about';

  if (looksLikeHtml) {
    const $ = cheerio.load(raw);
    $('script, style, noscript').remove();
    const nodes = $('h1,h2,h3,h4,h5,h6,p,li,strong,b').toArray();

    for (const el of nodes) {
      const $el = $(el);
      const tag = ($el.prop('tagName') || '').toLowerCase();
      const text = normalizeWhitespace($el.text());
      if (!text) continue;

      if (/^h[1-6]$/.test(tag) || tag === 'strong' || tag === 'b') {
        const key = matchSectionKey(text);
        if (key) {
          current = key;
          continue;
        }
        // Bold one-liners that look like headings
        if ((tag === 'strong' || tag === 'b') && text.length < 60 && matchSectionKey(text)) {
          current = matchSectionKey(text);
          continue;
        }
      }

      const line = tag === 'li' ? `• ${text}` : text;
      if (!buckets.has(current)) buckets.set(current, []);
      buckets.get(current).push(line);
    }
  } else {
    const lines = raw.split(/\n+/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const heading = trimmed.replace(/^#+\s*/, '').replace(/[:\-–—]+$/, '');
      const key = matchSectionKey(heading);
      if (key && heading.length < 80) {
        current = key;
        continue;
      }
      if (!buckets.has(current)) buckets.set(current, []);
      buckets.get(current).push(trimmed);
    }
  }

  for (const [key, lines] of buckets.entries()) {
    if (Object.prototype.hasOwnProperty.call(sections, key)) {
      const text = [...new Set(lines)].join('\n').trim();
      if (text) sections[key] = text;
    }
  }

  return sections;
}

export function descriptionPreview(text = '', maxLen = 220) {
  const clean = normalizeWhitespace(String(text || '').replace(/\n+/g, ' '));
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

/**
 * Full normalization pipeline for provider → API.
 */
export async function normalizeJobDescription({ description, descriptionHtml } = {}) {
  const sourceHtml = descriptionHtml || ( /<\/?[a-z][\s\S]*>/i.test(description || '') ? description : null);
  const safeHtml = sourceHtml ? await sanitizeDescriptionHtml(sourceHtml) : null;
  const text = htmlToReadableText(safeHtml || description || '');
  const sections = extractDescriptionSections(safeHtml || text);
  const preview = descriptionPreview(text);

  return {
    description: text || stripHtml(description || '') || '',
    descriptionHtml: safeHtml,
    descriptionPreview: preview,
    descriptionSections: sections,
  };
}
