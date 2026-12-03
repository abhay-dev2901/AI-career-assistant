import { describe, expect, test } from "@jest/globals";
import { activePrompt, canTransition, conversationTurns, followUpDecision, sanitizeEvaluation } from "../interview/stateMachine.js";

describe("interview state and evaluation validation", () => {
  test("allows only defined interview state transitions", () => {
    expect(canTransition("IN_PROGRESS", "EVALUATING")).toBe(true);
    expect(canTransition("EVALUATING", "COMPLETED")).toBe(true);
    expect(canTransition("COMPLETED", "IN_PROGRESS")).toBe(false);
    expect(canTransition("CANCELLED", "EVALUATING")).toBe(false);
  });

  test("caps interviewer follow-ups at the configured maximum", () => {
    expect(followUpDecision(true, 0)).toBe(true);
    expect(followUpDecision(true, 1)).toBe(true);
    expect(followUpDecision(true, 2)).toBe(false);
    expect(followUpDecision(false, 0)).toBe(false);
  });

  test("keeps an unanswered follow-up as the active prompt", () => {
    const question = { question: "What is a hash map?", answer: "It is a lookup table.", followUps: ["How are collisions handled?"] };
    expect(activePrompt(question)).toEqual({ question: "How are collisions handled?", isFollowUp: true });
    expect(conversationTurns(question)).toEqual([{ question: "What is a hash map?", answer: "It is a lookup table.", isFollowUp: false }]);
    expect(conversationTurns({ ...question, answer: "It is a lookup table.\n\nFollow-up answer: Separate chaining or open addressing." })).toEqual([
      { question: "What is a hash map?", answer: "It is a lookup table.", isFollowUp: false },
      { question: "How are collisions handled?", answer: "Separate chaining or open addressing.", isFollowUp: true },
    ]);
    expect(activePrompt({ question: "Explain TCP.", answer: null, followUps: [] })).toEqual({ question: "Explain TCP.", isFollowUp: false });
  });

  test("validates verdict and clamps model supplied scores", () => {
    expect(sanitizeEvaluation({ verdict: "PARTIALLY_CORRECT", score: 14, confidence: -1, concepts_covered: ["Index lookup", 4] })).toMatchObject({ verdict: "PARTIALLY_CORRECT", score: 10, confidence: 0, conceptsCovered: ["Index lookup"] });
    expect(() => sanitizeEvaluation({ verdict: "UNKNOWN" })).toThrow("Invalid evaluation verdict");
  });
});
