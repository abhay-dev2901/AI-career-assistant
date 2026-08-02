"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useAuth } from "@/context/auth-context"
import { toast } from "@/hooks/use-toast"
import {
  getAnalytics,
  listApplications,
  listBookmarks,
  trackApplication,
  Job,
} from "@/lib/jobs-api"
import { JobDetailsDrawer } from "@/components/jobs/job-details-drawer"
import { Building2, Loader2 } from "lucide-react"

const STATUSES = ["wishlist", "applied", "interview", "offer", "rejected"] as const

type AppRow = {
  id: string
  status: string
  notes: string | null
  timeline: unknown
  job: Job
}

export function ApplicationTrackerContent() {
  const { token } = useAuth()
  const [apps, setApps] = useState<AppRow[]>([])
  const [bookmarks, setBookmarks] = useState<Job[]>([])
  const [analytics, setAnalytics] = useState<any>(null)
  const [filter, setFilter] = useState<string>("all")
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Job | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const load = async () => {
    if (!token) return
    setLoading(true)
    try {
      const [a, b, c] = await Promise.all([
        listApplications(token, filter === "all" ? undefined : filter),
        listBookmarks(token),
        getAnalytics(token),
      ])
      setApps(a.applications || [])
      setBookmarks(b.jobs || [])
      setAnalytics(c.analytics || null)
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load tracker",
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, filter])

  const updateStatus = async (jobId: string, status: string) => {
    try {
      await trackApplication(token, { jobId, status })
      toast({ title: "Updated", description: `Moved to ${status}.` })
      load()
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: err instanceof Error ? err.message : "Please try again.",
      })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="midnight-page-title">Application Tracker</h2>
        <p className="midnight-page-subtitle mt-1">
          Wishlist → Applied → Interview → Offer / Rejected, with analytics.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Applications sent", value: analytics?.applicationsSent ?? "—" },
          { label: "Response rate", value: analytics ? `${analytics.responseRate}%` : "—" },
          { label: "Interview rate", value: analytics ? `${analytics.interviewRate}%` : "—" },
          { label: "Avg resume score", value: analytics?.avgResumeScore ?? "—" },
        ].map((s) => (
          <Card key={s.label} className="midnight-glass-card">
            <CardContent className="p-4">
              <p className="text-xs text-[#64748b]">{s.label}</p>
              <p className="mt-1 text-2xl font-semibold text-[#f1f5f9]">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {analytics?.topSkills?.length > 0 && (
        <Card className="midnight-glass-card">
          <CardHeader>
            <CardTitle className="midnight-card-title text-sm">Top skills in your pipeline</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {analytics.topSkills.map((s: { skill: string; count: number }) => (
              <Badge key={s.skill} className="rounded-[8px] border border-white/10 bg-white/5 text-[#94a3b8]">
                {s.skill} · {s.count}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-[#f1f5f9]">Pipeline</h3>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-[180px] border-white/10 bg-white/[0.03]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="flex justify-center py-12 text-[#64748b]">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : apps.length === 0 ? (
        <Card className="midnight-glass-card">
          <CardContent className="p-8 text-center text-sm text-[#94a3b8]">
            No applications yet. Apply from Job Search or Recommendations to start tracking.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {apps.map((app) => (
            <Card key={app.id} className="midnight-glass-card">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <button
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  onClick={() => {
                    setSelected(app.job)
                    setDrawerOpen(true)
                  }}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-white/5">
                    <Building2 className="h-4 w-4 text-[#64748b]" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#f1f5f9]">{app.job.title}</p>
                    <p className="text-xs text-[#94a3b8]">{app.job.company}</p>
                    {Array.isArray(app.timeline) && app.timeline.length > 0 && (
                      <p className="mt-1 text-[11px] text-[#64748b]">
                        Timeline:{" "}
                        {(app.timeline as Array<{ status: string }>).map((t) => t.status).join(" → ")}
                      </p>
                    )}
                  </div>
                </button>
                <Select value={app.status} onValueChange={(v) => updateStatus(app.job.id, v)}>
                  <SelectTrigger className="w-[140px] border-white/10 bg-white/[0.03]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div>
        <h3 className="mb-3 text-sm font-semibold text-[#f1f5f9]">
          Wishlist / Bookmarks ({bookmarks.length})
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {bookmarks.map((job) => (
            <Card key={job.id} className="midnight-glass-card">
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium text-[#f1f5f9]">{job.title}</p>
                  <p className="text-xs text-[#94a3b8]">{job.company}</p>
                </div>
                <Button
                  size="sm"
                  className="rounded-[8px]"
                  onClick={() => updateStatus(job.id, "applied")}
                >
                  Move to Applied
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <JobDetailsDrawer
        job={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onToggleBookmark={() => {}}
      />
    </div>
  )
}
