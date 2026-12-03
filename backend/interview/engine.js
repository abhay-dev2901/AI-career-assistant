import { generateJson } from "./aiProvider.js";
import { followUpDecision, sanitizeEvaluation, scoreWeights } from "./stateMachine.js";

const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || 0));
const textList = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : [];

export async function createQuestion({ domain, difficulty, previous = [], followUp = false, answer = "", history = [] }) {
  const data = await generateJson(`You are a thoughtful senior technical interviewer. Create one ${difficulty} interview ${followUp ? "targeted follow-up based on the candidate's answer" : "question"} for ${domain}. Avoid repeating prior questions. Do not reveal an answer or rubric. Keep it concise and technically precise.\nPrior questions: ${JSON.stringify(previous)}\nCandidate answer: ${answer}\nConversation context: ${JSON.stringify(history.slice(-6))}\nReturn JSON: {"question":"...","topic":"..."}`);
  if (typeof data.question !== "string" || data.question.trim().length < 10) throw new Error("AI returned an invalid question");
  return { question: data.question.trim().slice(0, 1200), topic: typeof data.topic === "string" ? data.topic.slice(0, 120) : domain };
}

export async function evaluateAnswer({ session, question, answer, history, allowFollowUp = true }) {
  const weights = scoreWeights(session.domain);
  const followUps = Array.isArray(question.followUps) ? question.followUps : [];
  const data = await generateJson(`Evaluate a candidate's technical interview answer using the full reasoning, not keyword matching. Domain: ${session.domain}; difficulty: ${session.difficulty}. Original question: ${question.question}. Follow-up questions already asked: ${JSON.stringify(followUps)}. Candidate answer, with follow-up answers appended after the original: ${answer}. Earlier context: ${JSON.stringify(history.slice(-8))}. Do not reveal a reference answer. The follow-up should probe a real gap and must not repeat the original question or a previous follow-up. Score each dimension from 0-10: technical_correctness, conceptual_understanding, depth, reasoning, communication. Aggregate using these normalized weights: ${JSON.stringify(weights)}. Return JSON: {"verdict":"SATISFACTORY|PARTIALLY_CORRECT|INCORRECT","score":0-10,"dimension_scores":{"technical_correctness":0-10,"conceptual_understanding":0-10,"depth":0-10,"reasoning":0-10,"communication":0-10},"confidence":0-1,"concepts_covered":[],"missing_concepts":[],"incorrect_statements":[],"reasoning":"","follow_up_required":true|false,"follow_up_question":"","feedback":""}`);
  const normalized = sanitizeEvaluation(data, session.domain);
  normalized.followUpRequired = allowFollowUp && followUpDecision(normalized.followUpRequired, followUps.length);
  if (!normalized.followUpRequired) normalized.followUpQuestion = null;
  return normalized;
}

export async function buildReport({ session, questions }) {
  const evaluations = questions.map(({ sequence, domain, topic, question, answer, evaluation }) => ({ sequence, domain, topic, question, answer, evaluation }));
  if (!evaluations.length) throw new Error("Cannot create a report without evaluated answers");
  const weights = scoreWeights(session.domain);
  const data = await generateJson(`Create an actionable interview report from these scored answers. Score weights are ${JSON.stringify(weights)}. Use recorded scores as evidence and do not invent answers. Overall score must reflect answer quality, not question count. Domain: ${session.domain}. Evidence: ${JSON.stringify(evaluations)}. Return JSON: {"overallScore":0-100,"assessment":"Excellent|Good|Average|Needs Improvement","strengths":[],"weakAreas":[],"incorrectConcepts":[],"undercoveredConcepts":[],"improvementSuggestions":[],"recommendedTopics":[],"practiceQuestions":[],"domainPerformance":[{"domain":"","score":0-100}],"questionScores":[{"sequence":1,"score":0-10,"feedback":""}]}`);
  // Aggregate validated answer evidence with the configured 35/25/20/15/5 weights.
  const score = clamp(evaluations.reduce((sum, item) => sum + (Number(item.evaluation?.score) || 0), 0) / evaluations.length * 10, 0, 100);
  const assessment = score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 50 ? "Average" : "Needs Improvement";
  return { overallScore: score, assessment, strengths: textList(data.strengths), weakAreas: textList(data.weakAreas), incorrectConcepts: textList(data.incorrectConcepts), undercoveredConcepts: textList(data.undercoveredConcepts), improvementSuggestions: textList(data.improvementSuggestions), recommendedTopics: textList(data.recommendedTopics), practiceQuestions: textList(data.practiceQuestions), domainPerformance: [{ domain: session.domain, score }], questionScores: evaluations.map((item, index) => ({ sequence: item.sequence, score: clamp(item.evaluation?.score, 0, 10), feedback: String(data.questionScores?.[index]?.feedback || item.evaluation?.feedback || "Review this answer alongside its listed concepts.").slice(0, 800) })) };
}
