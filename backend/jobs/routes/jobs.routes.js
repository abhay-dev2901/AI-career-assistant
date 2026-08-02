import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { optionalProtect, protect } from '../../middleware/auth.js';
import * as ctrl from '../controllers/jobs.controller.js';

const router = Router();

const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many search requests. Please slow down.' },
});

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

// Optional auth so logged-in users get match scores / history without blocking public search
router.get('/search', searchLimiter, optionalProtect, ctrl.search);

router.use(protect);

router.get('/recommended', ctrl.recommended);
router.get('/bookmarks', ctrl.bookmarks);
router.get('/applications', ctrl.applications);
router.get('/history', ctrl.history);
router.get('/analytics', ctrl.analytics);
router.get('/:id', ctrl.getById);

router.post('/bookmark', writeLimiter, ctrl.addBookmark);
router.delete('/bookmark/:jobId', writeLimiter, ctrl.deleteBookmark);
router.delete('/bookmark', writeLimiter, ctrl.deleteBookmark);

router.post('/track-application', writeLimiter, ctrl.track);
router.post('/refresh', writeLimiter, ctrl.refresh);
router.post('/assist', writeLimiter, ctrl.assist);

export default router;
