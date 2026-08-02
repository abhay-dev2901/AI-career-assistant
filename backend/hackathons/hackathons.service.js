/**
 * Hackathon aggregation from public feeds only.
 * Sources: MLH season JSON, Devpost public listing pages (lightweight), curated Unstop/Devfolio links.
 */

import * as cheerio from 'cheerio';
import { cacheGet, cacheSet } from '../jobs/services/cache.service.js';

const CACHE_KEY = 'hackathons:v1';
const CACHE_TTL = 60 * 60; // 1 hour

function emptyHackathon(overrides = {}) {
  return {
    id: null,
    name: '',
    organizer: null,
    prize: null,
    deadline: null,
    startsAt: null,
    endsAt: null,
    mode: null, // online | offline | hybrid
    registrationUrl: '',
    technologies: [],
    eligibility: null,
    location: null,
    source: '',
    imageUrl: null,
    ...overrides,
  };
}

async function fetchJson(url, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CareerAI/1.0 (hackathon aggregator)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CareerAI/1.0 (hackathon aggregator)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** MLH publishes season event JSON publicly. */
async function fromMlh() {
  const years = [2026, 2025];
  const seasons = ['spring', 'fall', 'eu-spring', 'eu-fall'];
  const events = [];

  await Promise.all(
    years.flatMap((year) =>
      seasons.map(async (season) => {
        try {
          const url = `https://mlh.io/seasons/${year}-${season}/events.json`;
          const data = await fetchJson(url);
          const list = Array.isArray(data) ? data : data?.events || [];
          for (const e of list) {
            events.push(
              emptyHackathon({
                id: `mlh-${e.id || e.name}`,
                name: e.name || e.title,
                organizer: e.organizer || 'MLH',
                prize: e.prize || null,
                deadline: e.end_date || e.ends_at || null,
                startsAt: e.start_date || e.starts_at || null,
                endsAt: e.end_date || e.ends_at || null,
                mode: /virtual|online/i.test(`${e.location || ''} ${e.type || ''}`)
                  ? 'online'
                  : e.hybrid
                    ? 'hybrid'
                    : 'offline',
                registrationUrl: e.url || e.registration_url || e.website || 'https://mlh.io/seasons',
                technologies: [],
                eligibility: e.eligibility || 'Students / MLH community',
                location: e.location || e.city || null,
                source: 'mlh',
                imageUrl: e.image_url || e.logo || null,
              }),
            );
          }
        } catch {
          // season may not exist
        }
      }),
    ),
  );

  return events;
}

/** Devpost public hackathons listing (HTML). */
async function fromDevpost() {
  try {
    const html = await fetchText('https://devpost.com/hackathons?status[]=upcoming&status[]=open');
    const $ = cheerio.load(html);
    const events = [];

    $('a[href*="/hackathons/"], .hackathon-tile, .challenge-tile').each((_, el) => {
      const $el = $(el);
      const href = $el.attr('href') || $el.find('a').attr('href') || '';
      const name = ($el.find('h2,h3,.title').first().text() || $el.text() || '').trim();
      if (!name || name.length < 4 || !href) return;
      const url = href.startsWith('http') ? href : `https://devpost.com${href}`;
      const prize = ($el.find('.prize, .challenge-prize').text() || '').trim() || null;
      const location = ($el.find('.location, .host-location').text() || '').trim() || null;
      const mode = /online|virtual/i.test($el.text()) ? 'online' : location ? 'offline' : 'hybrid';

      events.push(
        emptyHackathon({
          id: `devpost-${url}`,
          name: name.slice(0, 140),
          organizer: 'Devpost',
          prize,
          deadline: null,
          mode,
          registrationUrl: url,
          technologies: [],
          eligibility: 'Open (see event page)',
          location,
          source: 'devpost',
        }),
      );
    });

    const seen = new Set();
    return events.filter((e) => {
      if (seen.has(e.registrationUrl)) return false;
      seen.add(e.registrationUrl);
      return true;
    }).slice(0, 40);
  } catch (err) {
    console.warn('[hackathons:devpost]', err.message);
    return [];
  }
}

/**
 * Curated Indian / student hackathon discovery links (no scraping behind login walls).
 * Points users to Unstop / Devfolio / HackerEarth public pages.
 */
function curatedIndiaEvents() {
  return [
    emptyHackathon({
      id: 'curated-unstop',
      name: 'Unstop Hackathons & Challenges',
      organizer: 'Unstop',
      prize: 'Varies by event',
      deadline: null,
      mode: 'hybrid',
      registrationUrl: 'https://unstop.com/hackathons',
      technologies: ['All stacks'],
      eligibility: 'Students & professionals (event-specific)',
      location: 'India / Online',
      source: 'unstop',
    }),
    emptyHackathon({
      id: 'curated-devfolio',
      name: 'Devfolio Hackathons',
      organizer: 'Devfolio',
      prize: 'Varies by event',
      deadline: null,
      mode: 'hybrid',
      registrationUrl: 'https://devfolio.co/hackathons',
      technologies: ['Web', 'Mobile', 'Blockchain', 'AI'],
      eligibility: 'Students & builders',
      location: 'India / Online',
      source: 'devfolio',
    }),
    emptyHackathon({
      id: 'curated-hackerearth',
      name: 'HackerEarth Hackathons',
      organizer: 'HackerEarth',
      prize: 'Varies by event',
      deadline: null,
      mode: 'online',
      registrationUrl: 'https://www.hackerearth.com/challenges/hackathon/',
      technologies: ['DSA', 'Full Stack', 'AI/ML'],
      eligibility: 'Open / company-sponsored',
      location: 'Online',
      source: 'hackerearth',
    }),
  ];
}

function filterHackathons(events, filters = {}) {
  let result = [...events];
  const q = (filters.keyword || '').toLowerCase().trim();
  if (q) {
    result = result.filter((e) =>
      `${e.name} ${e.organizer} ${e.technologies?.join(' ')} ${e.location || ''}`
        .toLowerCase()
        .includes(q),
    );
  }
  if (filters.mode) {
    const m = String(filters.mode).toLowerCase();
    result = result.filter((e) => (e.mode || '').toLowerCase() === m);
  }
  if (filters.source) {
    result = result.filter((e) => e.source === filters.source);
  }
  return result;
}

export async function searchHackathons(filters = {}) {
  const cached = await cacheGet(CACHE_KEY);
  let events;
  let fromCache = false;

  if (cached?.events?.length) {
    events = cached.events;
    fromCache = true;
  } else {
    const [mlh, devpost] = await Promise.all([fromMlh(), fromDevpost()]);
    const merged = [...mlh, ...devpost, ...curatedIndiaEvents()];
    const seen = new Set();
    events = merged.filter((e) => {
      const key = `${(e.name || '').toLowerCase()}::${e.registrationUrl}`;
      if (!e.name || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    await cacheSet(CACHE_KEY, { events, at: Date.now() }, CACHE_TTL);
  }

  const filtered = filterHackathons(events, filters);
  return {
    hackathons: filtered,
    meta: { fromCache, total: filtered.length, cacheTtlSeconds: CACHE_TTL },
  };
}
