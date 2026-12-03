"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Activity, ArrowLeft, ArrowRight, AudioLines, CheckCircle2, Clock3, Headphones, Loader2, Mic, MicOff, Plus, Send, Sparkles, Trophy, Volume2, VolumeX, X } from "lucide-react"
import { useAuth } from "@/context/auth-context"
import { speakText, speechSupport, startListening, stopSpeaking, unlockSpeech, type ListenHandle, type SpeechSupport } from "@/lib/interview-voice"

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001"
const DOMAINS = ["Data Structures and Algorithms", "System Design", "DBMS", "Operating Systems", "Computer Networks", "Object-Oriented Programming", "JavaScript", "React / React Native", "Backend Development", "Machine Learning", "Generative AI"]

type Evaluation = { verdict: string; score: number; feedback: string; conceptsCovered: string[]; missingConcepts: string[]; incorrectStatements: string[] }
type Turn = { question: string; answer: string; isFollowUp?: boolean }
type Question = { id: string; sequence: number; domain: string; topic?: string; question: string; rootQuestion?: string; answer?: string; evaluation?: Evaluation | null; followUps?: string[]; turns?: Turn[]; isFollowUp?: boolean; promptKey?: string }
type Report = { overallScore: number; assessment: string; strengths: string[]; weakAreas: string[]; incorrectConcepts: string[]; undercoveredConcepts: string[]; improvementSuggestions: string[]; recommendedTopics: string[]; practiceQuestions: string[]; domainPerformance: { domain: string; score: number }[]; questionScores: { sequence: number; score: number; feedback: string }[] }
type Session = { id: string; domain: string; difficulty: string; duration: number; mode: string; questionLimit: number; status: string; report?: Report | null; createdAt: string; startedAt?: string }
type HistoryItem = Session & { questionCount: number }
type Loaded = { session: Session; questions: Question[]; currentQuestion?: Question | null }
type AnswerResponse = Loaded & { report?: Report; completed?: boolean; completedQuestion?: Question }
type VoicePhase = "idle" | "speaking" | "listening" | "thinking"
type IntroStyle = "start" | "resume" | "next"

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}/api/interviews${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init?.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || "Interview service is unavailable")
  return data as T
}

function spokenLine(style: IntroStyle, question: Question, session: Session) {
  if (question.isFollowUp) return `Thanks. Let me follow up. ${question.question}`
  if (style === "start") return `Hello. I'll ask you ${session.questionLimit} ${session.difficulty.toLowerCase()} questions about ${session.domain}. Here is the first one. ${question.question}`
  if (style === "resume") return `Welcome back. Here is where we left off. ${question.question}`
  return `Thanks. Next question. ${question.question}`
}

export function InterviewPrepContent() {
  const { token } = useAuth()
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [session, setSession] = useState<Session | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [domain, setDomain] = useState(DOMAINS[0])
  const [difficulty, setDifficulty] = useState("Medium")
  const [duration, setDuration] = useState(30)
  const [questionLimit, setQuestionLimit] = useState(5)
  const [answer, setAnswer] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const [recording, setRecording] = useState(false)
  const [comparisonScore, setComparisonScore] = useState<number | null>(null)
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle")
  const [handsFree, setHandsFree] = useState(true)
  const [muted, setMuted] = useState(false)
  const [commitIn, setCommitIn] = useState<number | null>(null)
  const [support, setSupport] = useState<SpeechSupport>({ tts: false, stt: false })

  const answerRef = useRef("")
  const busyRef = useRef(false)
  const handsFreeRef = useRef(true)
  const mutedRef = useRef(false)
  const sessionRef = useRef<Session | null>(null)
  const questionRef = useRef<Question | null>(null)
  const introRef = useRef<IntroStyle>("next")
  const spokenKey = useRef("")
  const lastSpokenText = useRef("")
  const listenRef = useRef<ListenHandle | null>(null)
  const listenGeneration = useRef(0)
  const stopSpeakRef = useRef<(() => void) | null>(null)
  const missesRef = useRef(0)
  const submitRef = useRef<() => void>(() => {})
  answerRef.current = answer
  sessionRef.current = session
  questionRef.current = question

  const releaseMic = () => {
    listenGeneration.current += 1
    listenRef.current?.release()
    listenRef.current = null
    setRecording(false)
  }
  const stopVoice = () => {
    setCommitIn(null)
    releaseMic()
    stopSpeakRef.current?.()
    stopSpeakRef.current = null
    stopSpeaking()
    setVoicePhase("idle")
  }

  const loadHistory = useCallback(async () => {
    if (!token) return
    try { const data = await api<{ sessions: HistoryItem[] }>("", token); setHistory(data.sessions) } catch (e) { setError((e as Error).message) }
  }, [token])
  useEffect(() => { loadHistory() }, [loadHistory])
  useEffect(() => { setSupport(speechSupport()) }, [])
  useEffect(() => () => { stopSpeaking(); listenRef.current?.release() }, [])

  useEffect(() => {
    if (!session || session.status !== "IN_PROGRESS" || !session.startedAt) return
    const endsAt = new Date(session.startedAt).getTime() + session.duration * 60 * 1000
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [session?.id, session?.status, session?.startedAt, session?.duration])

  const showResults = (data: AnswerResponse) => {
    const prior = history.find((item) => item.domain === data.session.domain && item.id !== data.session.id && item.report)
    setComparisonScore(prior?.report?.overallScore ?? null)
    setSession(data.session)
    setQuestions(data.questions || [])
    setReport(data.report || data.session.report || null)
    setQuestion(null)
    setAnswer("")
    setVoicePhase("idle")
  }

  const submit = useCallback(async () => {
    const currentSession = sessionRef.current
    const currentQuestion = questionRef.current
    const submitted = answerRef.current.trim()
    if (!token || !currentSession || !currentQuestion || !submitted || busyRef.current) return
    busyRef.current = true
    stopVoice()
    setBusy(true)
    setError("")
    setVoicePhase("thinking")
    introRef.current = "next"
    try {
      const data = await api<AnswerResponse>(`/${currentSession.id}/answer`, token, { method: "POST", body: JSON.stringify({ answer: submitted }) })
      if (data.completed) {
        showResults(data)
        await loadHistory()
      } else if (data.currentQuestion) {
        const done = data.completedQuestion
        if (done) setQuestions((prev) => [...prev.filter((item) => item.id !== done.id), done])
        setSession(data.session)
        setQuestion(data.currentQuestion)
        setAnswer("")
      }
    } catch (e) {
      setError((e as Error).message)
      setVoicePhase("idle")
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [token, history, loadHistory])
  submitRef.current = () => { void submit() }

  useEffect(() => {
    if (commitIn === null) return
    if (commitIn <= 0) {
      setCommitIn(null)
      submitRef.current()
      return
    }
    const timer = window.setTimeout(() => setCommitIn((value) => (value === null ? null : value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [commitIn])

  const beginListening = useCallback(() => {
    listenGeneration.current += 1
    const generation = listenGeneration.current
    listenRef.current?.release()
    listenRef.current = null
    if (!speechSupport().stt) {
      setHandsFree(false)
      handsFreeRef.current = false
      setVoicePhase("idle")
      setError("This browser can't hear answers. Type your response, or open this page in Chrome or Edge.")
      return
    }
    setError("")
    setRecording(true)
    setVoicePhase("listening")
    try {
      listenRef.current = startListening({
        onTranscript: (text) => {
          if (text) missesRef.current = 0
          setAnswer(text)
        },
        onError: (code) => {
          if (generation !== listenGeneration.current) return
          releaseMic()
          setVoicePhase("idle")
          if (code === "not-allowed") setError("Microphone permission was denied. Allow the mic in your browser, or type your answer.")
          else setError(`Microphone stopped (${code}). Your draft is still available.`)
        },
        onEnd: (finalText) => {
          if (generation !== listenGeneration.current) return
          listenRef.current = null
          setRecording(false)
          const text = finalText.trim()
          if (text) setAnswer(text)
          if (busyRef.current) return
          if (handsFreeRef.current && text.length >= 8) {
            setVoicePhase("idle")
            setCommitIn(2)
            return
          }
          if (handsFreeRef.current && !text && missesRef.current < 2 && questionRef.current) {
            missesRef.current += 1
            window.setTimeout(() => { if (generation === listenGeneration.current && !busyRef.current && questionRef.current) beginListening() }, 250)
            return
          }
          setVoicePhase("idle")
          if (!text) setError("I didn't catch that. Speak again, or type your answer.")
        },
      })
    } catch {
      releaseMic()
      setVoicePhase("idle")
      setError("Could not start the microphone. Check the permission and try again.")
    }
  }, [])

  useEffect(() => {
    const activeSession = sessionRef.current
    if (!question?.promptKey || !activeSession || activeSession.status === "EVALUATING") {
      spokenKey.current = ""
      if (activeSession?.status === "EVALUATING") setVoicePhase("thinking")
      return
    }
    const key = question.promptKey
    const style = introRef.current
    let started = false
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled || spokenKey.current === key) return
      const latest = sessionRef.current
      if (!latest || latest.status === "EVALUATING") return
      spokenKey.current = key
      started = true
      introRef.current = "next"
      missesRef.current = 0
      const questionSpeech = spokenLine(style, question, latest)
      lastSpokenText.current = questionSpeech
      const capability = speechSupport()
      const continueListening = () => {
        if (cancelled || busyRef.current) return
        if (handsFreeRef.current && capability.stt) window.setTimeout(() => {
          if (!cancelled && !busyRef.current && questionRef.current?.promptKey === key) beginListening()
        }, 400)
        else setVoicePhase("idle")
      }
      if (mutedRef.current || !capability.tts) {
        continueListening()
        return
      }
      setVoicePhase("speaking")
      void speakText(questionSpeech, continueListening, token ?? undefined, (speechError) => {
        setError(speechError.message)
      }).then((stop) => {
        if (cancelled) stop()
        else stopSpeakRef.current = stop
      })
    }, 280)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      if (!started) introRef.current = style
      else spokenKey.current = ""
      stopSpeakRef.current?.()
      stopSpeakRef.current = null
      stopSpeaking()
      listenGeneration.current += 1
      listenRef.current?.release()
      listenRef.current = null
      setRecording(false)
    }
  }, [question?.promptKey, beginListening])

  useEffect(() => {
    if (!token || !session || session.status !== "EVALUATING") return
    const timer = window.setInterval(async () => {
      try {
        const data = await api<Loaded>(`/${session.id}`, token)
        if (data.session.status === "EVALUATING") return
        if (data.session.status === "COMPLETED") showResults(data)
        else {
          introRef.current = "resume"
          setSession(data.session)
          setQuestions(data.questions || [])
          setQuestion(data.currentQuestion || null)
        }
      } catch { /* keep polling until the score is ready */ }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [token, session?.id, session?.status])

  const start = async () => {
    if (!token) return
    unlockSpeech()
    stopVoice()
    setBusy(true)
    setError("")
    try {
      const data = await api<{ session: Session; currentQuestion: Question }>("", token, { method: "POST", body: JSON.stringify({ domain, difficulty, duration, mode: "VOICE", questionLimit }) })
      introRef.current = "start"
      spokenKey.current = ""
      lastSpokenText.current = ""
      setSession(data.session)
      setQuestion(data.currentQuestion)
      setQuestions([])
      setReport(null)
      setAnswer("")
      setComparisonScore(null)
      setSecondsLeft(duration * 60)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const openHistory = async (item: HistoryItem) => {
    if (!token) return
    unlockSpeech()
    stopVoice()
    setBusy(true)
    setError("")
    try {
      const data = await api<Loaded>(`/${item.id}`, token)
      const prior = history.find((candidate) => candidate.domain === item.domain && candidate.id !== item.id && candidate.report)
      setComparisonScore(prior?.report?.overallScore ?? null)
      introRef.current = data.currentQuestion ? "resume" : "next"
      spokenKey.current = ""
      lastSpokenText.current = ""
      setSession(data.session)
      setQuestions(data.questions || [])
      setQuestion(data.currentQuestion || null)
      setReport(data.session.status === "COMPLETED" ? data.session.report || null : null)
      setAnswer("")
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const finish = async () => {
    if (!token || !session || busyRef.current) return
    busyRef.current = true
    const draft = answerRef.current.trim()
    stopVoice()
    setBusy(true)
    setError("")
    setVoicePhase("thinking")
    try {
      const data = await api<AnswerResponse>(`/${session.id}/finish`, token, { method: "POST", body: JSON.stringify({ answer: draft }) })
      if (data.completed) {
        showResults(data)
        await loadHistory()
      } else {
        setSession(null)
        setQuestion(null)
        setQuestions([])
        setReport(null)
        setVoicePhase("idle")
        await loadHistory()
      }
    } catch (e) {
      setError((e as Error).message)
      setVoicePhase("idle")
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const leave = () => {
    stopVoice()
    setSession(null)
    setQuestion(null)
    setQuestions([])
    setReport(null)
    setAnswer("")
    void loadHistory()
  }

  const replay = () => {
    if (!question || !session || busy) return
    releaseMic()
    setCommitIn(null)
    if (muted || !speechSupport().tts) {
      if (handsFreeRef.current) beginListening()
      return
    }
    setVoicePhase("speaking")
    void speakText(lastSpokenText.current || question.question, () => {
      if (handsFreeRef.current && !busyRef.current) beginListening()
      else setVoicePhase("idle")
    }, token ?? undefined, (speechError) => {
      setError(speechError.message)
    }).then((stop) => { stopSpeakRef.current = stop })
  }

  const toggleMic = () => {
    if (busy) return
    setCommitIn(null)
    if (recording) {
      listenRef.current?.finish()
      return
    }
    stopSpeakRef.current?.()
    stopSpeakRef.current = null
    stopSpeaking()
    beginListening()
  }

  const toggleHandsFree = () => {
    if (!support.stt) {
      setError("Voice answers need Chrome or Edge. You can still type, and the interviewer will speak when this browser allows it.")
      return
    }
    const next = !handsFree
    handsFreeRef.current = next
    setHandsFree(next)
    setCommitIn(null)
    if (!next) {
      releaseMic()
      if (voicePhase === "listening") setVoicePhase("idle")
    } else if (voicePhase !== "speaking" && question && !busy) beginListening()
  }

  const toggleMute = () => {
    const next = !muted
    mutedRef.current = next
    setMuted(next)
    if (next) {
      stopSpeakRef.current?.()
      stopSpeakRef.current = null
      stopSpeaking()
      if (voicePhase === "speaking" && handsFreeRef.current) beginListening()
      else if (voicePhase === "speaking") setVoicePhase("idle")
    }
  }

  const average = useMemo(() => {
    const scores = history.map((item) => item.report?.overallScore).filter((score): score is number => typeof score === "number")
    return scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null
  }, [history])
  const time = secondsLeft === null ? "--:--" : `${Math.floor(secondsLeft / 60).toString().padStart(2, "0")}:${(secondsLeft % 60).toString().padStart(2, "0")}`
  const phaseLabel = voicePhase === "speaking" ? "Interviewer is speaking" : voicePhase === "listening" ? "Listening — answer out loud" : voicePhase === "thinking" ? "Scoring your answer" : handsFree ? "Conversation mode" : "Type or tap the mic"
  const progress = question && session ? Math.min(100, Math.max(question.sequence === 1 ? 6 : 0, ((question.sequence - 1) / session.questionLimit) * 100)) : 0
  const locked = busy || session?.status === "EVALUATING"

  return <div className="space-y-6 text-slate-100">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.2em] text-blue-300"><Sparkles className="h-4 w-4" /> Interview studio</p>
        <h1 className="text-3xl font-semibold tracking-tight">Interview Prep</h1>
        <p className="mt-2 text-sm text-slate-400">Practice a spoken mock interview. The interviewer asks out loud, listens, and follows up.</p>
      </div>
      {session && <button onClick={leave} className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5">Dashboard</button>}
    </div>
    {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X className="h-4 w-4" /></button></div>}
    {!session && <>
      <section className="grid gap-4 sm:grid-cols-3">
        <Metric icon={<Trophy />} label="Average score" value={average === null ? "—" : `${average}/100`} hint={average === null ? "Complete an interview to see progress" : "Across completed interviews"} />
        <Metric icon={<Activity />} label="Completed" value={String(history.filter((item) => item.status === "COMPLETED").length)} hint="Saved practice sessions" />
        <Metric icon={<Clock3 />} label="Recent practice" value={history.length ? new Date(history[0].createdAt).toLocaleDateString() : "—"} hint={history[0]?.domain || "Start your first interview"} />
      </section>
      {history.some((item) => item.report) && <DomainProgress history={history} />}
      <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-xl shadow-black/10">
        <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-blue-400/10 p-3 text-blue-300"><Plus className="h-5 w-5" /></div><div><h2 className="text-lg font-semibold">Configure a practice session</h2><p className="text-sm text-slate-400">Choose a focus. The interviewer will speak each question and listen for your answer.</p></div></div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Interview domain"><select value={domain} onChange={(e) => setDomain(e.target.value)}>{DOMAINS.map((item) => <option key={item}>{item}</option>)}</select></Field>
          <Field label="Difficulty"><select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>{["Easy", "Medium", "Hard"].map((item) => <option key={item}>{item}</option>)}</select></Field>
          <Field label="Duration"><select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>{[15, 30, 45].map((item) => <option key={item} value={item}>{item} minutes</option>)}</select></Field>
          <Field label="Interview mode">
            <div className="flex items-center gap-2 rounded-xl border border-blue-400/30 bg-blue-400/10 px-4 py-3 text-sm text-blue-100"><Headphones className="h-4 w-4" /> Voice conversation</div>
            <p className="mt-2 text-xs leading-5 text-slate-500">Questions are spoken. After a short pause, your answer is sent. You can edit the transcript before it goes. {support.stt ? "Microphone ready in this browser." : "Use Chrome or Edge for the microphone. Questions are still spoken, and you can type."}</p>
          </Field>
          <Field label="Main questions"><select value={questionLimit} onChange={(e) => setQuestionLimit(Number(e.target.value))}>{[3, 5, 7, 10, 12].map((item) => <option key={item} value={item}>{item} questions</option>)}</select></Field>
          <div className="flex items-end"><button disabled={busy} onClick={start} className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-500 px-5 py-3 font-medium text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-400 disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy ? "Preparing interview…" : "Start interview"}<ArrowRight className="h-4 w-4" /></button></div>
        </div>
      </section>
      <section className="rounded-2xl border border-white/10 bg-slate-900/50 p-6">
        <div className="mb-4"><h2 className="font-semibold">Previous interviews</h2><p className="mt-1 text-sm text-slate-400">Resume an open session or review a finished one.</p></div>
        {history.length === 0 ? <div className="rounded-xl border border-dashed border-white/10 py-10 text-center text-sm text-slate-500">Your interview history will appear here.</div> : <div className="divide-y divide-white/5">{history.map((item) => <button key={item.id} onClick={() => openHistory(item)} className="flex w-full flex-wrap items-center justify-between gap-3 py-4 text-left hover:bg-white/[.02]"><span><span className="block font-medium">{item.domain}</span><span className="mt-1 block text-xs text-slate-500">{item.difficulty} · {item.duration} min · {new Date(item.createdAt).toLocaleDateString()}</span></span><span className="flex items-center gap-3 text-sm"><span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-300">{item.status === "COMPLETED" ? "Completed" : item.status === "CANCELLED" ? "Cancelled" : "Resume"}</span>{item.report && <strong className="text-blue-200">{item.report.overallScore}/100</strong>}<ArrowRight className="h-4 w-4 text-slate-500" /></span></button>)}</div>}
      </section>
    </>}
    {session && question && <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 md:p-8">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="rounded-full border border-blue-400/20 bg-blue-400/10 px-3 py-1 text-xs text-blue-200">{session.domain}</span>
            <p className="mt-3 text-sm text-slate-400">{session.difficulty} · {question.isFollowUp ? `Follow-up · Question ${question.sequence}` : `Question ${question.sequence}`} of {session.questionLimit}</p>
          </div>
          <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-sm ${secondsLeft !== null && secondsLeft < 60 ? "border-amber-400/30 text-amber-200" : "border-white/10 text-slate-200"}`}><Clock3 className="h-4 w-4" />{time}</div>
        </div>
        {secondsLeft === 0 && <p role="status" className="-mt-4 mb-6 rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-sm text-amber-100">Time is up. Submit this answer, or end the interview to score what you have already completed.</p>}
        <div className="mb-8 h-1.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-blue-400 transition-all" style={{ width: `${progress}%` }} /></div>
        <div className="mb-8 rounded-2xl border border-blue-400/15 bg-blue-400/[.04] p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-300"><Sparkles className="h-4 w-4" /> Interviewer</p>
            <button type="button" onClick={toggleMute} className="flex items-center gap-2 text-xs text-slate-400 hover:text-slate-200" aria-pressed={muted}>{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}{muted ? "Voice muted" : "Mute voice"}</button>
          </div>
          <div className={`mx-auto mb-5 grid h-24 w-24 place-items-center rounded-full border ${voicePhase === "speaking" ? "animate-pulse border-blue-300/60 bg-blue-500/20 shadow-[0_0_48px_rgba(59,130,246,0.35)]" : voicePhase === "listening" ? "animate-pulse border-emerald-300/50 bg-emerald-400/10 shadow-[0_0_48px_rgba(16,185,129,0.28)]" : "border-white/10 bg-white/[.03]"}`} aria-hidden>
            {voicePhase === "listening" ? <Mic className="h-8 w-8 text-emerald-200" /> : <AudioLines className="h-8 w-8 text-blue-200" />}
          </div>
          <p role="status" aria-live="polite" className="mb-4 text-center text-sm text-slate-300">{locked ? "Scoring your answer…" : phaseLabel}</p>
          <p className="text-lg leading-8 text-slate-100">{question.question}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={replay} disabled={locked} className="flex items-center gap-2 text-xs text-blue-200 disabled:opacity-50"><Headphones className="h-4 w-4" /> Replay question</button>
            <button type="button" onClick={toggleHandsFree} className="text-xs text-slate-400 hover:text-slate-200">{handsFree ? "Switch to manual submit" : "Switch to conversation mode"}</button>
          </div>
        </div>
        {!!question.turns?.length && <div className="mb-6 space-y-3">{question.turns.map((turn, index) => <div key={`${turn.question}-${index}`} className="rounded-xl border border-white/5 bg-white/[.02] p-3"><p className="text-xs text-blue-200">{turn.isFollowUp ? "Follow-up" : "Earlier answer"}</p><p className="mt-1 text-sm text-slate-300">{turn.question}</p><p className="mt-2 text-sm text-slate-500">{turn.answer}</p></div>)}</div>}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="answer" className="block text-sm font-medium text-slate-200">Your response</label>
          <button type="button" aria-pressed={recording} onClick={toggleMic} disabled={locked} className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm transition disabled:opacity-50 ${recording ? "border-rose-400/30 bg-rose-400/10 text-rose-200" : "border-blue-400/25 bg-blue-400/10 text-blue-100 hover:bg-blue-400/15"}`}>{recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{recording ? "Stop and review" : "Answer with microphone"}</button>
        </div>
        <textarea id="answer" value={answer} onChange={(e) => { setAnswer(e.target.value); setCommitIn(null); if (recording) { releaseMic(); setVoicePhase("idle") } }} placeholder="Your spoken answer appears here. You can edit it before it is sent…" rows={7} maxLength={12000} disabled={locked} className="w-full resize-y rounded-xl border border-white/10 bg-black/20 p-4 text-sm leading-6 text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-400/40 disabled:opacity-60" />
        <p role="status" className="mt-2 text-xs text-slate-500">{commitIn !== null ? `Sending your answer in ${commitIn}s. Edit the text to cancel.` : recording ? "Listening… a short pause sends the answer. Headphones keep the mic from hearing the interviewer." : handsFree ? "Conversation mode is on. The mic opens when the interviewer finishes." : "Tap the mic or type. Nothing is submitted until you send it."}</p>
        {commitIn !== null && <button type="button" onClick={() => setCommitIn(null)} className="mt-3 rounded-xl border border-white/10 px-3 py-2 text-xs text-slate-300">Wait, let me edit</button>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button disabled={locked} onClick={finish} className="rounded-xl px-3 py-2 text-sm text-slate-500 hover:text-slate-200">{locked ? "Finishing…" : "End interview"}</button>
          <button disabled={locked || !answer.trim()} onClick={() => { setCommitIn(null); void submit() }} className="flex items-center gap-2 rounded-xl bg-blue-500 px-5 py-3 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-50">{locked ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{locked ? "Evaluating…" : "Submit answer"}</button>
        </div>
      </div>
      <aside className="space-y-4">
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <p className="flex items-center gap-2 text-sm font-medium"><Activity className="h-4 w-4 text-blue-300" /> Session progress</p>
          <p className="mt-5 text-3xl font-semibold">{question.sequence}<span className="text-base text-slate-500"> / {session.questionLimit}</span></p>
          <p className="mt-2 text-xs text-slate-500">{questions.length} main {questions.length === 1 ? "question" : "questions"} scored. Follow-ups stay on the current question.</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <p className="text-sm font-medium">Conversation</p>
          {questions.length === 0 && !question.turns?.length ? <p className="mt-4 text-sm text-slate-500">Your submitted answers will show here.</p> : <div className="mt-4 space-y-3">{questions.map((item) => <div key={item.id} className="rounded-xl bg-white/[.03] p-3"><p className="text-xs text-blue-200">Question {item.sequence}</p><p className="mt-1 line-clamp-2 text-xs text-slate-400">{item.question}</p>{item.answer && <p className="mt-2 line-clamp-2 border-l border-white/10 pl-2 text-xs text-slate-500">{item.answer}</p>}</div>)}</div>}
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[.02] p-4 text-xs text-slate-500"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />Scores stay hidden until the interview ends. Use headphones so the microphone does not pick up the interviewer.</div>
      </aside>
    </section>}
    {session && !question && report && <Results report={report} questions={questions} comparisonScore={comparisonScore} onBack={leave} />}
    {session && !question && !report && <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-8 text-center"><h2 className="text-xl font-semibold">{session.status === "CANCELLED" ? "Interview ended" : session.status === "EVALUATING" ? "Scoring your answer" : "Interview details"}</h2><p className="mt-2 text-sm text-slate-400">{session.status === "CANCELLED" ? "This session was cancelled before any scored answers." : session.status === "EVALUATING" ? "Hang on while the last answer is scored." : "This session has no active question."}</p>{session.status === "EVALUATING" && <Loader2 className="mx-auto mt-5 h-5 w-5 animate-spin text-blue-300" />}<button className="mx-auto mt-5 flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm" onClick={leave}><ArrowLeft className="h-4 w-4" />Back to dashboard</button></section>}
  </div>
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm text-slate-300"><span className="mb-2 block">{label}</span>{typeof children === "object" && (children as { type?: string })?.type === "select" ? <div className="[&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:border-white/10 [&_select]:bg-slate-950 [&_select]:px-3 [&_select]:py-3 [&_select]:text-sm [&_select]:text-slate-100 [&_select]:outline-none">{children}</div> : children}</label>
}
function Metric({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: string }) {
  return <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-5"><div className="flex items-center justify-between text-sm text-slate-400"><span>{label}</span><span className="text-blue-300">{icon}</span></div><p className="mt-3 text-2xl font-semibold">{value}</p><p className="mt-1 text-xs text-slate-500">{hint}</p></div>
}
function Results({ report, questions, comparisonScore, onBack }: { report: Report; questions: Question[]; comparisonScore: number | null; onBack: () => void }) {
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/70 p-6">
      <div><p className="flex items-center gap-2 text-xs uppercase tracking-widest text-blue-300"><Trophy className="h-4 w-4" /> Interview report</p><h2 className="mt-2 text-2xl font-semibold">{report.assessment}</h2><p className="mt-1 text-sm text-slate-400">A performance review based on the quality of your answers.</p></div>
      <div className="text-right"><p className="text-4xl font-semibold text-blue-200">{report.overallScore}</p><p className="text-xs text-slate-500">out of 100</p>{comparisonScore !== null && <p className="mt-2 text-xs text-slate-400">Previous same-domain score: {comparisonScore}</p>}</div>
    </div>
    <div className="grid gap-4 lg:grid-cols-2"><ReportList title="Strengths" items={report.strengths} color="text-emerald-200" /><ReportList title="Areas to improve" items={report.weakAreas} color="text-amber-200" /><ReportList title="Incorrect concepts" items={report.incorrectConcepts} color="text-rose-200" /><ReportList title="Concepts to revisit" items={report.undercoveredConcepts} color="text-violet-200" /></div>
    <div className="grid gap-4 lg:grid-cols-2"><ReportList title="Actionable suggestions" items={report.improvementSuggestions} numbered /><ReportList title="Recommended topics" items={report.recommendedTopics} /></div>
    {report.questionScores?.length > 0 && <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6"><h3 className="font-semibold">Question breakdown</h3><div className="mt-4 space-y-3">{report.questionScores.map((item) => <div key={item.sequence} className="flex items-start justify-between gap-4 border-t border-white/5 pt-3"><div><p className="text-sm font-medium">Question {item.sequence}</p><p className="mt-1 text-sm text-slate-400">{item.feedback}</p></div><span className="shrink-0 rounded-full bg-white/5 px-3 py-1 text-sm text-blue-200">{item.score}/10</span></div>)}</div></div>}
    {report.practiceQuestions?.length > 0 && <ReportList title="Practice next" items={report.practiceQuestions} />}
    {questions.length > 0 && <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6"><h3 className="font-semibold">Your answers</h3><div className="mt-4 space-y-4">{questions.map((item) => {
      const turns = item.turns?.length ? item.turns : [{ question: item.question, answer: item.answer || "No response recorded", isFollowUp: false }]
      return <article key={item.id} className="border-t border-white/5 pt-4"><p className="text-xs text-blue-200">{item.topic || `Question ${item.sequence}`}</p>{turns.map((turn, index) => <div key={`${item.id}-${index}`} className="mt-3"><p className="text-xs uppercase tracking-wide text-slate-500">{turn.isFollowUp ? "Follow-up" : "Question"}</p><p className="mt-1 text-sm font-medium">{turn.question}</p><p className="mt-2 whitespace-pre-wrap text-sm text-slate-400">{turn.answer}</p></div>)}{item.evaluation && <div className="mt-3 rounded-xl bg-white/[.03] p-3"><p className="text-sm text-slate-300">{item.evaluation.feedback}</p>{item.evaluation.missingConcepts?.length > 0 && <p className="mt-2 text-xs text-amber-200">Review: {item.evaluation.missingConcepts.join(", ")}</p>}</div>}</article>
    })}</div></div>}
    <button onClick={onBack} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"><ArrowLeft className="h-4 w-4" />Back to dashboard</button>
  </section>
}
function ReportList({ title, items, color = "text-blue-200", numbered = false }: { title: string; items: string[]; color?: string; numbered?: boolean }) {
  return <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6"><h3 className={`font-semibold ${color}`}>{title}</h3>{items?.length ? <ul className="mt-4 space-y-2">{items.map((item, index) => <li key={`${index}-${item}`} className="flex gap-2 text-sm leading-6 text-slate-300"><span className={color}>{numbered ? `${index + 1}.` : "•"}</span><span>{item}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No specific items recorded.</p>}</div>
}
function DomainProgress({ history }: { history: HistoryItem[] }) {
  const grouped = new Map<string, number[]>()
  for (const item of history) if (item.report) grouped.set(item.domain, [...(grouped.get(item.domain) || []), item.report.overallScore])
  return <section className="rounded-2xl border border-white/10 bg-slate-900/50 p-5"><h2 className="text-sm font-semibold">Domain progress</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from(grouped.entries()).map(([name, scores]) => { const score = Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length); return <div key={name}><div className="mb-1 flex justify-between text-xs"><span className="text-slate-300">{name}</span><span className="text-slate-400">{score}%</span></div><div className="h-1.5 rounded-full bg-white/5"><div className="h-1.5 rounded-full bg-blue-400" style={{ width: `${score}%` }} /></div></div> })}</div></section>
}
