import { GoogleGenerativeAI } from "@google/generative-ai";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const speechCache = new Map();
const MAX_CACHED_SPEECH = 24;

export class AIProviderError extends Error {
  constructor(message) { super(message); this.name = "AIProviderError"; }
}

/** Provider boundary: swap this adapter without changing interview orchestration. */
export async function generateJson(prompt) {
  if (!process.env.GEMINI_API_KEY) throw new AIProviderError("Gemini is not configured. Add GEMINI_API_KEY to the backend environment.");
  const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = client.getGenerativeModel({ model: MODEL, generationConfig: { responseMimeType: "application/json", temperature: 0.35 } });
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    let timeout;
    try {
      const result = await Promise.race([
        model.generateContent(prompt),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("AI request timed out")), 30000); }),
      ]);
      const text = result.response.text().replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
      return JSON.parse(text);
    } catch (error) {
      lastError = error;
      if (attempt === 0 && (error.status === 429 || error.status >= 500 || error instanceof SyntaxError)) await new Promise((resolve) => setTimeout(resolve, 700));
      else break;
    } finally { clearTimeout(timeout); }
  }
  throw new AIProviderError(lastError?.message || "AI request failed");
}

export async function synthesizeQuestion(text) {
  if (!process.env.GEMINI_API_KEY) throw new AIProviderError("Gemini is not configured. Add GEMINI_API_KEY to the backend environment.");
  const model = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
  const voice = process.env.GEMINI_TTS_VOICE || "Kore";
  const cacheKey = `${model}:${voice}:${text}`;
  if (speechCache.has(cacheKey)) {
    const cached = speechCache.get(cacheKey);
    speechCache.delete(cacheKey);
    speechCache.set(cacheKey, cached);
    return cached;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: "Clear, warm, natural technical interviewer. Speak at a steady conversational pace with crisp enunciation." }] }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] },
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new AIProviderError(result.error?.message || `Gemini speech request failed (${response.status})`);
    const audio = result.output_audio || result.steps?.flatMap((step) => step.content || []).filter((part) => part.type === "audio").at(-1);
    if (typeof audio?.data !== "string" || !audio.data.length) throw new AIProviderError("Gemini returned no speech audio.");
    const generatedAudio = { audioBase64: audio.data, mimeType: audio.mime_type || audio.mimeType || "audio/wav" };
    speechCache.set(cacheKey, generatedAudio);
    if (speechCache.size > MAX_CACHED_SPEECH) speechCache.delete(speechCache.keys().next().value);
    return generatedAudio;
  } catch (error) {
    if (error.name === "AbortError") throw new AIProviderError("Speech generation timed out. You can still read the question on screen.");
    if (error instanceof AIProviderError) throw error;
    throw new AIProviderError("Could not generate interview speech. You can still read the question on screen.");
  } finally {
    clearTimeout(timeout);
  }
}
