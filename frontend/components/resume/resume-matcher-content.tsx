"use client"

import { useState, useCallback } from "react"
import {
  Upload, FileText, Loader2, CheckCircle2, Sparkles,
  X, AlertCircle, AlignLeft, TrendingUp, XCircle, Lightbulb,
  RefreshCw,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useAuth } from "@/context/auth-context"
import { toast } from "@/hooks/use-toast"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001"

type MatchResult = {
  score: number
  breakdown?: ScoreBreakdown
  jobProfile?: JobProfile
  assessment: string
  suggestions: string[]
  missingSkills: string[]
  strengths: string[]
}

type ScoreBreakdown = {
  semantic: number
  skills: number
  experience: number
  keywords: number
  education: number
  seniority: number
}

type JobProfile = {
  requiredSkills: string[]
  preferredSkills: string[]
  titles: string[]
  yearsOfExperience: number | null
  seniority: string | null
  educationRequirements: string[]
  certificationRequirements: string[]
  keywords: string[]
}

function getResumeMatcherErrorMessage(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw ?? '')
  const normalized = msg.toLowerCase()

  if (!normalized) return "Something went wrong. Please try again."

  if (normalized.includes("streaming not supported")) {
    return "Your browser does not support streaming. Please try again."
  }

  if (normalized.includes("failed to upload resume") || normalized.includes("failed to upload")) {
    return "Could not upload your resume. Please try again."
  }

  if (normalized.includes("failed to match job") || normalized.includes("failed to match")) {
    return "We couldn’t generate the match results. Please try again."
  }

  if (normalized.includes("failed to re-index") || normalized.includes("re-index")) {
    return "Could not re-index your resume. Please try again."
  }

  if (normalized.includes("please upload a pdf file")) {
    return "Please upload a PDF file."
  }

  return "Something went wrong. Please try again."
}

function isPdf(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
}

export function ResumeMatcherContent() {
  const { user } = useAuth()
  const userId = user?._id !== undefined && user?._id !== null ? String(user._id) : "default"

  const [file, setFile] = useState<File | null>(null)
  const [jobDescription, setJobDescription] = useState("")
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [results, setResults] = useState<MatchResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [statusText, setStatusText] = useState("")
  const [isResumeIndexed, setIsResumeIndexed] = useState(false)

  const resetFile = () => {
    setFile(null)
    setResults(null)
    setError(null)
    setIsResumeIndexed(false)
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const droppedFile = e.dataTransfer.files[0]
    if (droppedFile && isPdf(droppedFile)) {
      setFile(droppedFile)
      setError(null)
      setResults(null)
      setIsResumeIndexed(false)
    } else if (droppedFile) {
      setError("Please upload a PDF file.")
      toast({
        variant: "destructive",
        title: "PDF required",
        description: "Please upload a PDF file.",
      })
    }
  }, [])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0]
    if (next && isPdf(next)) {
      setFile(next)
      setError(null)
      setResults(null)
      setIsResumeIndexed(false)
    } else if (next) {
      setError("Please upload a PDF file.")
      toast({
        variant: "destructive",
        title: "PDF required",
        description: "Please upload a PDF file.",
      })
    }
  }

  const handleAnalyze = async () => {
    if (!file || !jobDescription.trim()) return
    setError(null)
    setResults(null)
    setIsAnalyzing(true)

    try {
      if (!isResumeIndexed) {
        setStatusText("Uploading & indexing resume...")
        const formData = new FormData()
        formData.append("resume", file)
        formData.append("userId", userId)

        const uploadRes = await fetch(`${API_BASE_URL}/api/resume/upload`, {
          method: "POST",
          body: formData,
        })
        const uploadJson = await uploadRes.json().catch(() => ({}))
        if (!uploadRes.ok) throw new Error(uploadJson.error || "Failed to upload resume")

        setIsResumeIndexed(true)
        setStatusText(
          uploadJson.skipped
            ? "Resume already indexed! Analyzing..."
            : "Resume indexed! Analyzing..."
        )
      } else {
        setStatusText("Analyzing your resume...")
      }

      const matchRes = await fetch(`${API_BASE_URL}/api/resume/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobDescription: jobDescription.trim(), userId }),
      })

      if (!matchRes.ok) {
        const err = await matchRes.json().catch(() => ({}))
        throw new Error(err.error || "Failed to match job")
      }

      const reader = matchRes.body?.getReader()
      const decoder = new TextDecoder()
      if (!reader) throw new Error("Streaming not supported by browser")

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const text = decoder.decode(value)
        const lines = text.split("\n").filter((l) => l.startsWith("data: "))

        for (const line of lines) {
          const data = line.replace("data: ", "").trim()
          if (data === "[DONE]") {
            setIsAnalyzing(false)
            setStatusText("")
            break
          }

          try {
            const parsed = JSON.parse(data)

            if (parsed.type === "score") {
              setStatusText("Generating improvement suggestions...")
              setResults({
                score: parsed.score,
                breakdown: parsed.breakdown,
                jobProfile: parsed.jobProfile,
                assessment: "",
                suggestions: [],
                missingSkills: [],
                strengths: [],
              })
            }

            if (parsed.type === "error") throw new Error(parsed.message)

            if (parsed.type === "done") {
              setResults({
                score: parsed.data.score ?? 0,
                breakdown: parsed.data.breakdown,
                jobProfile: parsed.data.jobProfile,
                assessment: parsed.data.assessment ?? "",
                suggestions: Array.isArray(parsed.data.suggestions) ? parsed.data.suggestions : [],
                missingSkills: Array.isArray(parsed.data.missingSkills) ? parsed.data.missingSkills : [],
                strengths: Array.isArray(parsed.data.strengths) ? parsed.data.strengths : [],
              })
              setStatusText("")
              setIsAnalyzing(false)
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message !== "Unexpected end of JSON input") {
              throw parseErr
            }
          }
        }
      }
    } catch (err) {
      const safeMessage = getResumeMatcherErrorMessage(err)
      setError(safeMessage)
      toast({
        variant: "destructive",
        title: "Could not complete match",
        description: safeMessage,
      })
    } finally {
      setIsAnalyzing(false)
      setStatusText("")
    }
  }

  const handleForceReindex = async () => {
    if (!file) return
    setIsResumeIndexed(false)
    setResults(null)
    setError(null)

    try {
      setStatusText("Re-indexing resume...")
      setIsAnalyzing(true)
      const formData = new FormData()
      formData.append("resume", file)
      formData.append("userId", userId)
      formData.append("forceReindex", "true")

      const uploadRes = await fetch(`${API_BASE_URL}/api/resume/upload`, {
        method: "POST",
        body: formData,
      })
      const uploadJson = await uploadRes.json().catch(() => ({}))
      if (!uploadRes.ok) throw new Error(uploadJson.error || "Failed to re-index resume")

      setIsResumeIndexed(true)
      setError(null)
    } catch (err) {
      const safeMessage = getResumeMatcherErrorMessage(err)
      setError(safeMessage)
      toast({
        variant: "destructive",
        title: "Could not re-index",
        description: safeMessage,
      })
    } finally {
      setIsAnalyzing(false)
      setStatusText("")
    }
  }

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-emerald-400"
    if (score >= 60) return "text-amber-400"
    return "text-red-400"
  }

  const getScoreLabel = (score: number) => {
    if (score >= 80) return "Strong Match"
    if (score >= 60) return "Good Match"
    if (score >= 40) return "Moderate Match"
    return "Low Match"
  }

  const getBreakdownItems = (breakdown?: ScoreBreakdown) => {
    if (!breakdown) return []
    return [
      { label: "Semantic", value: breakdown.semantic },
      { label: "Skills", value: breakdown.skills },
      { label: "Experience", value: breakdown.experience },
      { label: "Keywords", value: breakdown.keywords },
      { label: "Education", value: breakdown.education },
      { label: "Seniority", value: breakdown.seniority },
    ]
  }

  const hasJobProfile = (profile?: JobProfile) => {
    if (!profile) return false
    return Boolean(
      profile.requiredSkills.length ||
      profile.preferredSkills.length ||
      profile.titles.length ||
      profile.yearsOfExperience ||
      profile.seniority ||
      profile.educationRequirements.length ||
      profile.certificationRequirements.length
    )
  }

  const renderRequirementBadges = (items: string[], tone: "blue" | "emerald" | "amber" = "blue") => {
    const toneClasses = {
      blue: "border-blue-500/30 bg-[rgba(59,130,246,0.1)] text-blue-300",
      emerald: "border-emerald-500/30 bg-[rgba(34,197,94,0.1)] text-emerald-300",
      amber: "border-amber-500/30 bg-[rgba(251,191,36,0.1)] text-amber-300",
    }

    return items.slice(0, 10).map((item) => (
      <Badge
        key={item}
        title={item}
        className={`rounded-[8px] border px-3 py-1 text-xs ${toneClasses[tone]}`}
      >
        {item}
      </Badge>
    ))
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="midnight-page-title">Resume Matcher</h2>
        <p className="midnight-page-subtitle mt-1">
          Upload your resume and paste a job description to get AI-powered improvement suggestions.
        </p>
      </div>

      {error && (
        <Alert
          variant="destructive"
          className="border-red-500/40 bg-[rgba(239,68,68,0.08)] text-[#fecaca] [&>svg]:text-red-400"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Could not complete match</AlertTitle>
          <AlertDescription className="text-red-200/90">{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Resume Upload */}
        <Card className="midnight-glass-card">
          <CardHeader>
            <CardTitle className="midnight-card-title flex items-center justify-between">
              <span className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-[#3b82f6]" />
                Your Resume
              </span>
              {isResumeIndexed && file && (
                <button
                  onClick={handleForceReindex}
                  className="flex items-center gap-1 text-xs text-[#64748b] hover:text-[#94a3b8] transition-colors"
                  title="Re-index resume"
                >
                  <RefreshCw className="h-3 w-3" />
                  Re-index
                </button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-[12px] border-2 border-dashed transition-all duration-200 ${
                isDragging
                  ? "border-[#3b82f6] bg-[rgba(59,130,246,0.12)]"
                  : file
                    ? "border-emerald-500/50 bg-[rgba(34,197,94,0.1)]"
                    : "border-[rgba(255,255,255,0.12)] hover:border-[rgba(59,130,246,0.45)] hover:bg-[rgba(255,255,255,0.04)]"
              }`}
            >
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              {file ? (
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[rgba(34,197,94,0.15)]">
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  </div>
                  <p className="font-medium text-[#f1f5f9]">{file.name}</p>
                  <p className="text-sm text-[#64748b]">{(file.size / 1024).toFixed(1)} KB</p>
                  {isResumeIndexed && (
                    <Badge className="rounded-[8px] border border-emerald-500/30 bg-[rgba(34,197,94,0.1)] text-emerald-300 text-xs">
                      ✓ Indexed
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-1 rounded-[8px] text-[#94a3b8] hover:bg-[rgba(255,255,255,0.06)]"
                    onClick={(e) => { e.stopPropagation(); resetFile() }}
                  >
                    <X className="mr-1 h-4 w-4" /> Remove
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 p-4 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[rgba(255,255,255,0.06)]">
                    <Upload className="h-6 w-6 text-[#64748b]" />
                  </div>
                  <p className="font-medium text-[#f1f5f9]">Drag and drop your resume</p>
                  <p className="text-sm text-[#64748b]">PDF only — click to browse</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Job Description */}
        <Card className="midnight-glass-card">
          <CardHeader>
            <CardTitle className="midnight-card-title flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#60a5fa]" />
              Job Description
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              placeholder="Paste the job description here..."
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              className="min-h-[200px] resize-none rounded-[12px] border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.03)] text-[#f1f5f9] placeholder:text-[#64748b] focus-visible:border-[rgba(59,130,246,0.45)] focus-visible:ring-[rgba(59,130,246,0.2)]"
            />
            <p className="mt-2 text-xs text-[#64748b]">
              {jobDescription.length} characters
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Analyze Button */}
      <div className="flex flex-col items-center gap-2">
        <Button
          size="lg"
          onClick={handleAnalyze}
          disabled={!file || !jobDescription.trim() || isAnalyzing}
          className="rounded-[8px] px-8 transition-all duration-200"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              {statusText || "Analyzing..."}
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-5 w-5" />
              {results ? "Analyze Again" : "Analyze Match"}
            </>
          )}
        </Button>
        {isAnalyzing && (
          <p className="text-xs text-[#64748b]">
            This takes ~30 seconds due to AI rate limits
          </p>
        )}
      </div>

      {/* Results */}
      {results && (
        <div className="space-y-6">

          {/* Score + Assessment */}
          <Card className="midnight-glass-card overflow-hidden">
            <CardContent className="p-0">
              <div className="flex flex-col md:flex-row">
                <div className="flex flex-col items-center justify-center border-b border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-8 md:w-1/3 md:border-b-0 md:border-r">
                  <div className="relative flex h-40 w-40 items-center justify-center">
                    <svg className="h-40 w-40 -rotate-90 transform">
                      <circle
                        cx="80" cy="80" r="70"
                        stroke="currentColor" strokeWidth="12" fill="none"
                        className="text-[rgba(255,255,255,0.12)]"
                      />
                      <circle
                        cx="80" cy="80" r="70"
                        stroke="currentColor" strokeWidth="12" fill="none"
                        strokeDasharray={440}
                        strokeDashoffset={440 - (440 * results.score) / 100}
                        strokeLinecap="round"
                        className={`transition-all duration-700 ${getScoreColor(results.score)}`}
                      />
                    </svg>
                    <div className="absolute flex flex-col items-center">
                      <span className={`text-4xl font-bold ${getScoreColor(results.score)}`}>
                        {results.score}%
                      </span>
                      <span className="text-sm text-[#64748b]">Match Score</span>
                    </div>
                  </div>
                  <span className={`mt-2 text-sm font-medium ${getScoreColor(results.score)}`}>
                    {getScoreLabel(results.score)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-center gap-4 p-6">
                  {results.assessment ? (
                    <div className="flex items-start gap-2">
                      <AlignLeft className="mt-0.5 h-5 w-5 shrink-0 text-[#60a5fa]" />
                      <div>
                        <h4 className="text-sm font-medium text-[#f1f5f9]">Assessment</h4>
                        <p className="mt-1 text-sm leading-relaxed text-[#94a3b8]">
                          {results.assessment}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-[#64748b]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span className="text-sm">Generating assessment...</span>
                    </div>
                  )}

                  {results.suggestions.length > 0 && (
                    <div className="flex gap-4 border-t border-[rgba(255,255,255,0.06)] pt-4">
                      <div className="text-center">
                        <p className="text-lg font-bold text-amber-400">{results.suggestions.length}</p>
                        <p className="text-xs text-[#64748b]">Suggestions</p>
                      </div>
                      <div className="text-center">
                        <p className="text-lg font-bold text-red-400">{results.missingSkills.length}</p>
                        <p className="text-xs text-[#64748b]">Missing Skills</p>
                      </div>
                      <div className="text-center">
                        <p className="text-lg font-bold text-emerald-400">{results.strengths.length}</p>
                        <p className="text-xs text-[#64748b]">Strengths</p>
                      </div>
                    </div>
                  )}

                  {results.breakdown && (
                    <div className="grid gap-3 border-t border-[rgba(255,255,255,0.06)] pt-4 sm:grid-cols-2">
                      {getBreakdownItems(results.breakdown).map((item) => (
                        <div key={item.label} className="space-y-1">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="font-medium text-[#cbd5e1]">{item.label}</span>
                            <span className={getScoreColor(item.value)}>{item.value}%</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]">
                            <div
                              className="h-full rounded-full bg-[#3b82f6] transition-all duration-700"
                              style={{ width: `${Math.max(0, Math.min(100, item.value))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {hasJobProfile(results.jobProfile) && results.jobProfile && (
            <Card className="midnight-glass-card">
              <CardHeader>
                <CardTitle className="midnight-card-title flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[#60a5fa]" />
                  Job Requirements Detected
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-5 lg:grid-cols-2">
                  {results.jobProfile.requiredSkills.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-medium uppercase tracking-normal text-[#64748b]">
                        Required Skills
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {renderRequirementBadges(results.jobProfile.requiredSkills, "blue")}
                      </div>
                    </div>
                  )}

                  {results.jobProfile.preferredSkills.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-medium uppercase tracking-normal text-[#64748b]">
                        Preferred Skills
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {renderRequirementBadges(results.jobProfile.preferredSkills, "emerald")}
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="mb-2 text-xs font-medium uppercase tracking-normal text-[#64748b]">
                      Role Signals
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {results.jobProfile.seniority && (
                        <Badge className="rounded-[8px] border border-amber-500/30 bg-[rgba(251,191,36,0.1)] px-3 py-1 text-xs text-amber-300">
                          {results.jobProfile.seniority}
                        </Badge>
                      )}
                      {results.jobProfile.yearsOfExperience && (
                        <Badge className="rounded-[8px] border border-amber-500/30 bg-[rgba(251,191,36,0.1)] px-3 py-1 text-xs text-amber-300">
                          {results.jobProfile.yearsOfExperience}+ years
                        </Badge>
                      )}
                      {renderRequirementBadges(results.jobProfile.titles, "amber")}
                    </div>
                  </div>

                  {(results.jobProfile.educationRequirements.length > 0 ||
                    results.jobProfile.certificationRequirements.length > 0) && (
                    <div>
                      <h4 className="mb-2 text-xs font-medium uppercase tracking-normal text-[#64748b]">
                        Education & Certifications
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {renderRequirementBadges(
                          [
                            ...results.jobProfile.educationRequirements,
                            ...results.jobProfile.certificationRequirements,
                          ],
                          "blue"
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Strengths */}
            {results.strengths.length > 0 && (
              <Card className="midnight-glass-card">
                <CardHeader>
                  <CardTitle className="midnight-card-title flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-emerald-400" />
                    Your Strengths
                    <Badge className="ml-auto rounded-[8px] border border-emerald-500/30 bg-[rgba(34,197,94,0.1)] text-emerald-300 text-xs">
                      {results.strengths.length}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {results.strengths.map((strength, i) => (
                      <Badge
                        key={i}
                        title={strength}
                        className="rounded-[8px] border border-emerald-500/30 bg-[rgba(34,197,94,0.1)] text-emerald-300 px-3 py-1 max-w-[220px] truncate block"
                      >
                        ✓ {strength}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Missing Skills */}
            {results.missingSkills.length > 0 && (
              <Card className="midnight-glass-card">
                <CardHeader>
                  <CardTitle className="midnight-card-title flex items-center gap-2">
                    <XCircle className="h-5 w-5 text-red-400" />
                    Missing Skills
                    <Badge className="ml-auto rounded-[8px] border border-red-500/30 bg-[rgba(239,68,68,0.1)] text-red-300 text-xs">
                      {results.missingSkills.length}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {results.missingSkills.map((skill, i) => (
                      <Badge
                        key={i}
                        title={skill}
                        className="rounded-[8px] border border-red-500/30 bg-[rgba(239,68,68,0.1)] text-red-300 px-3 py-1 max-w-[220px] truncate block"
                      >
                        ✗ {skill}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Suggestions */}
          {results.suggestions.length > 0 && (
            <Card className="midnight-glass-card">
              <CardHeader>
                <CardTitle className="midnight-card-title flex items-center gap-2">
                  <Lightbulb className="h-5 w-5 text-amber-400" />
                  How to Improve Your Resume
                  <Badge className="ml-auto rounded-[8px] border border-amber-500/30 bg-[rgba(251,191,36,0.1)] text-amber-300 text-xs">
                    {results.suggestions.length} tips
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {results.suggestions.map((suggestion, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-[12px] border border-[rgba(255,255,255,0.06)] bg-[rgba(255,255,255,0.03)] p-4 transition-colors hover:border-[rgba(251,191,36,0.2)] hover:bg-[rgba(251,191,36,0.04)]"
                    >
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[rgba(251,191,36,0.15)] text-xs font-bold text-amber-400">
                        {i + 1}
                      </div>
                      <p className="text-sm leading-relaxed text-[#cbd5e1]">{suggestion}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

        </div>
      )}
    </div>
  )
}
