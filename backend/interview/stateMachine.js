export const INTERVIEW_STATES = Object.freeze({
  CREATED: "CREATED", IN_PROGRESS: "IN_PROGRESS", EVALUATING: "EVALUATING",
  COMPLETED: "COMPLETED", CANCELLED: "CANCELLED",
});

const TRANSITIONS = Object.freeze({
  CREATED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["EVALUATING", "CANCELLED"],
  EVALUATING: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  COMPLETED: [], CANCELLED: [],
});
const DEFAULT_WEIGHTS = { technical_correctness: 0.35, conceptual_understanding: 0.25, depth: 0.2, reasoning: 0.15, communication: 0.05 };

export function canTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

export function followUpDecision(requested, followUpCount, maxFollowUps = 2) {
  return Boolean(requested) && followUpCount < maxFollowUps;
}

export function followUpList(question) {
  return Array.isArray(question?.followUps) ? question.followUps.filter((item) => typeof item === "string" && item.trim()) : [];
}

/** Split the stored answer into the original response plus each answered follow-up. */
export function conversationTurns(question) {
  const followUps = followUpList(question);
  const parts = String(question?.answer || "").split("\n\nFollow-up answer:");
  const turns = [];
  const original = parts[0]?.trim();
  if (original) turns.push({ question: question.question, answer: original, isFollowUp: false });
  followUps.forEach((text, index) => {
    const answer = parts[index + 1]?.trim();
    if (answer) turns.push({ question: text, answer, isFollowUp: true });
  });
  return turns;
}

/** The prompt the candidate still has to answer, including an unanswered follow-up. */
export function activePrompt(question) {
  const followUps = followUpList(question);
  const answeredFollowUps = Math.max(0, String(question?.answer || "").split("\n\nFollow-up answer:").length - 1);
  if (followUps.length > answeredFollowUps) return { question: followUps[followUps.length - 1], isFollowUp: true };
  return { question: question?.question || "", isFollowUp: false };
}

export function scoreWeights(domain) {
  try {
    const configured = JSON.parse(process.env.INTERVIEW_SCORE_WEIGHTS || "{}");
    const candidate = configured[domain] || configured.default || DEFAULT_WEIGHTS;
    const weights = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((key) => [key, Number(candidate[key])]));
    if (Object.values(weights).some((value) => !Number.isFinite(value) || value < 0) || Object.values(weights).reduce((a, b) => a + b, 0) === 0) return DEFAULT_WEIGHTS;
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    return Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, value / total]));
  } catch { return DEFAULT_WEIGHTS; }
}

export function sanitizeEvaluation(data, domain) {
  const verdicts = ["SATISFACTORY", "PARTIALLY_CORRECT", "INCORRECT"];
  if (!data || !verdicts.includes(data.verdict)) throw new Error("Invalid evaluation verdict");
  const dimensions = data.dimension_scores && typeof data.dimension_scores === "object" ? data.dimension_scores : {};
  const dimensionScores = {
    technicalCorrectness: Math.max(0, Math.min(10, Number(dimensions.technical_correctness) || 0)),
    conceptualUnderstanding: Math.max(0, Math.min(10, Number(dimensions.conceptual_understanding) || 0)),
    depth: Math.max(0, Math.min(10, Number(dimensions.depth) || 0)),
    reasoning: Math.max(0, Math.min(10, Number(dimensions.reasoning) || 0)),
    communication: Math.max(0, Math.min(10, Number(dimensions.communication) || 0)),
  };
  const hasDimensions = Object.values(dimensions).some((x) => Number.isFinite(Number(x)));
  const weights = scoreWeights(domain);
  const weightedScore = hasDimensions
    ? dimensionScores.technicalCorrectness * weights.technical_correctness + dimensionScores.conceptualUnderstanding * weights.conceptual_understanding + dimensionScores.depth * weights.depth + dimensionScores.reasoning * weights.reasoning + dimensionScores.communication * weights.communication
    : Math.max(0, Math.min(10, Number(data.score) || 0));
  return {
    verdict: data.verdict,
    score: Math.max(0, Math.min(10, weightedScore)),
    dimensionScores,
    confidence: Math.max(0, Math.min(1, Number(data.confidence) || 0)),
    conceptsCovered: Array.isArray(data.concepts_covered) ? data.concepts_covered.filter((x) => typeof x === "string").slice(0, 8) : [],
    missingConcepts: Array.isArray(data.missing_concepts) ? data.missing_concepts.filter((x) => typeof x === "string").slice(0, 8) : [],
    incorrectStatements: Array.isArray(data.incorrect_statements) ? data.incorrect_statements.filter((x) => typeof x === "string").slice(0, 8) : [],
    reasoning: String(data.reasoning || "Evaluation completed.").slice(0, 1200),
    followUpRequired: Boolean(data.follow_up_required) && typeof data.follow_up_question === "string" && data.follow_up_question.trim().length >= 10,
    followUpQuestion: typeof data.follow_up_question === "string" ? data.follow_up_question.trim().slice(0, 1200) : null,
    feedback: String(data.feedback || "").slice(0, 800),
  };
}
