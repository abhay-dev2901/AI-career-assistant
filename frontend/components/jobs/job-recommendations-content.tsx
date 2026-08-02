"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  Briefcase,
  Globe,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
  GraduationCap,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/context/auth-context"
import { toast } from "@/hooks/use-toast"
import {
  Job,
  bookmarkJob,
  getRecommendedJobs,
  removeBookmark,
  trackApplication,
} from "@/lib/jobs-api"
import { JobCard, JobCardSkeleton } from "@/components/jobs/job-card"
import { JobDetailsDrawer } from "@/components/jobs/job-details-drawer"

export function JobRecommendationsContent() {
  const { token } = useAuth()
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Job | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const load = async (refresh = false) => {
    if (!token) return
    setLoading(true)
    try {
      const data = await getRecommendedJobs(token, refresh)
      setJobs(data.jobs || [])
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not load recommendations",
        description: err instanceof Error ? err.message : "Upload a resume and search jobs first.",
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const buckets = useMemo(() => {
    const sorted = [...jobs].sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0))
    return {
      top: sorted.slice(0, 8),
      remote: sorted.filter((j) => j.remote),
      recent: [...sorted].sort((a, b) => {
        const da = a.postedAt ? new Date(a.postedAt).getTime() : 0
        const db = b.postedAt ? new Date(b.postedAt).getTime() : 0
        return db - da
      }),
      internships: sorted.filter((j) => j.isInternship || /intern/i.test(j.employmentType || "")),
      trending: sorted.filter((j) => (j.matchScore || 0) >= 70).slice(0, 10),
    }
  }, [jobs])

  const onToggleBookmark = async (job: Job) => {
    if (!job.id) return
    try {
      if (job.bookmarked) await removeBookmark(token, job.id)
      else await bookmarkJob(token, job.id)
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, bookmarked: !j.bookmarked } : j)),
      )
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Bookmark failed",
        description: err instanceof Error ? err.message : "Please try again.",
      })
    }
  }

  const onApply = async (job: Job) => {
    if (job.id) {
      try {
        await trackApplication(token, { jobId: job.id, status: "applied" })
      } catch {
        /* ignore */
      }
    }
    window.open(job.applyUrl, "_blank", "noopener,noreferrer")
  }

  const renderList = (list: Job[]) => (
    <div className="space-y-3">
      {list.length === 0 ? (
        <Card className="midnight-glass-card">
          <CardContent className="p-8 text-center text-sm text-[#94a3b8]">
            No jobs in this category yet.{" "}
            <Link href="/jobs" className="text-blue-400 hover:underline">
              Run a job search
            </Link>{" "}
            or upload your resume to generate matches.
          </CardContent>
        </Card>
      ) : (
        list.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            onOpen={(j) => {
              setSelected(j)
              setDrawerOpen(true)
            }}
            onToggleBookmark={onToggleBookmark}
            onApply={onApply}
          />
        ))
      )}
    </div>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="midnight-page-title">AI Recommendations</h2>
          <p className="midnight-page-subtitle mt-1">
            Ranked by skills, experience, projects, education, and embedding similarity.
          </p>
        </div>
        <Button
          variant="outline"
          className="rounded-[8px] border-white/10 bg-transparent"
          onClick={() => load(true)}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          Rebuild matches
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Sparkles, label: "Top matches", value: buckets.top.length },
          { icon: Globe, label: "Remote", value: buckets.remote.length },
          { icon: TrendingUp, label: "High fit (70%+)", value: buckets.trending.length },
          { icon: GraduationCap, label: "Internships", value: buckets.internships.length },
        ].map((s) => (
          <Card key={s.label} className="midnight-glass-card">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-blue-600/15">
                <s.icon className="h-4 w-4 text-blue-300" />
              </div>
              <div>
                <p className="text-xs text-[#64748b]">{s.label}</p>
                <p className="text-lg font-semibold text-[#f1f5f9]">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <JobCardSkeleton />
          <JobCardSkeleton />
          <JobCardSkeleton />
        </div>
      ) : (
        <Tabs defaultValue="top">
          <TabsList className="bg-white/5">
            <TabsTrigger value="top">Top Matches</TabsTrigger>
            <TabsTrigger value="trending">Trending</TabsTrigger>
            <TabsTrigger value="remote">Remote</TabsTrigger>
            <TabsTrigger value="recent">Recently Posted</TabsTrigger>
            <TabsTrigger value="intern">Internships</TabsTrigger>
          </TabsList>
          <TabsContent value="top" className="mt-4">{renderList(buckets.top)}</TabsContent>
          <TabsContent value="trending" className="mt-4">{renderList(buckets.trending)}</TabsContent>
          <TabsContent value="remote" className="mt-4">{renderList(buckets.remote)}</TabsContent>
          <TabsContent value="recent" className="mt-4">{renderList(buckets.recent)}</TabsContent>
          <TabsContent value="intern" className="mt-4">{renderList(buckets.internships)}</TabsContent>
        </Tabs>
      )}

      <Card className="midnight-glass-card">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-sm text-[#94a3b8]">
            <Briefcase className="h-4 w-4 text-blue-300" />
            Track applications and response rates in the Application Tracker.
          </div>
          <Button asChild className="rounded-[8px]">
            <Link href="/tracker">Open Tracker</Link>
          </Button>
        </CardContent>
      </Card>

      <JobDetailsDrawer
        job={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onToggleBookmark={onToggleBookmark}
      />
    </div>
  )
}
