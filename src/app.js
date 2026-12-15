import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import compression from 'compression';
import path from 'node:path';
import { env } from './config/env.js';
import { query } from './config/database.js';
import { MySQLSessionStore } from './services/session-store.js';
import { SESSION_IDLE_TIMEOUT_MS } from './config/session.js';
import { authentication, requireAuth, csrf } from './middleware/security.js';
import { errors } from './middleware/errors.js';
import { visibleNavigation } from './config/navigation.js';
import { iconStyleHashes } from './config/icon-security.js';
import { formatDate, formatDateTime } from './lib/date-format.js';
import { credits, signedCredits } from './lib/ledger.js';
import * as format from './lib/format.js';
import { ROLE_LABELS, canDelete } from './lib/permissions.js';
import { today } from './lib/validation.js';
import { AppError } from './lib/errors.js';
import authRoutes from './routes/auth.routes.js';
import pageRoutes from './routes/page.routes.js';
import actionRoutes from './routes/action.routes.js';

function webManifest() {
  return {
    id: '/', name: env.appName, short_name: env.appName,
    description: 'Semesters, classes, lecturer loading and credit balances.',
    lang: 'en', start_url: '/?source=pwa', scope: '/', display: 'standalone', orientation: 'any',
    background_color: '#fbf8f3', theme_color: '#875042',
    icons: [
      { src: '/assets/app-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/assets/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/assets/app-icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export function createApp() {
  if (!env.sessionSecret || env.sessionSecret.length < 32) throw new Error('Set SESSION_SECRET to at least 32 random characters.');
  const app = express(); app.disable('x-powered-by'); if (env.trustProxy) app.set('trust proxy', 1);
  app.set('view engine', 'ejs'); app.set('views', path.resolve('src/views'));
  app.use(helmet({ referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], styleSrcAttr: ["'unsafe-hashes'", ...iconStyleHashes], imgSrc: ["'self'", 'data:'], fontSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], upgradeInsecureRequests: env.production ? [] : null } }, strictTransportSecurity: env.production ? undefined : false }));
  app.use(compression()); app.use('/assets', express.static(path.resolve('public/assets'), { maxAge: 0, dotfiles: 'deny' }));
  // Installable app (PWA): manifest, service worker and offline page are public and never need a session.
  app.get('/manifest.webmanifest', (req, res) => res.type('application/manifest+json').set('Cache-Control', 'no-cache').send(JSON.stringify(webManifest())));
  app.get('/sw.js', (req, res) => res.set({ 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' }).type('application/javascript').sendFile(path.resolve('src/pwa/sw.js')));
  app.get('/offline', (req, res) => res.set('Cache-Control', 'no-cache').render('pages/system/offline', { appName: env.appName }));
  app.get('/health', async (req, res) => { try { await query('SELECT 1'); res.json({ status: 'ok' }); } catch { res.status(503).json({ status: 'unavailable' }); } });
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb', parameterLimit: 2000 }));
  app.use(session({ name: 'loadledger.sid', secret: env.sessionSecret, store: new MySQLSessionStore(), resave: false, saveUninitialized: false, rolling: true, cookie: { httpOnly: true, sameSite: 'lax', secure: env.production, maxAge: SESSION_IDLE_TIMEOUT_MS } }));
  app.use(authentication);
  // Forms submitted by form-feedback.js expect JSON instead of a redirect.
  app.use((req, res, next) => {
    if (req.method === 'POST' && req.get('x-form-submit') === '1') res.redirect = (statusOrUrl, url) => res.status(200).json({ redirect: url || statusOrUrl });
    next();
  });
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    Object.assign(res.locals, {
      appName: env.appName, title: env.appName, description: '', path: req.path, query: req.query, today: today(),
      navigation: req.user ? visibleNavigation(req.user) : [], roleLabels: ROLE_LABELS, canDelete: canDelete(req.user),
      formatDate, formatDateTime, credits, signedCredits, ...format, flash: req.session.flash || null, demo: process.env.DEMO_MODE === '1',
      semesters: [], semester: null,
    });
    delete req.session.flash; next();
  });
  app.use(csrf);
  app.use(authRoutes); app.use(requireAuth); app.use(pageRoutes); app.use(actionRoutes);
  app.use((req, res, next) => next(new AppError('This page does not exist. Use the navigation to return to your workspace.', 404)));
  app.use(errors); return app;
}
