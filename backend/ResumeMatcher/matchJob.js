import { GoogleGenerativeAI } from "@google/generative-ai";
import { embedText } from "./embedder.js";
import { getPineconeIndex } from "./pineconeClient.js";
import { prisma } from "../lib/prisma.js";

const MODELS = [
  "gemini-2.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-pro-latest",
  "gemini-flash-latest",
];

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

function getLLM(modelName) {
  const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return client.getGenerativeModel({ model: modelName });
}

async function generateWithRetry(model, prompt, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      return await model.generateContent(prompt);
    } catch (err) {
      if (err.status === 503 && i < retries - 1) {
        console.log(`Model busy, retrying in ${(i + 1) * 5}s...`);
        await new Promise((r) => setTimeout(r, (i + 1) * 5000));
      } else {
        throw err;
      }
    }
  }
}

async function generateWithFallback(prompt) {
  for (const modelName of MODELS) {
    try {
      console.log(`🤖 Trying model: ${modelName}`);
      const model = getLLM(modelName);
      const result = await generateWithRetry(model, prompt);
      console.log(`✅ Success with: ${modelName}`);
      return result;
    } catch (err) {
      if (err.status === 429 || err.status === 503 || err.status === 404) {
        console.log(`❌ ${modelName} failed (${err.status}), trying next...`);
        continue;
      }
      throw err;
    }
  }
  throw new Error("All models failed. Please try again later.");
}

async function generateStreamWithFallback(prompt) {
  for (const modelName of MODELS) {
    try {
      console.log(`🤖 Trying stream model: ${modelName}`);
      const model = getLLM(modelName);
      const result = await model.generateContentStream(prompt);
      console.log(`✅ Streaming with: ${modelName}`);
      return result;
    } catch (err) {
      if (err.status === 429 || err.status === 503 || err.status === 404) {
        console.log(`❌ ${modelName} failed (${err.status}), trying next...`);
        continue;
      }
      throw err;
    }
  }
  throw new Error("All models failed. Please try again later.");
}

function buildPrompt(resumeContext, jobDescription) {
  return `
You are an expert career coach and resume reviewer.

Here is the candidate's resume (relevant sections):
${resumeContext}

Here is the job description they are applying for:
${jobDescription}

Based on the resume and job description:
1. Give an honest assessment of how well the resume matches this role
2. List 5 specific, actionable suggestions to improve the resume for this role
3. List the key skills/keywords from the job description that are MISSING from the resume
4. List the candidate's existing strengths that are relevant to this role

Respond in this exact JSON format only, no extra text:
{
  "assessment": "2-3 sentence honest assessment",
  "suggestions": ["suggestion 1", "suggestion 2", "suggestion 3", "suggestion 4", "suggestion 5"],
  "missingSkills": ["skill1", "skill2", "skill3"],
  "strengths": ["strength1", "strength2", "strength3"]
}`;
}

async function getResumeContext(jobDescription, userId, topK) {
  console.log("🔢 Embedding job description...");
  const jobVector = await embedText(jobDescription);

  console.log("🔍 Searching Pinecone...");
  const index = await getPineconeIndex();
  const results = await index.query({
    vector: jobVector,
    topK,
    filter: { userId },
    includeMetadata: true,
  });

  return results;
}

function normalizeText(text = "") {
  return text.toLowerCase().replace(/[^a-z0-9+#./ -]/g, " ");
}

function clampScore(score) {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getMatchedSkillAliases(text, aliases) {
  const normalized = normalizeText(text);
  return aliases.some((alias) => normalized.includes(alias));
}

function extractSkills(text) {
  return SKILL_ALIASES
    .filter(([, aliases]) => getMatchedSkillAliases(text, aliases))
    .map(([skill]) => skill);
}

function tokenizeKeywords(text) {
  return normalizeText(text)
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word) && !/^\d+$/.test(word));
}

function getTopKeywords(text, limit = 24) {
  const counts = new Map();
  for (const word of tokenizeKeywords(text)) {
    counts.set(word, (counts.get(word) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}

function scoreCoverage(required, available) {
  if (!required.length) return 100;
  const availableSet = new Set(available);
  const matched = required.filter((item) => availableSet.has(item)).length;
  return clampScore((matched / required.length) * 100);
}

function getSeniority(text) {
  const normalized = normalizeText(text);
  const matches = SENIORITY_LEVELS.filter((level) =>
    level.terms.some((term) => normalized.includes(term))
  );
  return matches.sort((a, b) => b.rank - a.rank)[0] || null;
}

function extractYearsOfExperience(text) {
  const normalized = normalizeText(text);
  const matches = [...normalized.matchAll(/(\d{1,2})\+?\s*(?:years|yrs)\s*(?:of\s*)?(?:experience|exp)?/g)];
  if (!matches.length) return null;
  return Math.max(...matches.map((match) => Number(match[1])));
}

function scoreExperienceAndTitle(jobDescription, resumeText) {
  const jobYears = extractYearsOfExperience(jobDescription);
  const resumeYears = extractYearsOfExperience(resumeText);
  const jobSkills = extractSkills(jobDescription);
  const resumeSkills = extractSkills(resumeText);
  const skillSignal = scoreCoverage(jobSkills, resumeSkills);

  if (!jobYears) return skillSignal;
  if (!resumeYears) return clampScore(skillSignal * 0.55);

  const yearsScore = clampScore(Math.min(resumeYears / jobYears, 1) * 100);
  return clampScore(yearsScore * 0.65 + skillSignal * 0.35);
}

function scoreEducationAndCertifications(jobDescription, resumeText) {
  const normalizedJob = normalizeText(jobDescription);
  const normalizedResume = normalizeText(resumeText);
  const requirements = [
    ["degree", ["degree", "bachelor", "bachelors", "master", "masters", "phd", "b.tech", "m.tech"]],
    ["computer science", ["computer science", "cs"]],
    ["certification", ["certification", "certified", "certificate"]],
    ["aws certification", ["aws certified", "aws certification"]],
  ].filter(([, terms]) => terms.some((term) => normalizedJob.includes(term)));

  if (!requirements.length) return 100;

  const matched = requirements.filter(([, terms]) =>
    terms.some((term) => normalizedResume.includes(term))
  ).length;

  return clampScore((matched / requirements.length) * 100);
}

function scoreSeniority(jobDescription, resumeText) {
  const jobSeniority = getSeniority(jobDescription);
  if (!jobSeniority) return 100;

  const resumeSeniority = getSeniority(resumeText);
  if (!resumeSeniority) return 45;
  if (resumeSeniority.rank >= jobSeniority.rank) return 100;
  if (resumeSeniority.rank === jobSeniority.rank - 1) return 70;
  return 40;
}

export function calculateMatchScore(matches = [], jobDescription = "") {
  if (!matches?.length) {
    return {
      overallScore: 0,
      breakdown: {
        semantic: 0,
        skills: 0,
        experience: 0,
        keywords: 0,
        education: 0,
        seniority: 0,
      },
    };
  }

  const resumeText = matches.map((match) => match.metadata?.text || "").join("\n\n");
  const semantic = clampScore(
    (matches.reduce((sum, match) => sum + (match.score || 0), 0) / matches.length) * 100
  );
  const skills = scoreCoverage(extractSkills(jobDescription), extractSkills(resumeText));
  const keywords = scoreCoverage(getTopKeywords(jobDescription), getTopKeywords(resumeText, 80));
  const experience = scoreExperienceAndTitle(jobDescription, resumeText);
  const education = scoreEducationAndCertifications(jobDescription, resumeText);
  const seniority = scoreSeniority(jobDescription, resumeText);

  const overallScore = clampScore(
    semantic * 0.25 +
      skills * 0.25 +
      experience * 0.2 +
      keywords * 0.15 +
      education * 0.1 +
      seniority * 0.05
  );

  return {
    overallScore,
    breakdown: { semantic, skills, experience, keywords, education, seniority },
  };
}

// Non-streaming version
export async function matchJobToResume(jobDescription, userId = "default", topK = 5) {
  const results = await getResumeContext(jobDescription, userId, topK);

  if (!results.matches?.length) {
    return {
      score: 0,
      breakdown: {
        semantic: 0,
        skills: 0,
        experience: 0,
        keywords: 0,
        education: 0,
        seniority: 0,
      },
      assessment: "No resume found. Please upload your resume first.",
      suggestions: [],
      missingSkills: [],
      strengths: [],
    };
  }

  const scoreResult = calculateMatchScore(results.matches, jobDescription);
  const resumeContext = results.matches.map((m) => m.metadata.text).join("\n\n");

  console.log("🤖 Generating AI suggestions...");
  const result = await generateWithFallback(buildPrompt(resumeContext, jobDescription));
  const responseText = result.response.text();

  let aiAnalysis;
  try {
    const clean = responseText.replace(/```json|```/g, "").trim();
    aiAnalysis = JSON.parse(clean);
  } catch {
    aiAnalysis = {
      assessment: responseText,
      suggestions: [],
      missingSkills: [],
      strengths: [],
    };
  }

  // Save to DB
  try {
    await prisma.resumeAnalysis.create({
      data: {
        userId,
        jobDescription,
        score: scoreResult.overallScore,
        assessment: aiAnalysis.assessment,
        suggestions: aiAnalysis.suggestions,
        missingSkills: aiAnalysis.missingSkills,
        strengths: aiAnalysis.strengths,
      },
    });
    console.log("💾 Analysis saved to database");
  } catch (err) {
    console.error("Failed to save analysis (non-blocking):", err.message);
  }

  return { score: scoreResult.overallScore, breakdown: scoreResult.breakdown, ...aiAnalysis };
}

// Streaming version
export async function matchJobToResumeStream(jobDescription, userId = "default", topK = 5, onChunk) {
  const results = await getResumeContext(jobDescription, userId, topK);

  if (!results.matches?.length) {
    onChunk(JSON.stringify({ type: "error", message: "No resume found. Please upload your resume first." }));
    return;
  }

  const scoreResult = calculateMatchScore(results.matches, jobDescription);
  const resumeContext = results.matches.map((m) => m.metadata.text).join("\n\n");

  // Send score immediately
  onChunk(JSON.stringify({
    type: "score",
    score: scoreResult.overallScore,
    breakdown: scoreResult.breakdown,
  }));

  console.log("🤖 Streaming AI suggestions...");
  const streamResult = await generateStreamWithFallback(buildPrompt(resumeContext, jobDescription));

  let fullText = "";
  for await (const chunk of streamResult.stream) {
    const text = chunk.text();
    fullText += text;
    onChunk(JSON.stringify({ type: "chunk", text }));
  }

  // Parse final result
  let aiAnalysis;
  try {
    const clean = fullText.replace(/```json|```/g, "").trim();
    aiAnalysis = JSON.parse(clean);
  } catch {
    aiAnalysis = {
      assessment: fullText,
      suggestions: [],
      missingSkills: [],
      strengths: [],
    };
  }

  // Save to DB
  try {
    await prisma.resumeAnalysis.create({
      data: {
        userId,
        jobDescription,
        score: scoreResult.overallScore,
        assessment: aiAnalysis.assessment,
        suggestions: aiAnalysis.suggestions,
        missingSkills: aiAnalysis.missingSkills,
        strengths: aiAnalysis.strengths,
      },
    });
    console.log("💾 Analysis saved to database");
  } catch (err) {
    console.error("Failed to save analysis (non-blocking):", err.message);
  }

  onChunk(JSON.stringify({
    type: "done",
    data: { score: scoreResult.overallScore, breakdown: scoreResult.breakdown, ...aiAnalysis },
  }));
}
