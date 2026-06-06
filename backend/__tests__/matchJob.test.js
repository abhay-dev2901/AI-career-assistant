import { describe, it, expect } from "@jest/globals";
import { calculateMatchScore } from "../ResumeMatcher/matchJob.js";

describe("Weighted Match Score Calculation", () => {
  it("returns weighted score with a detailed breakdown", () => {
    const jobDescription = `
      Senior Agentic AI Engineer with 5 years of experience.
      Required skills: React, Node.js, Python, RAG, Pinecone, LLMs, testing.
      Bachelor's degree in Computer Science preferred.
    `;
    const matches = [
      {
        score: 0.82,
        metadata: {
          text: `
            Senior Software Engineer with 6 years of experience.
            Built RAG applications with Python, Node.js, React, Pinecone, LLMs, and Jest testing.
            Bachelor degree in Computer Science.
          `,
        },
      },
      { score: 0.76, metadata: { text: "AI resume matcher using embeddings and vector search." } },
    ];

    const result = calculateMatchScore(matches, jobDescription);

    expect(result.overallScore).toBeGreaterThanOrEqual(75);
    expect(result.breakdown.semantic).toBe(79);
    expect(result.breakdown.skills).toBeGreaterThanOrEqual(80);
    expect(result.breakdown.experience).toBeGreaterThanOrEqual(90);
    expect(result.breakdown.education).toBeGreaterThanOrEqual(50);
  });

  it("returns 0 for empty matches", () => {
    const result = calculateMatchScore([], "React developer");

    expect(result.overallScore).toBe(0);
    expect(result.breakdown.skills).toBe(0);
  });

  it("penalizes resumes that miss required skills despite semantic similarity", () => {
    const jobDescription = "Agentic AI engineer required: LangGraph, RAG, Python, Pinecone, LLM evaluation.";
    const matches = [
      {
        score: 0.9,
        metadata: {
          text: "Frontend engineer with React, CSS, design systems, and dashboard experience.",
        },
      },
    ];

    const result = calculateMatchScore(matches, jobDescription);

    expect(result.breakdown.semantic).toBe(90);
    expect(result.breakdown.skills).toBeLessThan(50);
    expect(result.overallScore).toBeLessThan(75);
  });

  it("uses structured profile metadata when it is available", () => {
    const jobDescription = "Senior AI Engineer required: RAG, Python, Pinecone, LLMs, 5 years of experience.";
    const profile = {
      skills: ["rag", "python", "pinecone", "llm"],
      titles: ["ai engineer"],
      yearsOfExperience: 6,
      seniority: "senior",
      education: [],
      certifications: [],
      keywords: ["rag", "python", "pinecone", "llm", "engineer"],
    };
    const matches = [
      {
        score: 0.65,
        metadata: {
          text: "Built production AI systems.",
          profile: JSON.stringify(profile),
        },
      },
    ];

    const result = calculateMatchScore(matches, jobDescription);

    expect(result.breakdown.skills).toBe(100);
    expect(result.breakdown.experience).toBe(100);
    expect(result.breakdown.seniority).toBe(100);
    expect(result.jobProfile.requiredSkills).toEqual(expect.arrayContaining(["rag", "python", "pinecone", "llm"]));
    expect(result.jobProfile.yearsOfExperience).toBe(5);
  });
});
