import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { optionalProtect } from '../middleware/auth.js';
import { searchHackathons } from './hackathons.service.js';

const router = Router();

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/', limiter, optionalProtect, async (req, res) => {
  try {
    const result = await searchHackathons({
      keyword: req.query.keyword || req.query.q || '',
      mode: req.query.mode || '',
      source: req.query.source || '',
    });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[hackathons]', err);
    res.status(500).json({ success: false, message: 'Unable to load hackathons.' });
  }
});

export default router;
