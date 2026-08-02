"use client"

import { useEffect, useState } from "react"
import { Calendar, ExternalLink, Loader2, MapPin, Search, Trophy } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/hooks/use-toast"
import { Hackathon, searchHackathons } from "@/lib/jobs-api"

export function HackathonsContent() {
  const [keyword, setKeyword] = useState("")
  const [mode, setMode] = useState("")
  const [source, setSource] = useState("")
  const [events, setEvents] = useState<Hackathon[]>([])
  const [loading, setLoading] = useState(false)
  const [fromCache, setFromCache] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await searchHackathons({
        keyword: keyword || undefined,
        mode: mode || undefined,
        source: source || undefined,
      })
      setEvents(data.hackathons || [])
      setFromCache(Boolean(data.meta?.fromCache))
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not load hackathons",
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="midnight-page-title">Hackathons</h2>
        <p className="midnight-page-subtitle mt-1">
          Public events from MLH, Devpost, Unstop, Devfolio, and HackerEarth.
        </p>
      </div>

      <Card className="midnight-glass-card">
        <CardContent className="grid gap-3 p-4 md:grid-cols-4">
          <div className="space-y-1.5 md:col-span-2">
            <Label className="text-xs text-[#64748b]">Search</Label>
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="AI, blockchain, campus…"
              className="border-white/10 bg-white/[0.03]"
              onKeyDown={(e) => e.key === "Enter" && load()}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-[#64748b]">Mode</Label>
            <Select value={mode || "any"} onValueChange={(v) => setMode(v === "any" ? "" : v)}>
              <SelectTrigger className="border-white/10 bg-white/[0.03]">
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any</SelectItem>
                <SelectItem value="online">Online</SelectItem>
                <SelectItem value="offline">Offline</SelectItem>
                <SelectItem value="hybrid">Hybrid</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-[#64748b]">Source</Label>
            <Select value={source || "any"} onValueChange={(v) => setSource(v === "any" ? "" : v)}>
              <SelectTrigger className="border-white/10 bg-white/[0.03]">
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any</SelectItem>
                <SelectItem value="mlh">MLH</SelectItem>
                <SelectItem value="devpost">Devpost</SelectItem>
                <SelectItem value="unstop">Unstop</SelectItem>
                <SelectItem value="devfolio">Devfolio</SelectItem>
                <SelectItem value="hackerearth">HackerEarth</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end md:col-span-4">
            <Button className="rounded-[8px]" onClick={load} disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Find hackathons
            </Button>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-[#64748b]">
        {loading ? "Loading…" : `${events.length} events`}
        {fromCache ? " · cached" : ""}
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        {events.map((event) => (
          <Card key={event.id} className="midnight-glass-card midnight-glass-card-hover">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#f1f5f9]">{event.name}</h3>
                  <p className="mt-0.5 text-sm text-[#94a3b8]">{event.organizer || event.source}</p>
                </div>
                <Badge className="rounded-[8px] border border-white/10 bg-white/5 text-[#64748b]">
                  {event.source}
                </Badge>
              </div>

              <div className="flex flex-wrap gap-2 text-xs text-[#64748b]">
                {event.mode && (
                  <Badge className="rounded-[8px] border border-blue-500/20 bg-blue-500/10 text-blue-300">
                    {event.mode}
                  </Badge>
                )}
                {event.prize && (
                  <span className="inline-flex items-center gap-1">
                    <Trophy className="h-3 w-3" /> {event.prize}
                  </span>
                )}
                {(event.deadline || event.endsAt) && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />{" "}
                    {new Date(event.deadline || event.endsAt || "").toLocaleDateString()}
                  </span>
                )}
                {event.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> {event.location}
                  </span>
                )}
              </div>

              {event.technologies?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {event.technologies.slice(0, 6).map((t) => (
                    <span
                      key={t}
                      className="rounded-[6px] bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#94a3b8]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {event.eligibility && (
                <p className="text-xs text-[#64748b]">Eligibility: {event.eligibility}</p>
              )}

              <Button
                size="sm"
                className="rounded-[8px]"
                onClick={() => window.open(event.registrationUrl, "_blank", "noopener,noreferrer")}
              >
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Register
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {!loading && events.length === 0 && (
        <Card className="midnight-glass-card">
          <CardContent className="p-8 text-center text-sm text-[#94a3b8]">
            No hackathons matched. Try clearing filters or check again later.
          </CardContent>
        </Card>
      )}
    </div>
  )
}
