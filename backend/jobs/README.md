# Job Search Engine & AI Recommendations

## Architecture

```
providers/          → independent job source adapters (common Job DTO)
services/           → search, dedup, cache, recommendations, tracker
workers/queue.js    → BullMQ scrape queue (falls back to sync + in-memory cache)
controllers/        → HTTP handlers
routes/jobs.routes.js
```

## Compliant providers (implemented)

| Provider | Method | Notes |
|----------|--------|-------|
| RemoteOK | Public JSON API | Free, no auth |
| Remotive | Public API | Free, no auth |
| We Work Remotely | Official RSS | Cheerio XML parse |
| Greenhouse | Official boards API | Configure `GREENHOUSE_BOARDS` |
| Lever | Official postings API | Configure `LEVER_COMPANIES` |
| Arbeitnow | Public job board API | Free aggregator |
| Adzuna | Official partner API | Requires `ADZUNA_APP_ID` + `ADZUNA_APP_KEY` (Indeed-like inventory) |
| Y Combinator | Public jobs JSON | Best-effort |

## Intentionally NOT scraped

- **LinkedIn Jobs** — ToS prohibit scraping; login wall; use Adzuna / ATS boards instead
- **Naukri** — ToS + auth walls; use Adzuna `ADZUNA_COUNTRY=in`
- **Indeed** — ToS prohibit scraping; Adzuna licenses Indeed-like data in many regions
- **Wellfound** — No stable public API without partnership key

## APIs

All require `Authorization: Bearer <jwt>`.

- `GET /api/jobs/search`
- `GET /api/jobs/:id`
- `GET /api/jobs/recommended`
- `POST /api/jobs/bookmark`
- `DELETE /api/jobs/bookmark/:jobId`
- `GET /api/jobs/bookmarks`
- `POST /api/jobs/track-application`
- `GET /api/jobs/applications`
- `GET /api/jobs/history`
- `GET /api/jobs/analytics`
- `POST /api/jobs/refresh`
- `POST /api/jobs/assist`

## Caching & workers

- Redis via `REDIS_URL` (5-minute search cache). Without Redis, in-memory Map fallback.
- BullMQ scrape queue when Redis is available; otherwise synchronous provider fan-out with single-flight.

## Matching weights

40% skills · 20% experience · 15% projects · 15% education · 10% embedding/keyword similarity

Recommendations regenerate after resume upload (background) and via `GET /api/jobs/recommended?refresh=true`.

## Env

See `backend/.env.example`.
