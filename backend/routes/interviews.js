import express from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { protect } from "../middleware/auth.js";
import { buildReport, createQuestion, evaluateAnswer } from "../interview/engine.js";
import { synthesizeQuestion } from "../interview/aiProvider.js";
import { activePrompt, canTransition, conversationTurns } from "../interview/stateMachine.js";

const router = express.Router();
const DOMAINS = ["Data Structures and Algorithms", "System Design", "DBMS", "Operating Systems", "Computer Networks", "Object-Oriented Programming", "JavaScript", "React / React Native", "Backend Development", "Machine Learning", "Generative AI"];
const CONFIG_ERROR = "Choose a supported domain, Easy/Medium/Hard difficulty, 15/30/45 minute duration, Text/Voice mode, and 1–12 questions.";
const ownsSession = (id, userId) => prisma.interviewSession.findFirst({ where: { id, userId }, include: { questions: { orderBy: { sequence: "asc" } } } });

router.use(protect);
const requestWindows = new Map();
router.use((req, res, next) => {
  const now = Date.now();
  const key = `${req.userId}:${Math.floor(now / 900000)}`;
  const count = requestWindows.get(key) || 0;
  if (count >= 60) return res.status(429).json({ error: "Too many interview requests. Please wait a few minutes and try again." });
  requestWindows.set(key, count + 1);
  if (requestWindows.size > 5000) for (const item of requestWindows.keys()) if (!item.endsWith(`:${Math.floor(now / 900000)}`)) requestWindows.delete(item);
  next();
});

router.post("/speech", async (req, res, next) => {
  try {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 3000) return res.status(400).json({ error: "Question text must be between 1 and 3,000 characters." });
    const audio = await synthesizeQuestion(text);
    res.json(audio);
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const { domain, difficulty, duration, mode = "TEXT", questionLimit = 5 } = req.body || {};
    if (!DOMAINS.includes(domain) || !["Easy", "Medium", "Hard"].includes(difficulty) || ![15, 30, 45].includes(Number(duration)) || !["TEXT", "VOICE"].includes(mode) || !Number.isInteger(Number(questionLimit)) || Number(questionLimit) < 1 || Number(questionLimit) > 12) return res.status(400).json({ error: CONFIG_ERROR });
    const question = await createQuestion({ domain, difficulty });
    const session = await prisma.interviewSession.create({ data: { userId: Number(req.userId), domain, difficulty, duration: Number(duration), mode, questionLimit: Number(questionLimit), status: "IN_PROGRESS", startedAt: new Date(), questions: { create: { sequence: 1, domain, topic: question.topic, difficulty, question: question.question } } }, include: { questions: true } });
    res.status(201).json({ session: publicSession(session), currentQuestion: liveQuestion(session.questions[0]) });
  } catch (error) { next(error); }
});

router.get("/", async (req, res, next) => {
  try {
    const sessions = await prisma.interviewSession.findMany({ where: { userId: Number(req.userId) }, orderBy: { createdAt: "desc" }, take: 30, include: { _count: { select: { questions: true } } } });
    res.json({ sessions: sessions.map((s) => ({ ...publicSession(s), questionCount: s._count.questions })) });
  } catch (error) { next(error); }
});

router.get("/:id", async (req, res, next) => {
  try {
    const session = await ownsSession(req.params.id, Number(req.userId));
    if (!session) return res.status(404).json({ error: "Interview not found" });
    res.json(sessionPayload(session));
  } catch (error) { next(error); }
});

router.post("/:id/answer", async (req, res, next) => {
  try {
    const answer = typeof req.body?.answer === "string" ? req.body.answer.trim() : "";
    if (!answer || answer.length > 12000) return res.status(400).json({ error: "Enter an answer between 1 and 12,000 characters." });
    const session = await ownsSession(req.params.id, Number(req.userId));
    if (!session) return res.status(404).json({ error: "Interview not found" });
    if (!canTransition(session.status, "EVALUATING")) return res.status(409).json({ error: "This interview is not accepting answers." });
    const current = [...session.questions].reverse().find((q) => !q.evaluation);
    if (!current) return res.status(409).json({ error: "No active question is available." });
    const previousFollowUps = Array.isArray(current.followUps) ? current.followUps : [];
    const priorAnswer = current.answer || "";
    const combinedAnswer = priorAnswer ? `${priorAnswer}\n\nFollow-up answer: ${answer}` : answer;
    const claim = await prisma.interviewQuestion.updateMany({ where: { id: current.id, answer: current.answer, evaluation: { equals: Prisma.DbNull } }, data: { answer: combinedAnswer } });
    if (!claim.count) return res.status(409).json({ error: "This answer is already being processed." });
    await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "EVALUATING" } });
    try {
      const evaluation = await evaluateAnswer({ session, question: { ...current, answer: combinedAnswer, followUps: previousFollowUps }, answer, history: session.questions.map((q) => ({ question: q.question, answer: q.answer })) });
      if (evaluation.followUpRequired) {
        const followUps = [...previousFollowUps, evaluation.followUpQuestion];
        await prisma.interviewQuestion.update({ where: { id: current.id }, data: { followUps } });
        const activeSession = await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "IN_PROGRESS" } });
        return res.json({ session: publicSession(activeSession), currentQuestion: liveQuestion({ ...current, answer: combinedAnswer, followUps }) });
      }
      const savedEvaluation = { ...evaluation, followUpQuestion: null };
      await prisma.interviewQuestion.update({ where: { id: current.id }, data: { evaluation: savedEvaluation } });
      const finishedQuestions = session.questions.map((q) => q.id === current.id ? { ...q, answer: combinedAnswer, evaluation: savedEvaluation, followUps: previousFollowUps } : q);
      const nextSequence = finishedQuestions.filter((q) => q.evaluation).length + 1;
      const timeExpired = session.startedAt && Date.now() >= session.startedAt.getTime() + session.duration * 60 * 1000;
      if (nextSequence <= session.questionLimit && !timeExpired) {
        const next = await createQuestion({ domain: session.domain, difficulty: session.difficulty, previous: finishedQuestions.map((q) => q.question), history: finishedQuestions.map((q) => ({ question: q.question, answer: q.answer })) });
        const [newQuestion, activeSession] = await prisma.$transaction([
          prisma.interviewQuestion.create({ data: { sessionId: session.id, sequence: nextSequence, domain: session.domain, topic: next.topic, difficulty: session.difficulty, question: next.question } }),
          prisma.interviewSession.update({ where: { id: session.id }, data: { status: "IN_PROGRESS" } }),
        ]);
        return res.json({ session: publicSession(activeSession), currentQuestion: liveQuestion(newQuestion), completedQuestion: gradedQuestion(finishedQuestions.find((q) => q.id === current.id)) });
      }
      const report = await buildReport({ session, questions: finishedQuestions });
      const completed = await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "COMPLETED", completedAt: new Date(), report } });
      return res.json({ session: publicSession(completed), report, completed: true, questions: finishedQuestions.filter((q) => q.evaluation).map((q) => gradedQuestion(q, true)) });
    } catch (error) {
      await prisma.interviewQuestion.update({ where: { id: current.id }, data: { answer: current.answer } }).catch(() => {});
      await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "IN_PROGRESS" } }).catch(() => {});
      throw error;
    }
  } catch (error) { next(error); }
});

router.post("/:id/finish", async (req, res, next) => {
  try {
    const draft = typeof req.body?.answer === "string" ? req.body.answer.trim() : "";
    if (draft.length > 12000) return res.status(400).json({ error: "Enter an answer between 1 and 12,000 characters." });
    const session = await ownsSession(req.params.id, Number(req.userId));
    if (!session) return res.status(404).json({ error: "Interview not found" });
    if (session.status !== "IN_PROGRESS") return res.status(409).json({ error: "This interview cannot be finished right now." });
    const locked = await prisma.interviewSession.updateMany({ where: { id: session.id, status: "IN_PROGRESS" }, data: { status: "EVALUATING" } });
    if (!locked.count) return res.status(409).json({ error: "This interview cannot be finished right now." });
    try {
      let current = openQuestion(session);
      if (current && draft) {
        const combined = current.answer?.trim() ? `${current.answer}\n\nFollow-up answer: ${draft}` : draft;
        await prisma.interviewQuestion.update({ where: { id: current.id }, data: { answer: combined } });
        current = { ...current, answer: combined };
      }
      if (current?.answer?.trim() && !current.evaluation) {
        const evaluation = await evaluateAnswer({ session, question: current, answer: current.answer, history: session.questions.map((q) => ({ question: q.question, answer: q.answer })), allowFollowUp: false });
        await prisma.interviewQuestion.update({ where: { id: current.id }, data: { evaluation: { ...evaluation, followUpQuestion: null } } });
      }
      const fresh = await ownsSession(session.id, Number(req.userId));
      const evaluated = fresh.questions.filter((q) => q.evaluation);
      if (!evaluated.length) {
        const cancelled = await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "CANCELLED", completedAt: new Date() } });
        return res.json({ session: publicSession(cancelled), completed: false });
      }
      const report = await buildReport({ session: fresh, questions: evaluated });
      const completed = await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "COMPLETED", completedAt: new Date(), report } });
      return res.json({ session: publicSession(completed), report, completed: true, questions: evaluated.map((q) => gradedQuestion(q, true)) });
    } catch (error) {
      await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "IN_PROGRESS" } }).catch(() => {});
      throw error;
    }
  } catch (error) { next(error); }
});

router.post("/:id/cancel", async (req, res, next) => {
  try {
    const session = await prisma.interviewSession.findFirst({ where: { id: req.params.id, userId: Number(req.userId) } });
    if (!session) return res.status(404).json({ error: "Interview not found" });
    if (session.status === "COMPLETED") return res.status(409).json({ error: "Completed interviews cannot be cancelled." });
    const updated = await prisma.interviewSession.update({ where: { id: session.id }, data: { status: "CANCELLED", completedAt: new Date() } });
    res.json({ session: publicSession(updated) });
  } catch (error) { next(error); }
});

function openQuestion(session) { return [...session.questions].reverse().find((q) => !q.evaluation) || null; }
function publicSession(s) { return { id: s.id, domain: s.domain, difficulty: s.difficulty, duration: s.duration, mode: s.mode, questionLimit: s.questionLimit, status: s.status, report: s.report, createdAt: s.createdAt, startedAt: s.startedAt, completedAt: s.completedAt }; }
function gradedQuestion(q, includeEvaluation = false) {
  return { id: q.id, sequence: q.sequence, domain: q.domain, topic: q.topic, question: q.question, answer: q.answer, followUps: Array.isArray(q.followUps) ? q.followUps : [], turns: conversationTurns(q), evaluation: includeEvaluation ? q.evaluation : null };
}
function liveQuestion(q) {
  const prompt = activePrompt(q);
  const followUps = Array.isArray(q.followUps) ? q.followUps : [];
  return { id: q.id, sequence: q.sequence, domain: q.domain, topic: q.topic, question: prompt.question, rootQuestion: q.question, isFollowUp: prompt.isFollowUp, followUps, turns: conversationTurns(q), promptKey: `${q.id}:${followUps.length}` };
}
function sessionPayload(session) {
  const reveal = session.status === "COMPLETED";
  const current = openQuestion(session);
  const live = session.status === "IN_PROGRESS" || session.status === "EVALUATING";
  return { session: publicSession(session), questions: session.questions.filter((q) => q.evaluation).map((q) => gradedQuestion(q, reveal)), currentQuestion: live && current ? liveQuestion(current) : null };
}

export default router;
