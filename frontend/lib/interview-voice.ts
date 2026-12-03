export type SpeechSupport = { tts: boolean; stt: boolean }
export type ListenHandle = { release: () => void; finish: () => void }

type RecognitionResult = { isFinal: boolean; 0: { transcript: string }; length: number }
type RecognitionEvent = { results: ArrayLike<RecognitionResult>; resultIndex: number }
type RecognitionErrorEvent = { error: string }
type Recognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

let speakGeneration = 0
let activeAudio: HTMLAudioElement | null = null
let activeAudioUrl: string | null = null
let activeSpeechRequest: AbortController | null = null

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001"

function clearGeneratedAudio() {
  activeSpeechRequest?.abort()
  activeSpeechRequest = null
  if (activeAudio) {
    activeAudio.pause()
    activeAudio.removeAttribute("src")
    activeAudio.load()
    activeAudio = null
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl)
    activeAudioUrl = null
  }
}

export function speechSupport(): SpeechSupport {
  if (typeof window === "undefined") return { tts: false, stt: false }
  const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  return { tts: typeof window.Audio === "function" || "speechSynthesis" in window, stt: Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition) }
}

/** Call from a click so later speech is allowed after the interview request returns. */
export function unlockSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return
  const utterance = new SpeechSynthesisUtterance(" ")
  utterance.volume = 0
  window.speechSynthesis.speak(utterance)
}

export function stopSpeaking() {
  speakGeneration += 1
  clearGeneratedAudio()
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel()
}

function pickVoice() {
  const voices = window.speechSynthesis.getVoices()
  const english = voices.filter((voice) => /^en([-_]|$)/i.test(voice.lang))
  const patterns = [/Google US English/, /Samantha/, /Ava/, /Allison/, /Daniel/, /Natural/, /Premium/, /Neural/]
  for (const pattern of patterns) {
    const match = english.find((voice) => pattern.test(voice.name))
    if (match) return match
  }
  return english.find((voice) => !voice.localService) || english[0] || null
}

function waitForVoices() {
  if (window.speechSynthesis.getVoices().length) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const done = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", done)
      resolve()
    }
    window.speechSynthesis.addEventListener("voiceschanged", done)
    window.setTimeout(done, 500)
  })
}

export async function speakText(text: string, onEnd: () => void, token?: string, onError?: (error: Error) => void): Promise<() => void> {
  const generation = ++speakGeneration
  clearGeneratedAudio()
  if (token && typeof window !== "undefined" && typeof window.Audio === "function") {
    const controller = new AbortController()
    activeSpeechRequest = controller
    let settled = false
    const finish = (error?: Error) => {
      if (settled || generation !== speakGeneration) return
      settled = true
      if (error) onError?.(error)
      onEnd()
    }
    const browserFallback = (error: Error): Promise<() => void> => {
      if (settled || generation !== speakGeneration) return Promise.resolve(() => {})
      settled = true
      const rateLimited = /rate limit|429|free tier|quota/i.test(error.message)
      const fallbackError = new Error(rateLimited
        ? "Gemini voice quota reached. Switching to your browser voice for this question."
        : "Gemini voice is unavailable. Switching to your browser voice for this question.")
      onError?.(fallbackError)
      if (!("speechSynthesis" in window)) {
        onEnd()
        return Promise.resolve(() => {})
      }
      return speakText(text, onEnd)
    }
    try {
      const response = await fetch(`${API}/api/interviews/speech`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || "Could not generate interviewer voice.")
      if (generation !== speakGeneration) return () => {}
      if (typeof data.audioBase64 !== "string" || !data.audioBase64) throw new Error("The voice service returned no audio.")
      const bytes = Uint8Array.from(atob(data.audioBase64), (character) => character.charCodeAt(0))
      activeAudioUrl = URL.createObjectURL(new Blob([bytes], { type: data.mimeType || "audio/wav" }))
      const audio = new Audio(activeAudioUrl)
      activeAudio = audio
      audio.onended = () => finish()
      audio.onerror = () => { void browserFallback(new Error("The interviewer audio could not be played.")) }
      await audio.play()
      return () => {
        if (generation === speakGeneration) speakGeneration += 1
        settled = true
        clearGeneratedAudio()
      }
    } catch (caught) {
      const error = caught instanceof Error ? caught : new Error("Could not play interviewer voice.")
      if (error.name !== "AbortError") return browserFallback(error)
      return () => {
        if (generation === speakGeneration) speakGeneration += 1
        settled = true
        clearGeneratedAudio()
      }
    }
  }
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd()
    return () => {}
  }
  window.speechSynthesis.cancel()
  await waitForVoices()
  if (generation !== speakGeneration) return () => {}
  const utterance = new SpeechSynthesisUtterance(text)
  const voice = pickVoice()
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang
  } else utterance.lang = "en-US"
  utterance.rate = 0.96
  let settled = false
  const finish = () => {
    if (settled || generation !== speakGeneration) return
    settled = true
    window.clearInterval(keepAlive)
    onEnd()
  }
  const keepAlive = window.setInterval(() => {
    if (generation !== speakGeneration) window.clearInterval(keepAlive)
    else if (window.speechSynthesis.speaking) window.speechSynthesis.resume()
  }, 8000)
  utterance.onend = finish
  utterance.onerror = finish
  window.speechSynthesis.speak(utterance)
  window.speechSynthesis.resume()
  return () => {
    if (generation === speakGeneration) speakGeneration += 1
    settled = true
    window.clearInterval(keepAlive)
    window.speechSynthesis.cancel()
  }
}

export function startListening(handlers: {
  onTranscript: (text: string, interim: boolean) => void
  onEnd: (finalText: string) => void
  onError: (code: string) => void
}): ListenHandle {
  const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  const Ctor = browser.SpeechRecognition || browser.webkitSpeechRecognition
  if (!Ctor) throw new Error("Speech recognition is unavailable")
  const recognition = new Ctor()
  recognition.continuous = true
  recognition.interimResults = true
  recognition.lang = "en-US"
  let latest = ""
  let ignoreEnd = false
  let silence: number | undefined
  recognition.onresult = (event) => {
    let finalText = ""
    let interim = ""
    for (let index = 0; index < event.results.length; index += 1) {
      const piece = event.results[index][0]?.transcript || ""
      if (event.results[index].isFinal) finalText += `${piece} `
      else interim += piece
    }
    latest = `${finalText}${interim}`.trim()
    handlers.onTranscript(latest, Boolean(interim.trim()))
    window.clearTimeout(silence)
    if (!interim.trim() && finalText.trim()) silence = window.setTimeout(() => recognition.stop(), 1700)
  }
  recognition.onerror = (event) => {
    if (event.error === "aborted" || event.error === "no-speech") return
    handlers.onError(event.error)
  }
  recognition.onend = () => {
    window.clearTimeout(silence)
    if (!ignoreEnd) handlers.onEnd(latest.trim())
  }
  recognition.start()
  return {
    release: () => {
      ignoreEnd = true
      window.clearTimeout(silence)
      try { recognition.abort() } catch { /* already stopped */ }
    },
    finish: () => {
      window.clearTimeout(silence)
      try { recognition.stop() } catch { /* already stopped */ }
    },
  }
}
