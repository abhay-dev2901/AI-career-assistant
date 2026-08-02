"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  Search,
  SlidersHorizontal,
  RefreshCw,
  Loader2,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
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
  Job,
  bookmarkJob,
  removeBookmark,
  refreshJobs,
  searchJobs,
  trackApplication,
} from "@/lib/jobs-api"
import { JobCard, JobCardSkeleton } from "@/components/jobs/job-card"
import { JobDetailsDrawer } from "@/components/jobs/job-details-drawer"

export function JobSearchContent() {
  const { token, loading: authLoading } = useAuth()
  const [keyword, setKeyword] = useState("software engineer")
  const [location, setLocation] = useState("India")
  const [company, setCompany] = useState("")
  const [experience, setExperience] = useState("0-2")
  const [employmentType, setEmploymentType] = useState("")
  const [internshipKind, setInternshipKind] = useState("")
  const [skills, setSkills] = useState("")
  const [remote, setRemote] = useState(false)
  const [hybrid, setHybrid] = useState(false)
  const [indiaOnly, setIndiaOnly] = useState(true)
  const [salaryMin, setSalaryMin] = useState([0])
  const [datePosted, setDatePosted] = useState("")
  const [sort, setSort] = useState("relevance")

  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [fromCache, setFromCache] = useState(false)
  const [selected, setSelected] = useState<Job | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  const buildFilters = useCallback(
    (cursor?: string | null) => ({
      keyword,
      location,
      company,
      experience: experience || undefined,
      employmentType: employmentType || undefined,
      internshipKind: internshipKind || undefined,
      skills: skills || undefined,
      remote: remote || undefined,
      hybrid: hybrid || undefined,
      indiaOnly: indiaOnly || undefined,
      salaryMin: salaryMin[0] > 0 ? salaryMin[0] : undefined,
      datePosted: datePosted || undefined,
      sort,
      cursor: cursor || undefined,
      limit: 20,
    }),
    [
      keyword,
      location,
      company,
      experience,
      employmentType,
      internshipKind,
      skills,
      remote,
      hybrid,
      indiaOnly,
      salaryMin,
      datePosted,
      sort,
    ],
  )

  const runSearch = async (opts?: { append?: boolean; cursor?: string | null }) => {
    if (authLoading) return
    if (!token) {
      toast({
        variant: "destructive",
        title: "Sign in required",
        description: "Please log in to search jobs.",
      })
      return
    }

    const append = Boolean(opts?.append)
    if (append) setLoadingMore(true)
    else setLoading(true)

    try {
      const data = await searchJobs(token, buildFilters(opts?.cursor))
      setJobs((prev) => (append ? [...prev, ...data.jobs] : data.jobs))
      setNextCursor(data.pagination.nextCursor)
      setTotal(data.pagination.total)
      setFromCache(Boolean(data.meta?.fromCache))
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Search failed",
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    if (!authLoading && token) runSearch()
    // initial load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, authLoading])

  useEffect(() => {
    const node = sentinelRef.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && nextCursor && !loadingMore && !loading) {
          runSearch({ append: true, cursor: nextCursor })
        }
      },
      { rootMargin: "200px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextCursor, loadingMore, loading])

  const onToggleBookmark = async (job: Job) => {
    if (!job.id) {
      toast({
        variant: "destructive",
        title: "Not saved yet",
        description: "Refresh search so jobs are persisted, then save.",
      })
      return
    }
    try {
      if (job.bookmarked) {
        await removeBookmark(token, job.id)
        setJobs((prev) =>
          prev.map((j) => (j.id === job.id ? { ...j, bookmarked: false } : j)),
        )
        setSelected((s) => (s?.id === job.id ? { ...s, bookmarked: false } : s))
        toast({ title: "Removed", description: "Job removed from bookmarks." })
      } else {
        await bookmarkJob(token, job.id)
        setJobs((prev) =>
          prev.map((j) => (j.id === job.id ? { ...j, bookmarked: true } : j)),
        )
        setSelected((s) => (s?.id === job.id ? { ...s, bookmarked: true } : s))
        toast({ title: "Saved", description: "Job added to bookmarks." })
      }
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
        // still open apply link
      }
    }
    window.open(job.applyUrl, "_blank", "noopener,noreferrer")
  }

  const onRefresh = async () => {
    setLoading(true)
    try {
      await refreshJobs(token, keyword)
      await runSearch()
      toast({ title: "Refreshed", description: "Fetched latest listings from providers." })
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Refresh failed",
        description: err instanceof Error ? err.message : "Please try again.",
      })
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="midnight-page-title">Job Search</h2>
          <p className="midnight-page-subtitle mt-1">
            India-focused software jobs, internships &amp; new-grad roles from ATS boards, Adzuna, Hasjob, and public feeds.
          </p>
        </div>
        <Button
          variant="outline"
          className="rounded-[8px] border-white/10 bg-transparent"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh feeds
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <Card className="midnight-glass-card h-fit">
          <CardHeader>
            <CardTitle className="midnight-card-title flex items-center gap-2 text-sm">
              <SlidersHorizontal className="h-4 w-4 text-[#60a5fa]" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between">
              <Label className="text-[#94a3b8]">India focus</Label>
              <Switch checked={indiaOnly} onCheckedChange={setIndiaOnly} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-[#94a3b8]">Remote only</Label>
              <Switch checked={remote} onCheckedChange={setRemote} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-[#94a3b8]">Hybrid</Label>
              <Switch checked={hybrid} onCheckedChange={setHybrid} />
            </div>

            <div className="space-y-2">
              <Label className="text-[#94a3b8]">Min salary</Label>
              <Slider
                value={salaryMin}
                onValueChange={setSalaryMin}
                max={5000000}
                step={50000}
              />
              <p className="text-xs text-[#64748b]">
                {salaryMin[0] > 0 ? `₹${salaryMin[0].toLocaleString("en-IN")}+ / USD equiv` : "Any"}
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-[#94a3b8]">Date posted</Label>
              <Select value={datePosted || "any"} onValueChange={(v) => setDatePosted(v === "any" ? "" : v)}>
                <SelectTrigger className="border-white/10 bg-white/[0.03]">
                  <SelectValue placeholder="Any time" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any time</SelectItem>
                  <SelectItem value="1">Past 24 hours</SelectItem>
                  <SelectItem value="7">Past week</SelectItem>
                  <SelectItem value="30">Past month</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-[#94a3b8]">Employment type</Label>
              <Select value={employmentType || "any"} onValueChange={(v) => setEmploymentType(v === "any" ? "" : v)}>
                <SelectTrigger className="border-white/10 bg-white/[0.03]">
                  <SelectValue placeholder="Any" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any</SelectItem>
                  <SelectItem value="full-time">Full-time</SelectItem>
                  <SelectItem value="contract">Contract</SelectItem>
                  <SelectItem value="internship">Internship</SelectItem>
                  <SelectItem value="part-time">Part-time</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-[#94a3b8]">Internship filter</Label>
              <Select value={internshipKind || "any"} onValueChange={(v) => setInternshipKind(v === "any" ? "" : v)}>
                <SelectTrigger className="border-white/10 bg-white/[0.03]">
                  <SelectValue placeholder="Any" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any</SelectItem>
                  <SelectItem value="internship">All internships</SelectItem>
                  <SelectItem value="summer">Summer</SelectItem>
                  <SelectItem value="winter">Winter</SelectItem>
                  <SelectItem value="remote">Remote internships</SelectItem>
                  <SelectItem value="paid">Paid internships</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-[#94a3b8]">Sort by</Label>
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger className="border-white/10 bg-white/[0.03]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="relevance">Relevance</SelectItem>
                  <SelectItem value="latest">Latest</SelectItem>
                  <SelectItem value="salary">Salary</SelectItem>
                  <SelectItem value="match">AI match</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="midnight-glass-card">
            <CardContent className="grid gap-3 p-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5 lg:col-span-2">
                <Label className="text-xs text-[#64748b]">Role / keyword</Label>
                <Input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="e.g. React Developer"
                  className="border-white/10 bg-white/[0.03]"
                  onKeyDown={(e) => e.key === "Enter" && runSearch()}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-[#64748b]">Location</Label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Bangalore, Remote…"
                  className="border-white/10 bg-white/[0.03]"
                  onKeyDown={(e) => e.key === "Enter" && runSearch()}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-[#64748b]">Company</Label>
                <Input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Company name"
                  className="border-white/10 bg-white/[0.03]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-[#64748b]">Experience</Label>
                <Input
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder="senior, junior…"
                  className="border-white/10 bg-white/[0.03]"
                />
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label className="text-xs text-[#64748b]">Skills (comma-separated)</Label>
                <Input
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="react, typescript, node"
                  className="border-white/10 bg-white/[0.03]"
                />
              </div>
              <div className="flex items-end lg:col-span-1">
                <Button className="w-full rounded-[8px]" onClick={() => runSearch()} disabled={loading}>
                  {loading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="mr-2 h-4 w-4" />
                  )}
                  Find Jobs
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between text-xs text-[#64748b]">
            <span>
              {loading ? "Searching providers…" : `${total} results`}
              {fromCache ? " · cached" : ""}
            </span>
          </div>

          <div className="space-y-3">
            {loading && jobs.length === 0 && (
              <>
                <JobCardSkeleton />
                <JobCardSkeleton />
                <JobCardSkeleton />
              </>
            )}

            {!loading && jobs.length === 0 && (
              <Card className="midnight-glass-card">
                <CardContent className="p-8 text-center text-sm text-[#94a3b8]">
                  No jobs found. Try a broader keyword or hit Refresh feeds.
                </CardContent>
              </Card>
            )}

            {jobs.map((job, idx) => (
              <JobCard
                key={`${job.id || job.applyUrl}-${idx}`}
                job={job}
                onOpen={(j) => {
                  setSelected(j)
                  setDrawerOpen(true)
                }}
                onToggleBookmark={onToggleBookmark}
                onApply={onApply}
              />
            ))}

            <div ref={sentinelRef} className="h-8" />
            {loadingMore && (
              <div className="flex justify-center py-4 text-sm text-[#64748b]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading more…
              </div>
            )}
          </div>
        </div>
      </div>

      <JobDetailsDrawer
        job={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onToggleBookmark={onToggleBookmark}
      />
    </div>
  )
}
