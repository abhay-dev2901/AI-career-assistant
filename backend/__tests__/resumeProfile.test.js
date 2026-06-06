import { describe, it, expect } from "@jest/globals";
import {
  extractStructuredResumeProfile,
  mergeResumeProfiles,
} from "../ResumeMatcher/resumeProfile.js";

describe("Structured Resume Profile Extraction", () => {
  it("extracts skills, title, experience, seniority, education, and keywords", () => {
    const resumeText = `
      Senior Software Engineer with 6 years of experience building AI products.
      EXPERIENCE
      Built RAG workflows with Python, Node.js, React, Pinecone, LLMs, and Jest testing.
      EDUCATION
      Bachelor degree in Computer Science
      CERTIFICATIONS
      AWS Certified Developer
    `;

    const profile = extractStructuredResumeProfile(resumeText);

    expect(profile.skills).toEqual(expect.arrayContaining(["rag", "python", "node.js", "react", "pinecone", "llm", "testing"]));
    expect(profile.titles).toContain("software engineer");
    expect(profile.yearsOfExperience).toBe(6);
    expect(profile.seniority).toBe("senior");
    expect(profile.education.join(" ")).toMatch(/Computer Science/i);
    expect(profile.certifications.join(" ")).toMatch(/AWS Certified/i);
    expect(profile.keywords.length).toBeGreaterThan(0);
  });

  it("merges metadata profiles with fallback text", () => {
    const merged = mergeResumeProfiles(
      [
        { skills: ["react"], titles: ["frontend engineer"], yearsOfExperience: 2, keywords: ["react"] },
        { skills: ["python", "rag"], titles: ["ai engineer"], yearsOfExperience: 4, keywords: ["python"] },
      ],
      "Senior Software Engineer with PostgreSQL"
    );

    expect(merged.skills).toEqual(expect.arrayContaining(["react", "python", "rag", "postgresql"]));
    expect(merged.titles).toEqual(expect.arrayContaining(["frontend engineer", "ai engineer", "software engineer"]));
    expect(merged.yearsOfExperience).toBe(4);
  });
});
