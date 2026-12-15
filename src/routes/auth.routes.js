import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as auth from '../controllers/auth.controller.js';
const router = Router();
router.get('/login', auth.loginPage);
router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, message: 'Too many sign-in attempts. Try again in 15 minutes.' }), auth.login);
router.post('/logout', auth.logout);
export default router;
