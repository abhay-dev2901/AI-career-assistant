"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Job } from "@/lib/jobs-api"
import { formatPostedAt } from "@/lib/jobs-api"
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  Clock,
  ExternalLink,
  GraduationCap,
  MapPin,
  Sparkles,
  Zap,
} from "lucide-react"

function MatchBadge({ score }: { score: number | null | undefined }) {
  if (score == null) return null
  const color =
    score >= 80 ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/10" :
    score >= 60 ? "text-amber-300 border-amber-500/30 bg-amber-500/10" :
    "text-red-300 border-red-500/30 bg-red-500/10"
  return (
    <Badge className={`rounded-[8px] border text-xs ${color}`}>
      <Sparkles className="mr-1 h-3 w-3" />
      {score}% match
    </Badge>
  )
}

export function JobCard({
  job,
  onOpen,
  onToggleBookmark,
  onApply,
  bookmarking,
}: {
  job: Job
  onOpen: (job: Job) => void
  onToggleBookmark: (job: Job) => void
  onApply: (job: Job) => void
  bookmarking?: boolean
}) {
  const posted = formatPostedAt(job.postedAt)

  return (
    <div
      className="midnight-glass-card midnight-glass-card-hover cursor-pointer rounded-[14px] border border-white/5 p-5 transition-all"
      onClick={() => onOpen(job)}
    >
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-white/5">
          {job.companyLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={job.companyLogo}
              alt=""
              className="h-full w-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = "none"
              }}
            />
          ) : (
            <Building2 className="h-5 w-5 text-[#64748b]" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="truncate text-base font-semibold text-[#f1f5f9]">{job.title}</h3>
              <p className="mt-0.5 text-sm text-[#94a3b8]">{job.company}</p>
            </div>
            <MatchBadge score={job.matchScore} />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#64748b]">
            {job.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {job.location}
              </span>
            )}
            {posted && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {posted}
              </span>
            )}
            {job.remote && (
              <Badge className="rounded-[8px] border border-blue-500/30 bg-blue-500/10 text-blue-300">
                Remote
              </Badge>
            )}
            {job.hybrid && (
              <Badge className="rounded-[8px] border border-violet-500/30 bg-violet-500/10 text-violet-300">
                Hybrid
              </Badge>
            )}
            {(job.isInternship || job.internshipKind) && (
              <Badge className="rounded-[8px] border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                <GraduationCap className="mr-1 h-3 w-3" />
                {job.internshipKind === "summer"
                  ? "Summer Intern"
                  : job.internshipKind === "winter"
                    ? "Winter Intern"
                    : job.internshipKind === "paid"
                      ? "Paid Intern"
                      : "Internship"}
              </Badge>
            )}
            {job.salary && (
              <Badge className="rounded-[8px] border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                {job.salary}
              </Badge>
            )}
            {job.easyApply && (
              <Badge className="rounded-[8px] border border-amber-500/20 bg-amber-500/10 text-amber-300">
                <Zap className="mr-1 h-3 w-3" /> Easy Apply
              </Badge>
            )}
            <Badge className="rounded-[8px] border border-white/10 bg-white/5 text-[#64748b]">
              {job.source}
            </Badge>
          </div>

          {job.descriptionPreview && (
            <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#64748b]">
              {job.descriptionPreview}
            </p>
          )}

          {job.skills?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {job.skills.slice(0, 5).map((s) => (
                <span
                  key={s}
                  className="rounded-[6px] bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#94a3b8]"
                >
                  {s}
                </span>
              ))}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
            <Button size="sm" className="rounded-[8px]" onClick={() => onApply(job)}>
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              Apply
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-[8px] border-white/10 bg-transparent text-[#cbd5e1] hover:bg-white/5"
              disabled={bookmarking}
              onClick={() => onToggleBookmark(job)}
            >
              {job.bookmarked ? (
                <BookmarkCheck className="mr-1.5 h-3.5 w-3.5 text-blue-400" />
              ) : (
                <Bookmark className="mr-1.5 h-3.5 w-3.5" />
              )}
              {job.bookmarked ? "Saved" : "Save"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="rounded-[8px] text-[#94a3b8]"
              onClick={() => onOpen(job)}
            >
              Details
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function JobCardSkeleton() {
  return (
    <div className="midnight-glass-card animate-pulse rounded-[14px] border border-white/5 p-5">
      <div className="flex gap-4">
        <div className="h-12 w-12 rounded-[12px] bg-white/5" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-2/5 rounded bg-white/10" />
          <div className="h-3 w-1/4 rounded bg-white/5" />
          <div className="h-3 w-3/5 rounded bg-white/5" />
        </div>
      </div>
    </div>
  )
}
