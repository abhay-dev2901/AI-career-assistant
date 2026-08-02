import { GoogleGenerativeAI } from '@google/generative-ai';
import prisma from '../../lib/prisma.js';
import { clamp, cosineSimilarity } from '../utils/normalize.js';
import { toPublicJob } from '../dto/job.dto.js';
import { listJobsFromDb } from './jobRepository.service.js';

/**
 * Weighted scoring:
 * 30% skills/technologies, 15% experience, 15% embedding/keyword,
 * 15% location preference, 10% internship preference, 10% salary preference, 5% projects
 */

function overlapScore(resumeItems = [], jobItems = []) {
  if (!jobItems.length) return 50;
  const r = resumeItems.map((s) => String(s).toLowerCase());
  const j = jobItems.map((s) => String(s).toLowerCase());
  let hits = 0;
  for (const skill of j) {
    if (r.some((x) => x.includes(skill) || skill.includes(x))) hits += 1;
  }
  return clamp((hits / j.length) * 100);
}

function keywordScore(resumeText, jobText) {
  const stop = new Set(['the', 'and', 'for', 'with', 'you', 'our', 'are', 'this', 'that']);
  const tokens = (jobText || '')
    .toLowerCase()
    .split(/[^a-z0-9+#.-]+/)
    .filter((t) => t.length > 2 && !stop.has(t));
  if (!tokens.length) return 40;
  const resume = (resumeText || '').toLowerCase();
  let hits = 0;
  for (const t of tokens.slice(0, 40)) {
    if (resume.includes(t)) hits += 1;
  }
  return clamp((hits / Math.min(tokens.length, 40)) * 100);
}

export function scoreJobAgainstProfile(profile, job, embeddingScore = null) {
  const resumeSkills = profile.skills || [];
  const jobSkills = job.skills?.length ? job.skills : [];
  const fallbackSkills = extractFallbackSkills(job);
  const effectiveSkills = jobSkills.length ? jobSkills : fallbackSkills;

  const skills = overlapScore(resumeSkills, effectiveSkills);
  const experience = experienceScore(profile, job);
  const projects = projectsScore(profile, job);
  const keyword = embeddingScore != null
    ? clamp(embeddingScore * 100)
    : keywordScore(profile.rawText || '', `${job.title} ${job.description || ''}`);
  const location = locationPreferenceScore(profile, job);
  const internship = internshipPreferenceScore(profile, job);
  const salary = salaryPreferenceScore(profile, job);

  const matchScore = clamp(
    skills * 0.3 +
      experience * 0.15 +
      keyword * 0.15 +
      location * 0.15 +
      internship * 0.1 +
      salary * 0.1 +
      projects * 0.05,
  );

  const matchingSkills = effectiveSkills.filter((s) =>
    resumeSkills.some(
      (r) =>
        r.toLowerCase().includes(String(s).toLowerCase()) ||
        String(s).toLowerCase().includes(r.toLowerCase()),
    ),
  );
  const missingSkills = effectiveSkills.filter((s) => !matchingSkills.includes(s)).slice(0, 8);

  return {
    matchScore,
    matchingSkills,
    missingSkills,
    components: { skills, experience, projects, keyword, location, internship, salary },
  };
}

function locationPreferenceScore(profile, job) {
  const preferred = (profile.location || '').toLowerCase();
  const jobLoc = (job.location || '').toLowerCase();
  if (!preferred) {
    // Default India-focused ranking for this product
    if (/india|bangalore|bengaluru|hyderabad|pune|gurgaon|gurugram|noida|chennai|mumbai|delhi|ncr/.test(jobLoc)) {
      return 90;
    }
    if (job.remote) return 75;
    return 45;
  }
  if (jobLoc && preferred && (jobLoc.includes(preferred) || preferred.includes(jobLoc))) return 95;
  if (job.remote) return 80;
  return 40;
}

function internshipPreferenceScore(profile, job) {
  const years = profile.yearsExperience || 0;
  const wantsIntern = years <= 2 || (profile.preferredEmployment || []).includes('internship');
  const isIntern = job.isInternship || /intern/i.test(job.title || '') || /intern/i.test(job.employmentType || '');
  if (wantsIntern && isIntern) return 95;
  if (wantsIntern && /new\s*grad|fresher|junior|entry/i.test(job.title || '')) return 85;
  if (!wantsIntern && isIntern) return 35;
  if (!wantsIntern && /senior|staff|lead|principal/i.test(job.title || '')) return 90;
  return 60;
}

function salaryPreferenceScore(profile, job) {
  const minWanted = profile.minSalary || 0;
  if (!minWanted) {
    if (job.salaryMin || job.salaryMax || job.salaryRaw) return 70;
    return 50;
  }
  const jobMax = job.salaryMax || job.salaryMin || 0;
  if (!jobMax) return 45;
  if (jobMax >= minWanted) return 90;
  if (jobMax >= minWanted * 0.8) return 65;
  return 30;
}

function extractFallbackSkills(job) {
  const known = [
    'react', 'node.js', 'typescript', 'javascript', 'python', 'aws', 'docker',
    'kubernetes', 'postgresql', 'mongodb', 'next.js', 'java', 'go',
  ];
  const hay = `${job.title} ${job.description || ''}`.toLowerCase();
  return known.filter((k) => hay.includes(k));
}

function experienceScore(profile, job) {
  const years = profile.yearsExperience || 0;
  const text = `${job.title} ${job.experience || ''} ${job.description || ''}`.toLowerCase();
  if (/intern|entry|junior|graduate/.test(text)) return years <= 2 ? 90 : 70;
  if (/senior|staff|lead|principal/.test(text)) return years >= 4 ? 90 : years >= 2 ? 65 : 40;
  if (/mid|intermediate/.test(text)) return years >= 2 ? 85 : 55;
  return years >= 1 ? 75 : 55;
}

function projectsScore(profile, job) {
  const projects = profile.projects || [];
  if (!projects.length) return 50;
  const hay = `${job.title} ${job.description || ''}`.toLowerCase();
  let hits = 0;
  for (const p of projects) {
    const tokens = String(p).toLowerCase().split(/\W+/).filter((t) => t.length > 3);
    if (tokens.some((t) => hay.includes(t))) hits += 1;
  }
  return clamp(40 + (hits / Math.max(projects.length, 1)) * 60);
}

function educationScore(profile, job) {
  const edu = (profile.education || []).join(' ').toLowerCase();
  const text = (job.description || '').toLowerCase();
  if (!text.includes('degree') && !text.includes('bachelor') && !text.includes('master')) return 70;
  if (!edu) return 45;
  if (text.includes('master') && edu.includes('master')) return 95;
  if (text.includes('bachelor') && (edu.includes('bachelor') || edu.includes('b.tech') || edu.includes('bs'))) return 90;
  return 60;
}

export async function loadUserProfile(userId) {
  const user = await prisma.user.findUnique({ where: { id: Number(userId) } });
  if (!user) return null;

  // Latest resume analysis strengths as proxy for profile enrichment
  const analyses = await prisma.resumeAnalysis.findMany({
    where: { userId: String(userId) },
    orderBy: { createdAt: 'desc' },
    take: 3,
  });

  const prefs = await prisma.userPreferences.findUnique({
    where: { userId: Number(userId) },
  }).catch(() => null);

  const strengths = analyses.flatMap((a) => (Array.isArray(a.strengths) ? a.strengths : []));
  const skills = [...new Set([...(user.skills || []), ...(prefs?.skills || []), ...strengths.map(String)])];

  return {
    userId: user.id,
    skills,
    yearsExperience: estimateYears(user.bio || ''),
    projects: strengths.slice(0, 5),
    education: [],
    location: prefs?.preferredLocations?.[0] || user.location,
    minSalary: prefs?.minSalary || null,
    preferredEmployment: prefs?.employmentTypes || [],
    rawText: `${user.bio || ''} ${skills.join(' ')} ${analyses.map((a) => a.assessment).join(' ')}`,
    firstName: user.firstName,
  };
}

function estimateYears(text) {
  const m = String(text).match(/(\d+)\+?\s*years?/i);
  return m ? Number(m[1]) : 2;
}

async function tryEmbed(text) {
  try {
    if (!process.env.GEMINI_API_KEY) return null;
    // Direct Gemini call (no ResumeMatcher 4.5s delay) for recommendation batches
    const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = client.getGenerativeModel({ model: 'gemini-embedding-001' });
    const result = await model.embedContent({
      content: { role: 'user', parts: [{ text: String(text).slice(0, 6000) }] },
    });
    return result.embedding?.values || null;
  } catch (err) {
    console.warn('[recommend] embedding skipped:', err.message);
    return null;
  }
}

export async function generateRecommendations(userId, { limit = 20, refresh = false } = {}) {
  const profile = await loadUserProfile(userId);
  if (!profile) throw new Error('User not found');

  if (!refresh) {
    const existing = await prisma.recommendedJob.findMany({
      where: { userId: Number(userId) },
      include: { job: true },
      orderBy: { matchScore: 'desc' },
      take: Number(limit) || 20,
    });
    if (existing.length) {
      return existing.map((r) =>
        toPublicJob(r.job, {
          matchScore: r.matchScore,
          matchingSkills: r.matchingSkills,
          missingSkills: r.missingSkills,
          whyFits: r.whyFits,
          howToImprove: r.howToImprove,
          salaryEstimate: r.salaryEstimate,
          seniority: r.seniority,
        }),
      );
    }
  }

  const { items: jobs } = await listJobsFromDb({}, { take: 120, skip: 0 });
  if (!jobs.length) {
    return [];
  }

  const resumeEmbedding =
    process.env.ENABLE_JOB_EMBEDDINGS === 'true'
      ? await tryEmbed(profile.rawText || profile.skills.join(' '))
      : null;

  const scored = [];
  for (const job of jobs) {
    let embScore = null;
    if (resumeEmbedding && process.env.ENABLE_JOB_EMBEDDINGS === 'true') {
      const jobEmb = await tryEmbed(`${job.title}\n${job.description}`.slice(0, 4000));
      if (jobEmb) embScore = cosineSimilarity(resumeEmbedding, jobEmb);
    }
    const result = scoreJobAgainstProfile(profile, job, embScore);
    const whyFits = buildWhyFits(result, job);
    const howToImprove = buildHowToImprove(result.missingSkills);
    const salaryEstimate =
      job.salaryRaw ||
      (job.salaryMin || job.salaryMax
        ? `${job.salaryMin || '?'} - ${job.salaryMax || '?'} ${job.salaryCurrency || 'USD'}`
        : estimateSalaryBand(job));

    scored.push({
      job,
      ...result,
      whyFits,
      howToImprove,
      salaryEstimate,
      seniority: detectSeniority(job),
    });
  }

  scored.sort((a, b) => b.matchScore - a.matchScore);
  const top = scored.slice(0, Math.min(Number(limit) || 20, 40));

  // Persist
  for (const item of top) {
    await prisma.recommendedJob.upsert({
      where: {
        userId_jobId: { userId: Number(userId), jobId: item.job.id },
      },
      update: {
        matchScore: item.matchScore,
        matchingSkills: item.matchingSkills,
        missingSkills: item.missingSkills,
        whyFits: item.whyFits,
        howToImprove: item.howToImprove,
        salaryEstimate: item.salaryEstimate,
        seniority: item.seniority,
        reasoning: item.components,
      },
      create: {
        userId: Number(userId),
        jobId: item.job.id,
        matchScore: item.matchScore,
        matchingSkills: item.matchingSkills,
        missingSkills: item.missingSkills,
        whyFits: item.whyFits,
        howToImprove: item.howToImprove,
        salaryEstimate: item.salaryEstimate,
        seniority: item.seniority,
        reasoning: item.components,
      },
    });
  }

  return top.map((item) =>
    toPublicJob(item.job, {
      matchScore: item.matchScore,
      matchingSkills: item.matchingSkills,
      missingSkills: item.missingSkills,
      whyFits: item.whyFits,
      howToImprove: item.howToImprove,
      salaryEstimate: item.salaryEstimate,
      seniority: item.seniority,
    }),
  );
}

export function buildWhyFits(result, job) {
  const parts = [];
  if (result.matchingSkills?.length) {
    parts.push(`Strong overlap on ${result.matchingSkills.slice(0, 4).join(', ')}.`);
  }
  if (job.remote) parts.push('Role supports remote work.');
  if (result.components?.location >= 80) parts.push('Location aligns with your preferences.');
  if (job.isInternship || /intern/i.test(job.title || '')) {
    parts.push('Good early-career / internship fit.');
  }
  parts.push(`Overall profile fit scored ${result.matchScore}%.`);
  return parts.join(' ');
}

export function buildHowToImprove(missing = []) {
  if (!missing.length) {
    return 'Your profile already covers the core requirements — tailor your resume bullets to this JD.';
  }
  return `Add or highlight: ${missing.slice(0, 5).join(', ')}. Consider a short project or certification covering the top gaps.`;
}

export function detectSeniority(job) {
  const t = `${job.title} ${job.experience || ''}`.toLowerCase();
  if (/intern/.test(t)) return 'Intern';
  if (/new\s*grad|fresher|graduate/.test(t)) return 'New Grad';
  if (/junior|entry/.test(t)) return 'Junior';
  if (/senior|sr/.test(t)) return 'Senior';
  if (/lead|staff|principal/.test(t)) return 'Lead';
  return 'Mid';
}

export function estimateSalaryBand(job) {
  const seniority = detectSeniority(job);
  const india = /india|bangalore|bengaluru|hyderabad|pune|gurgaon|noida|chennai|mumbai|delhi/i.test(
    job.location || '',
  );
  if (india || job.salaryCurrency === 'INR') {
    const bands = {
      Intern: '₹15k–₹50k/mo',
      'New Grad': '₹6–12 LPA',
      Junior: '₹8–15 LPA',
      Mid: '₹15–30 LPA',
      Senior: '₹30–50 LPA',
      Lead: '₹45–80 LPA',
    };
    return bands[seniority] || '₹12–25 LPA';
  }
  const bands = {
    Intern: '$40k–$70k',
    'New Grad': '$70k–$110k',
    Junior: '$70k–$110k',
    Mid: '$110k–$150k',
    Senior: '$150k–$200k',
    Lead: '$180k–$250k',
  };
  return bands[seniority] || '$100k–$160k';
}

export async function generateJobAssist(jobId, type, userId) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw new Error('Job not found');
  const profile = await loadUserProfile(userId);

  const prompts = {
    'resume-improvements': `Give 5 concrete resume bullet improvements for applying to "${job.title}" at ${job.companyName}. Job skills: ${(job.skills || []).join(', ')}. Candidate skills: ${(profile?.skills || []).join(', ')}.`,
    'cover-letter': `Write a concise 180-word cover letter for ${profile?.firstName || 'the candidate'} applying to ${job.title} at ${job.companyName}.`,
    'cold-email': `Write a short cold email (under 120 words) to a hiring manager for ${job.title} at ${job.companyName}.`,
    'linkedin-outreach': `Write a LinkedIn connection/outreach message (under 300 characters) for ${job.title} at ${job.companyName}.`,
    'interview-questions': `List 8 likely interview questions for ${job.title} at ${job.companyName}, with a one-line tip for each.`,
    'company-insights': `Summarize what a candidate should know about interviewing for ${job.title} at ${job.companyName} based on the role description.`,
    'learning-roadmap': `Create a 30-day learning roadmap to close skill gaps for ${job.title}. Missing focus: ${(job.skills || []).join(', ')}.`,
  };

  const prompt = prompts[type];
  if (!prompt) throw new Error('Invalid assist type');

  if (!process.env.GEMINI_API_KEY) {
    return { type, content: fallbackAssist(type, job, profile) };
  }

  try {
    const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = client.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
    const result = await model.generateContent({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${prompt}\n\nJob description:\n${String(job.description).slice(0, 3500)}`,
            },
          ],
        },
      ],
    });
    const content = result.response?.text?.() || fallbackAssist(type, job, profile);
    return { type, content };
  } catch (err) {
    console.warn('[assist]', err.message);
    return { type, content: fallbackAssist(type, job, profile) };
  }
}

function fallbackAssist(type, job, profile) {
  const name = profile?.firstName || 'there';
  switch (type) {
    case 'cover-letter':
      return `Dear Hiring Manager,\n\nI'm excited to apply for the ${job.title} role at ${job.companyName}. My background in ${(profile?.skills || []).slice(0, 4).join(', ') || 'software engineering'} aligns well with your needs. I'd love to contribute and grow with your team.\n\nBest regards,\n${name}`;
    case 'cold-email':
      return `Hi — I'm ${name}, interested in the ${job.title} role at ${job.companyName}. I bring experience with ${(profile?.skills || []).slice(0, 3).join(', ') || 'modern web stacks'}. Would you be open to a quick chat?`;
    case 'linkedin-outreach':
      return `Hi! Impressed by ${job.companyName}'s work. I'm exploring the ${job.title} role and would love to connect.`;
    default:
      return `Focus on aligning your resume with ${job.title} at ${job.companyName}. Highlight: ${(job.skills || []).slice(0, 5).join(', ') || 'core stack skills'}.`;
  }
}
