import {
  searchJobs,
  getJobDetails,
  refreshJobs,
} from '../services/jobSearch.service.js';
import { generateRecommendations, generateJobAssist } from '../services/recommendation.service.js';
import {
  bookmarkJob,
  removeBookmark,
  listBookmarks,
  trackApplication,
  listApplications,
  getSearchHistory,
  getTrackerAnalytics,
} from '../services/tracker.service.js';

function badRequest(res, message) {
  return res.status(400).json({ success: false, message });
}

export async function search(req, res) {
  try {
    const filters = {
      keyword: req.query.keyword || req.query.q || '',
      role: req.query.role || '',
      company: req.query.company || '',
      location: req.query.location || '',
      remote: req.query.remote,
      hybrid: req.query.hybrid,
      onsite: req.query.onsite,
      indiaOnly: req.query.indiaOnly,
      experience: req.query.experience || '',
      salaryMin: req.query.salaryMin || req.query.salary || '',
      skills: req.query.skills || '',
      employmentType: req.query.employmentType || req.query.type || '',
      internshipKind: req.query.internshipKind || '',
      datePosted: req.query.datePosted || '',
      sort: req.query.sort || 'relevance',
      cursor: req.query.cursor || null,
      limit: req.query.limit || 20,
    };

    // Soft validation
    if (filters.keyword && String(filters.keyword).length > 200) {
      return badRequest(res, 'Keyword too long');
    }

    const result = await searchJobs(filters, { userId: req.userId });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[jobs.search]', err);
    res.status(500).json({ success: false, message: 'Unable to search jobs. Please try again.' });
  }
}

export async function getById(req, res) {
  try {
    const job = await getJobDetails(req.params.id, { userId: req.userId });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
    res.json({ success: true, job });
  } catch (err) {
    console.error('[jobs.getById]', err);
    res.status(500).json({ success: false, message: 'Unable to load job.' });
  }
}

export async function recommended(req, res) {
  try {
    const refresh = req.query.refresh === 'true';
    const limit = req.query.limit || 20;
    const jobs = await generateRecommendations(req.userId, { limit, refresh });
    res.json({ success: true, jobs });
  } catch (err) {
    console.error('[jobs.recommended]', err);
    res.status(500).json({ success: false, message: 'Unable to load recommendations.' });
  }
}

export async function addBookmark(req, res) {
  try {
    const { jobId, notes } = req.body || {};
    if (!jobId) return badRequest(res, 'jobId is required');
    const job = await bookmarkJob(req.userId, jobId, notes);
    res.json({ success: true, job });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Bookmark failed' });
  }
}

export async function deleteBookmark(req, res) {
  try {
    const jobId = req.params.jobId || req.body?.jobId;
    if (!jobId) return badRequest(res, 'jobId is required');
    await removeBookmark(req.userId, jobId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Unable to remove bookmark.' });
  }
}

export async function bookmarks(req, res) {
  try {
    const jobs = await listBookmarks(req.userId);
    res.json({ success: true, jobs });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Unable to load bookmarks.' });
  }
}

export async function track(req, res) {
  try {
    const { jobId, status, notes } = req.body || {};
    if (!jobId) return badRequest(res, 'jobId is required');
    const application = await trackApplication(req.userId, { jobId, status, notes });
    res.json({ success: true, application });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Unable to track application.',
    });
  }
}

export async function applications(req, res) {
  try {
    const rows = await listApplications(req.userId, req.query.status);
    res.json({ success: true, applications: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Unable to load applications.' });
  }
}

export async function history(req, res) {
  try {
    const rows = await getSearchHistory(req.userId, req.query.limit);
    res.json({ success: true, history: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Unable to load history.' });
  }
}

export async function analytics(req, res) {
  try {
    const data = await getTrackerAnalytics(req.userId);
    res.json({ success: true, analytics: data });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Unable to load analytics.' });
  }
}

export async function refresh(req, res) {
  try {
    const filters = {
      keyword: req.body?.keyword || req.query.keyword || '',
      location: req.body?.location || req.query.location || '',
      remote: req.body?.remote || req.query.remote,
    };
    const result = await refreshJobs(filters);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Unable to refresh jobs.' });
  }
}

export async function assist(req, res) {
  try {
    const { jobId, type } = req.body || {};
    if (!jobId || !type) return badRequest(res, 'jobId and type are required');
    const result = await generateJobAssist(jobId, type, req.userId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Unable to generate content.',
    });
  }
}
