import { describe, it, expect } from '@jest/globals';
import { deduplicateJobs, filterJobs, sortJobs } from '../jobs/services/dedup.service.js';
import { jobFingerprint, cosineSimilarity, encodeCursor, decodeCursor } from '../jobs/utils/normalize.js';
import { scoreJobAgainstProfile } from '../jobs/services/recommendation.service.js';

describe('job deduplication', () => {
  it('removes same title+company duplicates', () => {
    const jobs = [
      { title: 'React Developer', company: 'Acme Inc', applyUrl: 'https://a.com/1', description: 'Build UI with React' },
      { title: 'React Developer', company: 'Acme', applyUrl: 'https://b.com/2', description: 'Build UI with React and TypeScript' },
    ];
    const result = deduplicateJobs(jobs);
    expect(result.length).toBe(1);
  });

  it('keeps distinct roles', () => {
    const jobs = [
      { title: 'Backend Engineer', company: 'Acme', applyUrl: 'https://a.com/1', description: 'Node APIs' },
      { title: 'Frontend Engineer', company: 'Acme', applyUrl: 'https://a.com/2', description: 'React UI' },
    ];
    expect(deduplicateJobs(jobs).length).toBe(2);
  });
});

describe('job filters & sort', () => {
  const sample = [
    { title: 'Senior React Dev', company: 'X', remote: true, salaryMax: 180000, postedAt: '2026-08-01', description: 'react typescript', skills: ['react'] },
    { title: 'Java Intern', company: 'Y', remote: false, isInternship: true, salaryMax: 40000, postedAt: '2026-07-01', description: 'java', skills: ['java'] },
  ];

  it('filters remote', () => {
    expect(filterJobs(sample, { remote: true })).toHaveLength(1);
  });

  it('sorts by salary', () => {
    const sorted = sortJobs(sample, 'salary');
    expect(sorted[0].salaryMax).toBe(180000);
  });
});

describe('normalize utils', () => {
  it('builds stable fingerprints', () => {
    const a = jobFingerprint({ title: 'Eng', company: 'Co', applyUrl: 'https://x.com/job/1?ref=a', description: 'hello world' });
    const b = jobFingerprint({ title: 'Eng', company: 'Co', applyUrl: 'https://x.com/job/1?ref=b', description: 'hello world' });
    expect(a).toBe(b);
  });

  it('encodes cursors', () => {
    const c = encodeCursor({ offset: 20 });
    expect(decodeCursor(c)).toEqual({ offset: 20 });
  });

  it('computes cosine similarity', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });
});

describe('recommendation scoring', () => {
  it('scores higher when skills overlap', () => {
    const profile = {
      skills: ['react', 'typescript', 'node.js'],
      yearsExperience: 3,
      projects: ['built a next.js app'],
      education: ['bachelor computer science'],
      rawText: 'react typescript node.js next.js',
    };
    const strong = scoreJobAgainstProfile(profile, {
      title: 'React Engineer',
      skills: ['react', 'typescript'],
      description: 'Looking for react typescript developers',
    });
    const weak = scoreJobAgainstProfile(profile, {
      title: 'Java Architect',
      skills: ['java', 'spring'],
      description: 'Enterprise java spring boot',
    });
    expect(strong.matchScore).toBeGreaterThan(weak.matchScore);
  });
});
