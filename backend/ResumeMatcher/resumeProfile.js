const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
  "in", "is", "it", "of", "on", "or", "our", "that", "the", "their", "this", "to",
  "we", "will", "with", "you", "your", "about", "across", "also", "can", "into",
  "more", "most", "over", "team", "teams", "work", "working", "role", "candidate",
  "job", "description", "responsibilities", "requirements", "required", "preferred",
]);

const SKILL_ALIASES = [
  ["agentic ai", ["agentic ai", "ai agent", "ai agents", "autonomous agent"]],
  ["llm", ["llm", "llms", "large language model", "large language models"]],
  ["rag", ["rag", "retrieval augmented generation", "retrieval-augmented generation"]],
  ["prompt engineering", ["prompt engineering", "prompt design"]],
  ["langchain", ["langchain"]],
  ["langgraph", ["langgraph"]],
  ["openai", ["openai", "gpt"]],
  ["gemini", ["gemini", "google generative ai"]],
  ["pinecone", ["pinecone"]],
  ["vector database", ["vector database", "vector db", "embeddings", "embedding"]],
  ["python", ["python"]],
  ["javascript", ["javascript", "js"]],
  ["typescript", ["typescript", "ts"]],
  ["react", ["react", "react.js", "reactjs"]],
  ["next.js", ["next.js", "nextjs", "next js"]],
  ["node.js", ["node.js", "nodejs", "node js"]],
  ["express", ["express", "express.js"]],
  ["postgresql", ["postgresql", "postgres", "sql"]],
  ["prisma", ["prisma"]],
  ["mongodb", ["mongodb", "mongo"]],
  ["aws", ["aws", "amazon web services"]],
  ["docker", ["docker"]],
  ["kubernetes", ["kubernetes", "k8s"]],
  ["ci/cd", ["ci/cd", "cicd", "continuous integration"]],
  ["testing", ["testing", "jest", "unit tests", "integration tests"]],
  ["api", ["api", "rest api", "restful"]],
  ["machine learning", ["machine learning", "ml"]],
  ["nlp", ["nlp", "natural language processing"]],
  ["data pipelines", ["data pipeline", "data pipelines", "etl"]],
  ["fine tuning", ["fine tuning", "fine-tuning", "finetuning"]],
];

const SENIORITY_LEVELS = [
  { name: "intern", rank: 0, terms: ["intern", "internship"] },
  { name: "junior", rank: 1, terms: ["junior", "entry level", "entry-level", "graduate"] },
  { name: "mid", rank: 2, terms: ["mid", "mid-level", "software engineer", "developer"] },
  { name: "senior", rank: 3, terms: ["senior", "sr.", "sr "] },
  { name: "lead", rank: 4, terms: ["lead", "principal", "staff", "architect", "manager"] },
];

const TITLE_PATTERNS = [
  "agentic ai engineer",
  "ai engineer",
  "machine learning engineer",
  "full-stack engineer",
  "full stack engineer",
  "backend engineer",
  "frontend engineer",
  "software engineer",
  "software developer",
  "data scientist",
  "data engineer",
  "product manager",
];

const EDUCATION_TERMS = [
  "bachelor", "bachelors", "master", "masters", "phd", "b.tech", "m.tech",
  "computer science", "engineering", "degree",
];

export function normalizeText(text = "") {
  return text.toLowerCase().replace(/[^a-z0-9+#./ -]/g, " ");
}

export function clampScore(score) {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function getSectionText(text, startPatterns, endPatterns = []) {
  const lines = text.split(/\n+/);
  const startIndex = lines.findIndex((line) =>
    startPatterns.some((pattern) => pattern.test(line))
  );

  if (startIndex === -1) return "";

  const sectionLines = [];
  for (let i = startIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (endPatterns.some((pattern) => pattern.test(line))) break;
    sectionLines.push(line);
  }

  return sectionLines.join("\n");
}

function lineIncludesAny(line, terms) {
  const normalized = normalizeText(line);
  return terms.some((term) => normalized.includes(term));
}

function getMatchedSkillAliases(text, aliases) {
  const normalized = normalizeText(text);
  return aliases.some((alias) => normalized.includes(alias));
}

export function extractSkills(text) {
  return SKILL_ALIASES
    .filter(([, aliases]) => getMatchedSkillAliases(text, aliases))
    .map(([skill]) => skill);
}

export function tokenizeKeywords(text) {
  return normalizeText(text)
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word) && !/^\d+$/.test(word));
}

export function getTopKeywords(text, limit = 24) {
  const counts = new Map();
  for (const word of tokenizeKeywords(text)) {
    counts.set(word, (counts.get(word) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}

export function getSeniority(text) {
  const normalized = normalizeText(text);
  const matches = SENIORITY_LEVELS.filter((level) =>
    level.terms.some((term) => normalized.includes(term))
  );
  return matches.sort((a, b) => b.rank - a.rank)[0] || null;
}

export function extractYearsOfExperience(text) {
  const normalized = normalizeText(text);
  const matches = [...normalized.matchAll(/(\d{1,2})\+?\s*(?:years|yrs)\s*(?:of\s*)?(?:experience|exp)?/g)];
  if (!matches.length) return null;
  return Math.max(...matches.map((match) => Number(match[1])));
}

export function extractTitles(text) {
  const normalized = normalizeText(text);
  return TITLE_PATTERNS.filter((title) => normalized.includes(title));
}

export function extractEducation(text) {
  return unique(
    text
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length >= 4 && lineIncludesAny(line, EDUCATION_TERMS))
      .slice(0, 8)
  );
}

export function extractCertifications(text) {
  return unique(
    text
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length >= 4 && lineIncludesAny(line, ["certification", "certified", "certificate"]))
      .slice(0, 8)
  );
}

export function extractStructuredResumeProfile(text) {
  const seniority = getSeniority(text);

  return {
    skills: extractSkills(text),
    titles: extractTitles(text),
    yearsOfExperience: extractYearsOfExperience(text),
    seniority: seniority?.name || null,
    education: extractEducation(text),
    certifications: extractCertifications(text),
    keywords: getTopKeywords(text, 40),
  };
}

export function extractStructuredJobProfile(text) {
  const requiredText = getSectionText(
    text,
    [/^\s*required(?:\s+skills|\s+qualifications|\s+requirements)?\s*:?/i],
    [/^\s*preferred/i, /^\s*nice[- ]to[- ]have/i, /^\s*responsibilities/i]
  );
  const preferredText = getSectionText(
    text,
    [/^\s*preferred(?:\s+skills|\s+qualifications)?\s*:?/i, /^\s*nice[- ]to[- ]have\s*:?/i],
    [/^\s*required/i, /^\s*responsibilities/i]
  );
  const seniority = getSeniority(text);

  return {
    requiredSkills: extractSkills(requiredText || text),
    preferredSkills: extractSkills(preferredText),
    titles: extractTitles(text),
    yearsOfExperience: extractYearsOfExperience(text),
    seniority: seniority?.name || null,
    educationRequirements: extractEducation(text),
    certificationRequirements: extractCertifications(text),
    keywords: getTopKeywords(text, 40),
  };
}

export function mergeResumeProfiles(profiles, fallbackText = "") {
  const fallback = extractStructuredResumeProfile(fallbackText);
  const merged = profiles.reduce(
    (acc, profile) => ({
      skills: unique([...acc.skills, ...(profile.skills || [])]),
      titles: unique([...acc.titles, ...(profile.titles || [])]),
      yearsOfExperience: Math.max(acc.yearsOfExperience || 0, profile.yearsOfExperience || 0) || null,
      seniority: acc.seniority || profile.seniority || null,
      education: unique([...acc.education, ...(profile.education || [])]),
      certifications: unique([...acc.certifications, ...(profile.certifications || [])]),
      keywords: unique([...acc.keywords, ...(profile.keywords || [])]),
    }),
    fallback
  );

  return merged;
}
