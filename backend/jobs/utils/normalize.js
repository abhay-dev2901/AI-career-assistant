import crypto from 'crypto';

let sanitizeHtmlFn = null;
async function getSanitizeHtml() {
  if (sanitizeHtmlFn) return sanitizeHtmlFn;
  const mod = await import('sanitize-html');
  sanitizeHtmlFn = mod.default;
  return sanitizeHtmlFn;
}

export function stripHtml(html = '') {
  return String(html)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function sanitizeDescriptionHtml(html = '') {
  const sanitizeHtml = await getSanitizeHtml();
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2']),
    allowedAttributes: {
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
  });
}

export function normalizeWhitespace(text = '') {
  return String(text).replace(/\s+/g, ' ').trim();
}

export function normalizeCompany(name = '') {
  return normalizeWhitespace(name)
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|company|co)\b\.?/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitle(title = '') {
  return normalizeWhitespace(title)
    .toLowerCase()
    .replace(/\b(sr|jr)\b\.?/g, (m) => (m.startsWith('s') ? 'senior' : 'junior'))
    .replace(/[^a-z0-9+#.\s/-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUrl(url = '') {
  try {
    const u = new URL(url);
    u.hash = '';
    u.search = '';
    return u.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return String(url || '').trim().toLowerCase();
  }
}

export function jobFingerprint({ title, company, applyUrl, description }) {
  const payload = [
    normalizeTitle(title),
    normalizeCompany(company),
    normalizeUrl(applyUrl),
    normalizeWhitespace(description || '').slice(0, 280).toLowerCase(),
  ].join('|');

  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function detectWorkMode(text = '', flags = {}) {
  const t = String(text).toLowerCase();
  const remote =
    flags.remote === true ||
    /\bremote\b|\bwork from home\b|\bwfh\b|\banywhere\b/.test(t);
  const hybrid = flags.hybrid === true || /\bhybrid\b/.test(t);
  const onsite =
    flags.onsite === true ||
    (!remote && !hybrid && /\bonsite\b|\bon-site\b|\bin office\b/.test(t));

  return {
    remote,
    hybrid,
    onsite: onsite || (!remote && !hybrid),
  };
}

export function detectEmploymentType(text = '') {
  const t = String(text).toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'internship';
  if (/\bnew\s*grad|graduate\s*program|campus\s*hire|fresher\b/.test(t)) return 'full-time';
  if (/\bcontract\b|\bcontractor\b|\bfreelance\b/.test(t)) return 'contract';
  if (/\bpart[- ]time\b/.test(t)) return 'part-time';
  if (/\bfull[- ]time\b|\bpermanent\b/.test(t)) return 'full-time';
  return null;
}

export function detectInternshipKind(text = '', { remote = false } = {}) {
  const t = String(text).toLowerCase();
  if (!/\bintern(ship)?\b/.test(t)) return null;
  if (/\bsummer\b/.test(t)) return 'summer';
  if (/\bwinter\b/.test(t)) return 'winter';
  if (/\bpaid\b/.test(t)) return 'paid';
  if (remote || /\bremote\b|\bwfh\b/.test(t)) return 'remote';
  return 'internship';
}

/** Indian tech hubs + remote-India signals for ranking / filters. */
export const INDIA_LOCATION_TOKENS = [
  'india',
  'indian',
  'bangalore',
  'bengaluru',
  'hyderabad',
  'pune',
  'gurgaon',
  'gurugram',
  'noida',
  'chennai',
  'mumbai',
  'delhi',
  'ncr',
  'remote india',
  'india remote',
  'work from india',
];

export function isIndiaRelevant(job = {}) {
  const hay = `${job.location || ''} ${job.title || ''} ${job.description || ''}`.toLowerCase();
  return INDIA_LOCATION_TOKENS.some((t) => hay.includes(t));
}

export function normalizeLocation(location = '') {
  const raw = normalizeWhitespace(location);
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const aliases = {
    bengaluru: 'Bangalore',
    bangalore: 'Bangalore',
    gurugram: 'Gurgaon',
    gurgaon: 'Gurgaon',
    'new delhi': 'Delhi NCR',
    delhi: 'Delhi NCR',
    ncr: 'Delhi NCR',
    'delhi ncr': 'Delhi NCR',
  };
  for (const [key, label] of Object.entries(aliases)) {
    if (lower.includes(key)) {
      if (lower.includes('remote')) return `${label} / Remote`;
      return label;
    }
  }
  if (/\bremote\b/.test(lower) && /\bindia\b/.test(lower)) return 'Remote India';
  return raw;
}

export function extractSkillsFromText(text = '', limit = 20) {
  const known = [
    'react', 'next.js', 'node.js', 'typescript', 'javascript', 'python', 'java',
    'go', 'golang', 'rust', 'aws', 'gcp', 'azure', 'docker', 'kubernetes',
    'postgresql', 'mongodb', 'redis', 'graphql', 'rest', 'tailwind', 'prisma',
    'django', 'flask', 'fastapi', 'spring', 'kafka', 'spark', 'tensorflow',
    'pytorch', 'llm', 'rag', 'langchain', 'pinecone', 'openai', 'gemini',
    'c++', 'kotlin', 'swift', 'flutter', 'react native', 'android', 'ios',
    'machine learning', 'deep learning', 'nlp', 'computer vision', 'sql',
    'system design', 'microservices', 'ci/cd', 'git',
  ];
  const lower = String(text).toLowerCase();
  return known.filter((s) => lower.includes(s)).slice(0, limit);
}

export function parseSalary(raw) {
  if (!raw) return { salaryMin: null, salaryMax: null, salaryCurrency: 'USD', salaryRaw: null };
  if (typeof raw === 'object') {
    return {
      salaryMin: raw.min ?? raw.salaryMin ?? null,
      salaryMax: raw.max ?? raw.salaryMax ?? null,
      salaryCurrency: raw.currency || 'USD',
      salaryRaw: raw.raw || null,
    };
  }

  const text = String(raw);
  const currency =
    text.includes('₹') || /inr|lpa|lakhs?/i.test(text)
      ? 'INR'
      : text.includes('€')
        ? 'EUR'
        : text.includes('£')
          ? 'GBP'
          : 'USD';

  // Indian LPA (lakhs per annum) → absolute INR
  const lpa = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:-|–|to)?\s*(\d+(?:\.\d+)?)?\s*(?:lpa|lakhs?)/gi)];
  if (lpa.length) {
    const min = Math.round(parseFloat(lpa[0][1]) * 100000);
    const max = lpa[0][2] ? Math.round(parseFloat(lpa[0][2]) * 100000) : min;
    return { salaryMin: min, salaryMax: max, salaryCurrency: 'INR', salaryRaw: text };
  }

  const nums = [...text.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s*(k|m)?/gi)].map((m) => {
    let n = parseFloat(m[1]);
    const suffix = (m[2] || '').toLowerCase();
    if (suffix === 'k') n *= 1000;
    if (suffix === 'm') n *= 1000000;
    return Math.round(n);
  });

  if (!nums.length) return { salaryMin: null, salaryMax: null, salaryCurrency: currency, salaryRaw: text };
  return {
    salaryMin: nums[0] || null,
    salaryMax: nums[1] || nums[0] || null,
    salaryCurrency: currency,
    salaryRaw: text,
  };
}

export function encodeCursor(payload) {
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

export function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function cosineSimilarity(a = [], b = []) {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function clamp(n, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(n)));
}
