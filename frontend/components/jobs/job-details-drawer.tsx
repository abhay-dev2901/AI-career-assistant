"use client"

import { useEffect, useState } from "react"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/context/auth-context"
import { toast } from "@/hooks/use-toast"
import {
  Job,
  jobAssist,
  trackApplication,
  formatPostedAt,
} from "@/lib/jobs-api"
import {
  Bookmark,
  Building2,
  Clock,
  ExternalLink,
  GraduationCap,
  Loader2,
  MapPin,
  Sparkles,
  Zap,
} from "lucide-react"

const ASSIST_TYPES = [
  { id: "resume-improvements", label: "Resume tips" },
  { id: "cover-letter", label: "Cover letter" },
  { id: "cold-email", label: "Cold email" },
  { id: "linkedin-outreach", label: "LinkedIn msg" },
  { id: "interview-questions", label: "Interview Qs" },
  { id: "company-insights", label: "Company insights" },
  { id: "learning-roadmap", label: "Learning plan" },
] as const

const SECTION_LABELS: Record<string, string> = {
  about: "About",
  responsibilities: "Responsibilities",
  requirements: "Requirements",
  preferred: "Preferred Skills",
  benefits: "Benefits",
  salary: "Salary",
}

export function JobDetailsDrawer({
  job,
  open,
  onOpenChange,
  onToggleBookmark,
}: {
  job: Job | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onToggleBookmark: (job: Job) => void
}) {
  const { token } = useAuth()
  const [assistType, setAssistType] = useState<string>("cover-letter")
  const [assistContent, setAssistContent] = useState("")
  const [loadingAssist, setLoadingAssist] = useState(false)
  const [tracking, setTracking] = useState(false)

  useEffect(() => {
    setAssistContent("")
    setAssistType("cover-letter")
  }, [job?.id])

  if (!job) return null

  const posted = formatPostedAt(job.postedAt)
  const sections = job.descriptionSections || {}
  const hasSections = Object.values(sections).some(Boolean)

  const runAssist = async (type: string) => {
    if (!job.id) {
      toast({
        variant: "destructive",
        title: "Save required",
        description: "Open a persisted job to generate AI content.",
      })
      return
    }
    setAssistType(type)
    setLoadingAssist(true)
    try {
      const res = await jobAssist(token, job.id, type)
      setAssistContent(res.content)
    } catch (err) {
      toast({
        variant: "destructive",
        title: "AI assist failed",
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setLoadingAssist(false)
    }
  }

  const markApplied = async () => {
    if (!job.id) return
    setTracking(true)
    try {
      await trackApplication(token, { jobId: job.id, status: "applied" })
      toast({ title: "Tracked", description: "Marked as applied in your tracker." })
      window.open(job.applyUrl, "_blank", "noopener,noreferrer")
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not track",
        description: err instanceof Error ? err.message : "Please try again.",
      })
      window.open(job.applyUrl, "_blank", "noopener,noreferrer")
    } finally {
      setTracking(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto border-white/10 bg-[#070b14] sm:max-w-xl">
        <SheetHeader className="space-y-3 text-left">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-[12px] bg-white/5">
              {job.companyLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={job.companyLogo} alt="" className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-5 w-5 text-[#64748b]" />
              )}
            </div>
            <div>
              <SheetTitle className="text-[#f1f5f9]">{job.title}</SheetTitle>
              <SheetDescription className="text-[#94a3b8]">
                {job.company}
                {job.location ? ` · ${job.location}` : ""}
              </SheetDescription>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {job.matchScore != null && (
              <Badge className="rounded-[8px] border border-blue-500/30 bg-blue-500/10 text-blue-300">
                <Sparkles className="mr-1 h-3 w-3" /> {job.matchScore}% match
              </Badge>
            )}
            {job.remote && (
              <Badge className="rounded-[8px] border border-blue-500/20 bg-blue-500/10 text-blue-300">
                Remote
              </Badge>
            )}
            {(job.isInternship || job.internshipKind) && (
              <Badge className="rounded-[8px] border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                <GraduationCap className="mr-1 h-3 w-3" /> Internship
              </Badge>
            )}
            {job.easyApply && (
              <Badge className="rounded-[8px] border border-amber-500/20 bg-amber-500/10 text-amber-300">
                <Zap className="mr-1 h-3 w-3" /> Easy Apply
              </Badge>
            )}
            {job.salary && (
              <Badge className="rounded-[8px] border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                {job.salary}
              </Badge>
            )}
            {job.seniority && (
              <Badge className="rounded-[8px] border border-white/10 bg-white/5 text-[#94a3b8]">
                {job.seniority}
              </Badge>
            )}
            {posted && (
              <Badge className="rounded-[8px] border border-white/10 bg-white/5 text-[#64748b]">
                <Clock className="mr-1 h-3 w-3" /> {posted}
              </Badge>
            )}
            <Badge className="rounded-[8px] border border-white/10 bg-white/5 text-[#64748b]">
              {job.source}
            </Badge>
          </div>
        </SheetHeader>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button className="rounded-[8px]" onClick={markApplied} disabled={tracking}>
            {tracking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}
            Apply Now
          </Button>
          <Button
            variant="outline"
            className="rounded-[8px] border-white/10 bg-transparent"
            onClick={() => onToggleBookmark(job)}
          >
            <Bookmark className="mr-2 h-4 w-4" />
            {job.bookmarked ? "Saved" : "Save Job"}
          </Button>
          {job.location && (
            <span className="inline-flex items-center gap-1 text-xs text-[#64748b]">
              <MapPin className="h-3 w-3" /> {job.location}
            </span>
          )}
        </div>

        {(job.whyFits || job.matchingSkills?.length || job.missingSkills?.length) && (
          <div className="mt-6 space-y-3 rounded-[12px] border border-white/5 bg-white/[0.03] p-4">
            {job.whyFits && (
              <div>
                <p className="text-xs font-medium text-blue-300">Why recommended</p>
                <p className="mt-1 text-sm text-[#cbd5e1]">{job.whyFits}</p>
              </div>
            )}
            {job.matchingSkills && job.matchingSkills.length > 0 && (
              <div>
                <p className="text-xs font-medium text-emerald-300">Matching skills</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {job.matchingSkills.map((s) => (
                    <Badge key={s} className="rounded-[8px] border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {job.missingSkills && job.missingSkills.length > 0 && (
              <div>
                <p className="text-xs font-medium text-amber-300">Missing skills</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {job.missingSkills.map((s) => (
                    <Badge key={s} className="rounded-[8px] border border-amber-500/20 bg-amber-500/10 text-amber-300">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {job.howToImprove && (
              <div>
                <p className="text-xs font-medium text-[#94a3b8]">Resume improvements</p>
                <p className="mt-1 text-sm text-[#94a3b8]">{job.howToImprove}</p>
              </div>
            )}
          </div>
        )}

        <Tabs defaultValue="description" className="mt-6">
          <TabsList className="bg-white/5">
            <TabsTrigger value="description">Description</TabsTrigger>
            <TabsTrigger value="ai">AI Assist</TabsTrigger>
          </TabsList>
          <TabsContent value="description" className="mt-4 space-y-5">
            {hasSections ? (
              Object.entries(SECTION_LABELS).map(([key, label]) => {
                const content = sections[key as keyof typeof sections]
                if (!content) return null
                return (
                  <div key={key}>
                    <h4 className="text-sm font-semibold text-[#f1f5f9]">{label}</h4>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#cbd5e1]">
                      {content}
                    </p>
                  </div>
                )
              })
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#cbd5e1]">
                {job.description}
              </p>
            )}
          </TabsContent>
          <TabsContent value="ai" className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {ASSIST_TYPES.map((t) => (
                <Button
                  key={t.id}
                  size="sm"
                  variant={assistType === t.id ? "default" : "outline"}
                  className="rounded-[8px] border-white/10"
                  onClick={() => runAssist(t.id)}
                  disabled={loadingAssist}
                >
                  {t.label}
                </Button>
              ))}
            </div>
            <div className="min-h-[160px] rounded-[12px] border border-white/5 bg-white/[0.03] p-4 text-sm text-[#cbd5e1]">
              {loadingAssist ? (
                <div className="flex items-center gap-2 text-[#64748b]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Generating…
                </div>
              ) : (
                <pre className="whitespace-pre-wrap font-sans">{assistContent || "Pick an AI action above."}</pre>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}
