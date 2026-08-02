import { apiFetch } from '@/lib/api-client'

export type DescriptionSections = {
  about?: string | null
  responsibilities?: string | null
  requirements?: string | null
  preferred?: string | null
  benefits?: string | null
  salary?: string | null
}

export type Job = {
  id: string
  title: string
  company: string
  location: string | null
  salary: string | null
  salaryMin: number | null
  salaryMax: number | null
  salaryCurrency: string
  employmentType: string | null
  experience: string | null
  skills: string[]
  description: string
  descriptionHtml?: string | null
  descriptionPreview?: string | null
  descriptionSections?: DescriptionSections | null
  postedAt: string | null
  companyLogo: string | null
  source: string
  applyUrl: string
  companyWebsite: string | null
  remote: boolean
  hybrid: boolean
  onsite: boolean
  isInternship: boolean
  internshipKind?: string | null
  easyApply?: boolean
  matchScore: number | null
  matchingSkills?: string[] | null
  missingSkills?: string[] | null
  whyFits?: string | null
  howToImprove?: string | null
  salaryEstimate?: string | null
  seniority?: string | null
  bookmarked?: boolean
  applicationStatus?: string | null
}

export type JobSearchFilters = {
  keyword?: string
  role?: string
  company?: string
  location?: string
  remote?: boolean
  hybrid?: boolean
  onsite?: boolean
  indiaOnly?: boolean
  experience?: string
  salaryMin?: number | string
  skills?: string
  employmentType?: string
  internshipKind?: string
  datePosted?: string
  sort?: string
  cursor?: string | null
  limit?: number
}

export type Hackathon = {
  id: string
  name: string
  organizer: string | null
  prize: string | null
  deadline: string | null
  startsAt?: string | null
  endsAt?: string | null
  mode: string | null
  registrationUrl: string
  technologies: string[]
  eligibility: string | null
  location: string | null
  source: string
  imageUrl?: string | null
}

/** @deprecated Token arg ignored — JWT is attached automatically from localStorage. */
export async function searchJobs(_token: string | null, filters: JobSearchFilters) {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return
    params.set(k, String(v))
  })
  return apiFetch<{
    success: boolean
    jobs: Job[]
    pagination: { nextCursor: string | null; total: number; limit: number }
    meta: { fromCache: boolean; personalized?: boolean }
  }>(`/api/jobs/search?${params.toString()}`)
}

export async function getJob(_token: string | null, id: string) {
  return apiFetch<{ success: boolean; job: Job }>(`/api/jobs/${id}`)
}

export async function getRecommendedJobs(_token: string | null, refresh = false) {
  return apiFetch<{ success: boolean; jobs: Job[] }>(
    `/api/jobs/recommended?refresh=${refresh}`,
  )
}

export async function bookmarkJob(_token: string | null, jobId: string) {
  return apiFetch('/api/jobs/bookmark', {
    method: 'POST',
    body: JSON.stringify({ jobId }),
  })
}

export async function removeBookmark(_token: string | null, jobId: string) {
  return apiFetch(`/api/jobs/bookmark/${jobId}`, { method: 'DELETE' })
}

export async function listBookmarks(_token: string | null) {
  return apiFetch<{ success: boolean; jobs: Job[] }>('/api/jobs/bookmarks')
}

export async function trackApplication(
  _token: string | null,
  payload: { jobId: string; status: string; notes?: string },
) {
  return apiFetch('/api/jobs/track-application', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function listApplications(_token: string | null, status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : ''
  return apiFetch<{
    success: boolean
    applications: Array<{
      id: string
      status: string
      notes: string | null
      timeline: unknown
      job: Job
    }>
  }>(`/api/jobs/applications${q}`)
}

export async function getAnalytics(_token: string | null) {
  return apiFetch('/api/jobs/analytics')
}

export async function refreshJobs(_token: string | null, keyword?: string) {
  return apiFetch('/api/jobs/refresh', {
    method: 'POST',
    body: JSON.stringify({ keyword }),
  })
}

export async function jobAssist(_token: string | null, jobId: string, type: string) {
  return apiFetch<{ success: boolean; type: string; content: string }>('/api/jobs/assist', {
    method: 'POST',
    body: JSON.stringify({ jobId, type }),
  })
}

export async function searchHackathons(filters: {
  keyword?: string
  mode?: string
  source?: string
} = {}) {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return
    params.set(k, String(v))
  })
  const q = params.toString()
  return apiFetch<{
    success: boolean
    hackathons: Hackathon[]
    meta: { fromCache: boolean; total: number }
  }>(`/api/hackathons${q ? `?${q}` : ''}`, {}, { auth: false })
}

export function formatPostedAt(postedAt: string | null | undefined): string | null {
  if (!postedAt) return null
  const ts = new Date(postedAt).getTime()
  if (Number.isNaN(ts)) return null
  const diff = Date.now() - ts
  const mins = Math.floor(diff / 60000)
  if (mins < 60) return `${Math.max(mins, 1)}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 48) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return new Date(postedAt).toLocaleDateString()
}
