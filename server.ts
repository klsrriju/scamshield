import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db, getDbClientInfo, getEvidenceDir } from './server/db/index.ts';
import { ensureDemoDatasetSeeded } from './server/db/demoSeed.ts';
import {
  adminDuplicateAlerts,
  auditLogs,
  evidence,
  incidentMatches,
  incidentProgress,
  moderationActions,
  officialComplaintReferences,
  reportDisputes,
  savedReports,
  scamAnalyses,
  scamReports,
  searchHistory,
  threatIntelligenceChecks,
  users,
} from './server/db/schema.ts';
import { writeAuditLog } from './server/lib/audit.ts';
import { detectIdentifierType, normalizeIdentifier } from './server/lib/normalize.ts';
import {
  createRateLimiter,
  hashPassword,
  isAdminEmail,
  isValidHttpUrl,
  resolveSafeStoragePath,
  sanitizeText,
  signToken,
  verifyPassword,
  type AuthedRequest,
} from './server/lib/security.ts';
import { optionalAuth, requireAuth, requireRole } from './server/middleware/auth.ts';
import { analyzeScamSituation } from './server/services/analyzer.ts';
import {
  buildNetworkGraph,
  createCommunityReport,
  dispatchDuplicateAdminAlert,
  getDashboardStats,
  hydrateReport,
  isPrivilegedRole,
  listAdminDuplicateAlerts,
  parseScope,
  searchCommunityIntelligence,
} from './server/services/reports.ts';
import {
  isSmtpConfigured,
  sendDuplicateAdminAlertEmail,
} from './server/services/mailer.ts';
import {
  checkGoogleSafeBrowsing,
  checkVirusTotal,
  getThreatIntelAvailability,
} from './server/services/threatIntel.ts';
import { INCIDENT_GUIDES, NEUTRAL_STATUSES, OFFICIAL_INDIA_RESOURCES, SCAM_CATEGORIES } from './src/shared/incidentGuides.ts';
import type { IdentifierType, ScamCategory, SubmissionChannel, UserRole } from './src/shared/types.ts';

// Ensure the strictly isolated fictional demo sandbox is present
ensureDemoDatasetSeeded();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security headers suitable for preview iframe
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Rate limiters
const authLimiter = createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'auth' });
const analyzeLimiter = createRateLimiter({ windowMs: 60_000, max: 15, keyPrefix: 'analyze' });
const reportLimiter = createRateLimiter({ windowMs: 60_000, max: 15, keyPrefix: 'report' });
const searchLimiter = createRateLimiter({ windowMs: 60_000, max: 45, keyPrefix: 'search' });
const threatLimiter = createRateLimiter({ windowMs: 60_000, max: 10, keyPrefix: 'threat' });

// Restricted evidence upload configuration (memory storage → validate → confined disk path)
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
]);
const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_EVIDENCE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported file type. Allowed: PNG, JPG, WebP, PDF, or plain text (.txt).'));
      return;
    }
    cb(null, true);
  },
});

// Validation schemas
const registerSchema = z.object({
  email: z.string().trim().email().max(180),
  displayName: z.string().trim().min(2).max(80),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

const analyzeSchema = z.object({
  text: z.string().trim().min(10, 'Please enter at least 10 characters to analyze.').max(6000),
  channel: z.enum([
    'sms',
    'whatsapp',
    'email',
    'url',
    'phone_call',
    'upi',
    'job_offer',
    'bank_impersonation',
  ]),
});

const identifierInputSchema = z.object({
  type: z.enum(['phone', 'email', 'url', 'domain', 'upi', 'social']),
  rawValue: z.string().trim().min(2).max(300),
});

const createReportSchema = z.object({
  category: z.enum(SCAM_CATEGORIES as unknown as [ScamCategory, ...ScamCategory[]]),
  channel: z.enum([
    'sms',
    'whatsapp',
    'email',
    'url',
    'phone_call',
    'upi',
    'job_offer',
    'bank_impersonation',
  ]),
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(15).max(4000),
  incidentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  officialReferenceNumber: z.string().trim().max(100).optional().nullable(),
  consentAccepted: z.literal(true, { message: 'Privacy and neutrality consent is required.' }),
  identifiers: z.array(identifierInputSchema).min(1, 'Provide at least one identifier.').max(12),
  scope: z.enum(['live', 'demo']).optional(),
});

const threatCheckSchema = z.object({
  url: z.string().trim().min(4).max(500),
  userConsented: z.literal(true, {
    message: 'Explicit consent is required before sending URLs to external services.',
  }),
  providers: z.array(z.enum(['virustotal', 'google_safe_browsing'])).min(1).optional(),
  scope: z.enum(['live', 'demo']).optional(),
});

const moderationSchema = z.object({
  neutralStatus: z.enum(NEUTRAL_STATUSES as unknown as [string, ...string[]]),
  rationale: z.string().trim().min(5).max(600),
  officialSourceUrl: z.string().trim().max(400).optional().nullable(),
  isDuplicate: z.boolean().optional(),
  canonicalReportId: z.number().int().positive().nullable().optional(),
});

// ============================================================
// Health & Configuration Metadata (no secrets exposed)
// ============================================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    database: getDbClientInfo(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-helium',
    threatIntel: getThreatIntelAvailability(),
  });
});

app.get('/api/resources/incident-guides', (_req, res) => {
  res.json({
    guides: INCIDENT_GUIDES,
    officialIndiaResources: OFFICIAL_INDIA_RESOURCES,
    disclaimer:
      'ScamShield does NOT submit official police or cybercrime complaints on your behalf unless an authorized integration is implemented. Use the official links and track acknowledgement references manually.',
  });
});

// ============================================================
// Authentication & Profile Routes
// ============================================================
app.post('/api/auth/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const existing = db.select({ id: users.id }).from(users).where(eq(users.email, email)).get();
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const role: UserRole = isAdminEmail(email) ? 'admin' : 'user';
  const passwordHash = hashPassword(parsed.data.password);
  const now = new Date().toISOString();

  const created = db
    .insert(users)
    .values({
      email,
      displayName: sanitizeText(parsed.data.displayName, 80),
      passwordHash,
      role,
      externalScanConsent: false,
      createdAt: now,
    })
    .returning({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      externalScanConsent: users.externalScanConsent,
      createdAt: users.createdAt,
    })
    .get();

  const token = signToken({
    sub: created.id,
    email: created.email,
    role: created.role as UserRole,
    displayName: created.displayName,
  });

  writeAuditLog({
    actorUserId: created.id,
    actorEmail: created.email,
    action: 'user_register',
    resourceType: 'user',
    resourceId: created.id,
    outcome: 'allowed',
    details: `Registered with role ${role}`,
  });

  res.status(201).json({ token, user: created });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = db.select().from(users).where(eq(users.email, email)).get();

  if (!user || user.passwordHash.startsWith('disabled:') || !verifyPassword(parsed.data.password, user.passwordHash)) {
    writeAuditLog({
      actorUserId: user?.id ?? null,
      actorEmail: email,
      action: 'user_login',
      resourceType: 'auth',
      outcome: 'denied',
      details: 'Invalid credentials',
    });
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  // Ensure configured ADMIN_EMAIL retains admin privileges
  let effectiveRole = user.role as UserRole;
  if (isAdminEmail(user.email) && effectiveRole !== 'admin') {
    db.update(users).set({ role: 'admin' }).where(eq(users.id, user.id)).run();
    effectiveRole = 'admin';
  }

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: effectiveRole,
    displayName: user.displayName,
  });

  writeAuditLog({
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'user_login',
    resourceType: 'auth',
    outcome: 'allowed',
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: effectiveRole,
      externalScanConsent: user.externalScanConsent,
      createdAt: user.createdAt,
    },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const u = db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      externalScanConsent: users.externalScanConsent,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, req.user!.sub))
    .get();
  if (!u) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  res.json({ user: u });
});

app.patch('/api/privacy/preferences', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({ externalScanConsent: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preference value.' });
    return;
  }
  db.update(users)
    .set({ externalScanConsent: parsed.data.externalScanConsent })
    .where(eq(users.id, req.user!.sub))
    .run();

  res.json({ ok: true, externalScanConsent: parsed.data.externalScanConsent });
});

// ============================================================
// Module 1 — AI Scam Situation Analyzer (+ Rule-Based Fallback)
// ============================================================
app.post('/api/analyze', optionalAuth, analyzeLimiter, async (req: AuthedRequest, res) => {
  const parsed = analyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid submission.' });
    return;
  }

  try {
    const result = await analyzeScamSituation(parsed.data.text, parsed.data.channel as SubmissionChannel);
    const createdAt = new Date().toISOString();

    let savedId: number | undefined;
    if (req.user) {
      const inserted = db
        .insert(scamAnalyses)
        .values({
          userId: req.user.sub,
          channel: parsed.data.channel,
          inputExcerpt: sanitizeText(parsed.data.text, 240),
          detectionSource: result.detectionSource,
          modelUsed: result.modelUsed,
          riskLevel: result.riskLevel,
          scamCategory: result.scamCategory,
          resultJson: JSON.stringify(result),
          createdAt,
        })
        .returning({ id: scamAnalyses.id })
        .get();
      savedId = inserted.id;
    }

    res.json({ ...result, id: savedId, createdAt });
  } catch (err) {
    console.error('[API /analyze] unexpected error:', err);
    res.status(500).json({ error: 'Unable to analyze submission right now.' });
  }
});

// ============================================================
// Module 2 — ScamTrace Community Reporting & Evidence
// ============================================================
app.get('/api/reports', optionalAuth, (req: AuthedRequest, res) => {
  const scope = parseScope(req.query.scope);
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const viewer = req.user ? { id: req.user.sub, role: req.user.role } : null;

  const rows = db
    .select()
    .from(scamReports)
    .where(and(eq(scamReports.isDemo, scope === 'demo'), eq(scamReports.isDeleted, false)))
    .orderBy(desc(scamReports.createdAt))
    .all()
    .filter((r) => (!category || category === 'all' || r.category === category))
    .filter((r) => (!status || status === 'all' || r.neutralStatus === status));

  res.json({
    scope,
    independentCount: rows.filter((r) => !r.isDuplicate).length,
    totalCount: rows.length,
    reports: rows.map((r) => hydrateReport(r, viewer, false)),
  });
});

app.get('/api/reports/:id', optionalAuth, (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'Invalid report ID.' });
    return;
  }
  const row = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get();
  if (!row || row.isDeleted) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  const viewer = req.user ? { id: req.user.sub, role: req.user.role } : null;
  res.json({ report: hydrateReport(row, viewer, true) });
});

app.post('/api/reports', requireAuth, reportLimiter, async (req: AuthedRequest, res) => {
  const parsed = createReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report payload.' });
    return;
  }

  const targetIsDemo = parsed.data.scope === 'demo';
  const outcome = createCommunityReport({
    reporterId: req.user!.sub,
    category: parsed.data.category,
    channel: parsed.data.channel as SubmissionChannel,
    title: sanitizeText(parsed.data.title, 140),
    description: sanitizeText(parsed.data.description, 4000),
    incidentDate: parsed.data.incidentDate,
    officialReferenceNumber: parsed.data.officialReferenceNumber
      ? sanitizeText(parsed.data.officialReferenceNumber, 100)
      : null,
    identifiers: parsed.data.identifiers,
    isDemo: targetIsDemo,
  });

  // Automatically notify admin and request Safe/Scam feedback when duplicates or overlaps occur
  let adminAlert = null;
  if (outcome.matchesFound.length > 0) {
    const priorityOrder = { exact_duplicate: 0, shared_identifier: 1, text_similarity: 2 };
    const primaryMatch = [...outcome.matchesFound].sort(
      (a, b) => priorityOrder[a.matchType] - priorityOrder[b.matchType],
    )[0];
    try {
      adminAlert = await dispatchDuplicateAdminAlert({
        sourceReport: outcome.report,
        match: primaryMatch,
      });
    } catch (err) {
      console.error('Failed to dispatch duplicate admin alert:', err);
    }
  }

  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'report_create',
    resourceType: 'scam_report',
    resourceId: outcome.report.id,
    outcome: 'allowed',
    details: `Classification: ${outcome.classification}; identifiers: ${outcome.report.identifiers.length}${
      adminAlert ? `; adminAlert: #${adminAlert.id} (${adminAlert.emailStatus})` : ''
    }`,
  });

  res.status(201).json({ ...outcome, adminAlert });
});

app.delete('/api/reports/:id', requireAuth, (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'Invalid report ID.' });
    return;
  }

  const row = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get();
  if (!row || row.isDeleted) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  if (row.isDemo && row.reporterId !== req.user!.sub) {
    res.status(403).json({ error: 'Built-in fictional demo records cannot be deleted individually.' });
    return;
  }

  if (row.reporterId !== req.user!.sub && !isPrivilegedRole(req.user!.role)) {
    writeAuditLog({
      actorUserId: req.user!.sub,
      actorEmail: req.user!.email,
      action: 'report_delete',
      resourceType: 'scam_report',
      resourceId: reportId,
      outcome: 'denied',
      details: 'Attempted to delete another user report',
    });
    res.status(403).json({ error: 'You can only delete your own reports.' });
    return;
  }

  db.update(scamReports).set({ isDeleted: true }).where(eq(scamReports.id, reportId)).run();
  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'report_delete',
    resourceType: 'scam_report',
    resourceId: reportId,
    outcome: 'allowed',
  });

  res.json({ ok: true });
});

app.post('/api/reports/:id/save', requireAuth, (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'Invalid report ID.' });
    return;
  }
  const existing = db
    .select()
    .from(savedReports)
    .where(and(eq(savedReports.userId, req.user!.sub), eq(savedReports.reportId, reportId)))
    .get();

  if (existing) {
    db.delete(savedReports).where(eq(savedReports.id, existing.id)).run();
    res.json({ saved: false });
    return;
  }

  const report = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get();
  if (!report || report.isDeleted) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  db.insert(savedReports)
    .values({ userId: req.user!.sub, reportId, createdAt: new Date().toISOString() })
    .run();
  res.json({ saved: true });
});

app.post('/api/reports/:id/dispute', requireAuth, reportLimiter, (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  const schema = z.object({ reason: z.string().trim().min(10).max(800) });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(reportId) || reportId <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Please provide a clear reason (at least 10 characters) to dispute this report.' });
    return;
  }

  const report = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get();
  if (!report || report.isDeleted) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (report.isDemo) {
    res.status(400).json({ error: 'Disputes apply only to Live Workspace reports, not fictional demo records.' });
    return;
  }

  db.insert(reportDisputes)
    .values({
      reportId,
      userId: req.user!.sub,
      reason: sanitizeText(parsed.data.reason, 800),
      status: 'Open',
      createdAt: new Date().toISOString(),
    })
    .run();

  db.update(scamReports).set({ neutralStatus: 'Disputed' }).where(eq(scamReports.id, reportId)).run();
  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'report_dispute',
    resourceType: 'scam_report',
    resourceId: reportId,
    outcome: 'allowed',
    details: 'User submitted dispute; status changed to Disputed',
  });

  res.status(201).json({ ok: true, neutralStatus: 'Disputed' });
});

// Restricted Evidence Upload & Authorized Download
app.post(
  '/api/reports/:id/evidence',
  requireAuth,
  (req: AuthedRequest, res, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg = err instanceof Error ? err.message : 'File upload rejected.';
        res.status(400).json({ error: msg });
        return;
      }
      next();
    });
  },
  (req: AuthedRequest, res) => {
    const reportId = Number(req.params.id);
    if (!Number.isInteger(reportId) || reportId <= 0 || !req.file) {
      res.status(400).json({ error: 'Valid report ID and supporting file are required.' });
      return;
    }

    const report = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get();
    if (!report || report.isDeleted || report.isDemo) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    if (report.reporterId !== req.user!.sub && !isPrivilegedRole(req.user!.role)) {
      res.status(403).json({ error: 'Only the reporter or moderators may attach evidence.' });
      return;
    }

    const ext = path.extname(req.file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    const storageKey = `${crypto.randomUUID()}${ext}`;
    const targetPath = resolveSafeStoragePath(getEvidenceDir(), storageKey);
    fs.writeFileSync(targetPath, req.file.buffer);
    const sha256Hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    const inserted = db
      .insert(evidence)
      .values({
        reportId,
        uploaderId: req.user!.sub,
        originalFilename: sanitizeText(path.basename(req.file.originalname), 160),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        storageKey,
        sha256Hash,
        reviewStatus: 'Pending Review',
        createdAt: new Date().toISOString(),
      })
      .returning({
        id: evidence.id,
        reportId: evidence.reportId,
        originalFilename: evidence.originalFilename,
        mimeType: evidence.mimeType,
        sizeBytes: evidence.sizeBytes,
        sha256Hash: evidence.sha256Hash,
        reviewStatus: evidence.reviewStatus,
        createdAt: evidence.createdAt,
      })
      .get();

    writeAuditLog({
      actorUserId: req.user!.sub,
      actorEmail: req.user!.email,
      action: 'evidence_upload',
      resourceType: 'evidence',
      resourceId: inserted.id,
      outcome: 'allowed',
      details: `Uploaded ${inserted.mimeType} (${inserted.sizeBytes} bytes) for report #${reportId}`,
    });

    res.status(201).json({ evidence: inserted });
  },
);

app.get('/api/evidence/:id/download', requireAuth, (req: AuthedRequest, res) => {
  const evId = Number(req.params.id);
  if (!Number.isInteger(evId) || evId <= 0) {
    res.status(400).json({ error: 'Invalid evidence ID.' });
    return;
  }

  const row = db.select().from(evidence).where(eq(evidence.id, evId)).get();
  if (!row) {
    res.status(404).json({ error: 'Evidence file not found.' });
    return;
  }

  if (row.uploaderId !== req.user!.sub && !isPrivilegedRole(req.user!.role)) {
    writeAuditLog({
      actorUserId: req.user!.sub,
      actorEmail: req.user!.email,
      action: 'evidence_access',
      resourceType: 'evidence',
      resourceId: evId,
      outcome: 'denied',
      details: 'Unauthorized download attempt',
    });
    res.status(403).json({ error: 'You are not authorized to access this evidence file.' });
    return;
  }

  try {
    const filePath = resolveSafeStoragePath(getEvidenceDir(), row.storageKey);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored evidence file is missing.' });
      return;
    }
    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${row.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.sendFile(filePath);
  } catch {
    res.status(403).json({ error: 'Invalid evidence storage reference.' });
  }
});

// ============================================================
// Module 3 & 6 — Community Intelligence Search, Stats & Graph
// ============================================================
app.get('/api/intelligence/search', optionalAuth, searchLimiter, (req: AuthedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 240) : '';
  const scope = parseScope(req.query.scope);
  const viewer = req.user ? { id: req.user.sub, role: req.user.role } : null;

  if (!q.trim()) {
    res.status(400).json({ error: 'Please enter a phone number, email, URL, domain, UPI ID, or keyword.' });
    return;
  }

  const result = searchCommunityIntelligence(q, scope, viewer);

  if (req.user) {
    db.insert(searchHistory)
      .values({
        userId: req.user.sub,
        query: sanitizeText(q, 240),
        normalizedQuery: result.normalizedQuery,
        scope,
        resultCount: result.totalSubmissionCount,
        createdAt: new Date().toISOString(),
      })
      .run();
  }

  res.json(result);
});

app.get('/api/intelligence/stats', optionalAuth, (req: AuthedRequest, res) => {
  const scope = parseScope(req.query.scope);
  const viewer = req.user ? { id: req.user.sub, role: req.user.role } : null;
  res.json(getDashboardStats(scope, viewer));
});

app.get('/api/intelligence/graph', optionalAuth, (req: AuthedRequest, res) => {
  const scope = parseScope(req.query.scope);
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  res.json(buildNetworkGraph(scope, category));
});

// ============================================================
// Module 4 — Threat Intelligence Checks (VirusTotal / Safe Browsing)
// ============================================================
app.post('/api/threat-intel/check', optionalAuth, threatLimiter, async (req: AuthedRequest, res) => {
  const parsed = threatCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid threat-intelligence request.' });
    return;
  }

  const providers = parsed.data.providers || ['virustotal', 'google_safe_browsing'];
  const isDemo = parsed.data.scope === 'demo';
  const consentedAt = new Date().toISOString();

  const results = [];
  for (const p of providers) {
    const check =
      p === 'virustotal'
        ? await checkVirusTotal(parsed.data.url)
        : await checkGoogleSafeBrowsing(parsed.data.url);

    const inserted = db
      .insert(threatIntelligenceChecks)
      .values({
        isDemo,
        requestedByUserId: req.user?.sub ?? null,
        normalizedUrl: check.normalizedUrl,
        provider: check.provider,
        status: check.status,
        summary: check.summary,
        indicatorsJson: JSON.stringify(check.indicators),
        caveat: check.caveat,
        userConsentedAt: consentedAt,
        checkedAt: check.checkedAt,
      })
      .returning({ id: threatIntelligenceChecks.id })
      .get();

    results.push({ ...check, id: inserted.id, isDemo });
  }

  res.json({
    availability: getThreatIntelAvailability(),
    results,
    reminder:
      'Unavailable, error, and no-match outcomes NEVER prove a URL is safe. Always verify unfamiliar links independently.',
  });
});

// ============================================================
// Module 5 — Incident Response Checklist Progress & Official Refs
// ============================================================
app.get('/api/incidents/progress', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .select()
    .from(incidentProgress)
    .where(eq(incidentProgress.userId, req.user!.sub))
    .all();

  const map: Record<string, boolean> = {};
  for (const r of rows) {
    map[`${r.scenarioId}:${r.stepId}`] = r.completed;
  }
  res.json({ progress: map });
});

app.put('/api/incidents/progress', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    scenarioId: z.string().min(2).max(60),
    stepId: z.string().min(2).max(60),
    completed: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid checklist progress update.' });
    return;
  }

  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(incidentProgress)
    .where(
      and(
        eq(incidentProgress.userId, req.user!.sub),
        eq(incidentProgress.scenarioId, parsed.data.scenarioId),
        eq(incidentProgress.stepId, parsed.data.stepId),
      ),
    )
    .get();

  if (existing) {
    db.update(incidentProgress)
      .set({ completed: parsed.data.completed, updatedAt: now })
      .where(eq(incidentProgress.id, existing.id))
      .run();
  } else {
    db.insert(incidentProgress)
      .values({
        userId: req.user!.sub,
        scenarioId: parsed.data.scenarioId,
        stepId: parsed.data.stepId,
        completed: parsed.data.completed,
        updatedAt: now,
      })
      .run();
  }

  res.json({ ok: true });
});

app.get('/api/incidents/references', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .select()
    .from(officialComplaintReferences)
    .where(eq(officialComplaintReferences.userId, req.user!.sub))
    .orderBy(desc(officialComplaintReferences.updatedAt))
    .all();
  res.json({ references: rows });
});

app.post('/api/incidents/references', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    portalName: z.string().trim().min(2).max(120),
    referenceNumber: z.string().trim().min(2).max(120),
    status: z.enum(['draft_prepared', 'manually_submitted', 'under_inquiry', 'resolved']),
    notes: z.string().trim().max(500).optional(),
    reportId: z.number().int().positive().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid complaint reference.' });
    return;
  }

  const row = db
    .insert(officialComplaintReferences)
    .values({
      userId: req.user!.sub,
      reportId: parsed.data.reportId ?? null,
      portalName: sanitizeText(parsed.data.portalName, 120),
      referenceNumber: sanitizeText(parsed.data.referenceNumber, 120),
      status: parsed.data.status,
      notes: sanitizeText(parsed.data.notes || '', 500),
      updatedAt: new Date().toISOString(),
    })
    .returning()
    .get();

  res.status(201).json({ reference: row });
});

// ============================================================
// Module 8 — User Dashboard, History & Privacy Controls
// ============================================================
app.get('/api/user/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.sub;

  const analyses = db
    .select()
    .from(scamAnalyses)
    .where(eq(scamAnalyses.userId, uid))
    .orderBy(desc(scamAnalyses.createdAt))
    .limit(20)
    .all()
    .map((a) => ({
      id: a.id,
      channel: a.channel,
      inputExcerpt: a.inputExcerpt,
      detectionSource: a.detectionSource,
      modelUsed: a.modelUsed,
      riskLevel: a.riskLevel,
      scamCategory: a.scamCategory,
      createdAt: a.createdAt,
    }));

  const myReports = db
    .select()
    .from(scamReports)
    .where(and(eq(scamReports.reporterId, uid), eq(scamReports.isDeleted, false)))
    .orderBy(desc(scamReports.createdAt))
    .all()
    .map((r) => hydrateReport(r, { id: uid, role: req.user!.role }, true));

  const savedIds = db
    .select({ reportId: savedReports.reportId })
    .from(savedReports)
    .where(eq(savedReports.userId, uid))
    .all()
    .map((s) => s.reportId);

  const saved = savedIds
    .map((rid) => db.select().from(scamReports).where(eq(scamReports.id, rid)).get())
    .filter((r): r is typeof scamReports.$inferSelect => Boolean(r && !r.isDeleted))
    .map((r) => hydrateReport(r, { id: uid, role: req.user!.role }, false));

  const searches = db
    .select()
    .from(searchHistory)
    .where(eq(searchHistory.userId, uid))
    .orderBy(desc(searchHistory.createdAt))
    .limit(20)
    .all();

  const complaintRefs = db
    .select()
    .from(officialComplaintReferences)
    .where(eq(officialComplaintReferences.userId, uid))
    .orderBy(desc(officialComplaintReferences.updatedAt))
    .all();

  res.json({ analyses, myReports, savedReports: saved, searchHistory: searches, complaintRefs });
});

app.delete('/api/user/history/searches', requireAuth, (req: AuthedRequest, res) => {
  db.delete(searchHistory).where(eq(searchHistory.userId, req.user!.sub)).run();
  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'clear_search_history',
    resourceType: 'search_history',
    outcome: 'allowed',
  });
  res.json({ ok: true });
});

app.delete('/api/user/history/analyses', requireAuth, (req: AuthedRequest, res) => {
  db.delete(scamAnalyses).where(eq(scamAnalyses.userId, req.user!.sub)).run();
  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'clear_analysis_history',
    resourceType: 'scam_analyses',
    outcome: 'allowed',
  });
  res.json({ ok: true });
});

app.get('/api/user/export', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.sub;
  const userRow = db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      externalScanConsent: users.externalScanConsent,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, uid))
    .get();

  const reports = db
    .select()
    .from(scamReports)
    .where(eq(scamReports.reporterId, uid))
    .all()
    .map((r) => hydrateReport(r, { id: uid, role: req.user!.role }, true));

  const analyses = db.select().from(scamAnalyses).where(eq(scamAnalyses.userId, uid)).all();
  const searches = db.select().from(searchHistory).where(eq(searchHistory.userId, uid)).all();
  const refs = db
    .select()
    .from(officialComplaintReferences)
    .where(eq(officialComplaintReferences.userId, uid))
    .all();

  writeAuditLog({
    actorUserId: uid,
    actorEmail: req.user!.email,
    action: 'user_data_export',
    resourceType: 'user',
    resourceId: uid,
    outcome: 'allowed',
  });

  res.json({ exportedAt: new Date().toISOString(), profile: userRow, reports, analyses, searches, complaintRefs: refs });
});

// ============================================================
// Module 7 — Admin & Moderation Console (Strict RBAC)
// ============================================================
app.get('/api/admin/overview', requireAuth, requireRole('moderator', 'admin'), (req: AuthedRequest, res) => {
  const viewer = { id: req.user!.sub, role: req.user!.role };
  const liveReports = db
    .select()
    .from(scamReports)
    .where(and(eq(scamReports.isDemo, false), eq(scamReports.isDeleted, false)))
    .orderBy(desc(scamReports.createdAt))
    .all()
    .map((r) => hydrateReport(r, viewer, true));

  const disputes = db.select().from(reportDisputes).orderBy(desc(reportDisputes.createdAt)).all();
  const matches = db
    .select()
    .from(incidentMatches)
    .where(eq(incidentMatches.isDemo, false))
    .orderBy(desc(incidentMatches.createdAt))
    .limit(50)
    .all();

  const actions = db
    .select()
    .from(moderationActions)
    .orderBy(desc(moderationActions.createdAt))
    .limit(50)
    .all()
    .map((a) => ({
      ...a,
      moderatorEmail: db.select({ email: users.email }).from(users).where(eq(users.id, a.moderatorId)).get()?.email || 'unknown',
    }));

  const logs = db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80).all();

  const userRows = db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .all()
    .filter((u) => u.email !== 'demo-sandbox@scamshield.invalid');

  const duplicateAlerts = listAdminDuplicateAlerts();

  res.json({
    smtpConfigured: isSmtpConfigured(),
    duplicateAlerts,
    reports: liveReports,
    disputes,
    matches,
    moderationActions: actions,
    auditLogs: logs,
    users: userRows,
  });
});

app.post('/api/admin/alerts/:id/feedback', requireAuth, requireRole('moderator', 'admin'), (req: AuthedRequest, res) => {
  const alertId = Number(req.params.id);
  const schema = z.object({
    decision: z.enum(['safe', 'scam', 'uncertain']),
    feedback: z.string().trim().min(5, 'Please include a short feedback note.').max(800),
    officialSourceUrl: z.string().trim().max(400).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(alertId) || alertId <= 0 || !parsed.success) {
    res.status(400).json({ error: parsed.success ? 'Invalid alert ID.' : parsed.error.issues[0]?.message });
    return;
  }

  const alert = db.select().from(adminDuplicateAlerts).where(eq(adminDuplicateAlerts.id, alertId)).get();
  if (!alert) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.update(adminDuplicateAlerts)
    .set({
      adminDecision: parsed.data.decision,
      adminFeedback: sanitizeText(parsed.data.feedback, 800),
      reviewedByUserId: req.user!.sub,
      reviewedAt: now,
    })
    .where(eq(adminDuplicateAlerts.id, alertId))
    .run();

  // Map feedback neutrally onto both linked reports (only Officially Confirmed if official URL supplied)
  const targetStatus =
    parsed.data.decision === 'safe'
      ? 'Disputed'
      : parsed.data.decision === 'scam'
        ? parsed.data.officialSourceUrl && isValidHttpUrl(parsed.data.officialSourceUrl)
          ? 'Officially Confirmed'
          : 'Evidence Supported'
        : 'Under Review';

  for (const rid of [alert.sourceReportId, alert.matchedReportId]) {
    const rep = db.select().from(scamReports).where(eq(scamReports.id, rid)).get();
    if (!rep || rep.isDeleted) continue;
    db.update(scamReports)
      .set({
        neutralStatus: targetStatus,
        ...(parsed.data.officialSourceUrl && isValidHttpUrl(parsed.data.officialSourceUrl)
          ? { officialSourceUrl: parsed.data.officialSourceUrl }
          : {}),
      })
      .where(eq(scamReports.id, rid))
      .run();

    db.insert(moderationActions)
      .values({
        reportId: rid,
        moderatorId: req.user!.sub,
        actionType: `duplicate_alert_${parsed.data.decision}`,
        previousStatus: rep.neutralStatus,
        newStatus: targetStatus,
        rationale: sanitizeText(`Admin duplicate-alert feedback (${parsed.data.decision}): ${parsed.data.feedback}`, 600),
        createdAt: now,
      })
      .run();
  }

  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'admin_alert_feedback',
    resourceType: 'admin_duplicate_alert',
    resourceId: alertId,
    outcome: 'allowed',
    details: `Decision: ${parsed.data.decision} -> status ${targetStatus}; feedback: ${parsed.data.feedback}`,
  });

  res.json({ ok: true, decision: parsed.data.decision, updatedStatus: targetStatus });
});

app.post('/api/admin/alerts/:id/resend', requireAuth, requireRole('moderator', 'admin'), async (req: AuthedRequest, res) => {
  const alertId = Number(req.params.id);
  if (!Number.isInteger(alertId) || alertId <= 0) {
    res.status(400).json({ error: 'Invalid alert ID.' });
    return;
  }

  const alert = db.select().from(adminDuplicateAlerts).where(eq(adminDuplicateAlerts.id, alertId)).get();
  if (!alert) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }

  const src = db.select().from(scamReports).where(eq(scamReports.id, alert.sourceReportId)).get();
  const tgt = db.select().from(scamReports).where(eq(scamReports.id, alert.matchedReportId)).get();
  let maskedIdentifiers: string[] = [];
  try {
    const parsedIds = JSON.parse(alert.maskedIdentifiersJson);
    if (Array.isArray(parsedIds)) maskedIdentifiers = parsedIds.map(String);
  } catch {
    maskedIdentifiers = [];
  }

  const outcome = await sendDuplicateAdminAlertEmail({
    alertId: alert.id,
    isDemo: alert.isDemo,
    sourceReportId: alert.sourceReportId,
    sourceTitle: src?.title || `Report #${alert.sourceReportId}`,
    matchedReportId: alert.matchedReportId,
    matchedTitle: tgt?.title || `Report #${alert.matchedReportId}`,
    category: src?.category || 'Unknown',
    matchType: alert.matchType,
    similarityScore: alert.similarityScore,
    maskedIdentifiers,
  });

  db.update(adminDuplicateAlerts)
    .set({ emailStatus: outcome.status, emailNote: outcome.note })
    .where(eq(adminDuplicateAlerts.id, alert.id))
    .run();

  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'admin_alert_email_retry',
    resourceType: 'admin_duplicate_alert',
    resourceId: alert.id,
    outcome: outcome.status === 'error' ? 'error' : 'allowed',
    details: outcome.note,
  });

  res.json(outcome);
});

app.patch('/api/admin/reports/:id/moderate', requireAuth, requireRole('moderator', 'admin'), (req: AuthedRequest, res) => {
  const reportId = Number(req.params.id);
  const parsed = moderationSchema.safeParse(req.body);
  if (!Number.isInteger(reportId) || reportId <= 0 || !parsed.success) {
    res.status(400).json({ error: parsed.success ? 'Invalid report ID.' : parsed.error.issues[0]?.message });
    return;
  }

  const report = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get();
  if (!report || report.isDeleted) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (report.isDemo) {
    res.status(400).json({ error: 'Moderation actions apply to Live Workspace reports only.' });
    return;
  }

  // Enforce official source URL requirement when marking Officially Confirmed
  if (parsed.data.neutralStatus === 'Officially Confirmed') {
    if (!parsed.data.officialSourceUrl || !isValidHttpUrl(parsed.data.officialSourceUrl)) {
      res.status(400).json({
        error: 'A valid official source URL (http/https) is required before setting status to Officially Confirmed.',
      });
      return;
    }
  }

  const updates: Partial<typeof scamReports.$inferInsert> = {
    neutralStatus: parsed.data.neutralStatus,
    officialSourceUrl: parsed.data.officialSourceUrl || report.officialSourceUrl,
  };
  if (typeof parsed.data.isDuplicate === 'boolean') {
    updates.isDuplicate = parsed.data.isDuplicate;
  }
  if (parsed.data.canonicalReportId !== undefined) {
    updates.canonicalReportId = parsed.data.canonicalReportId;
  }

  db.update(scamReports).set(updates).where(eq(scamReports.id, reportId)).run();

  db.insert(moderationActions)
    .values({
      reportId,
      moderatorId: req.user!.sub,
      actionType: typeof parsed.data.isDuplicate === 'boolean' ? 'status_and_duplicate' : 'status_change',
      previousStatus: report.neutralStatus,
      newStatus: parsed.data.neutralStatus,
      rationale: sanitizeText(parsed.data.rationale, 600),
      createdAt: new Date().toISOString(),
    })
    .run();

  if (parsed.data.neutralStatus !== 'Disputed') {
    db.update(reportDisputes)
      .set({ status: 'Resolved' })
      .where(and(eq(reportDisputes.reportId, reportId), eq(reportDisputes.status, 'Open')))
      .run();
  }

  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'report_moderate',
    resourceType: 'scam_report',
    resourceId: reportId,
    outcome: 'allowed',
    details: `${report.neutralStatus} -> ${parsed.data.neutralStatus}: ${parsed.data.rationale}`,
  });

  const updated = db.select().from(scamReports).where(eq(scamReports.id, reportId)).get()!;
  res.json({ report: hydrateReport(updated, { id: req.user!.sub, role: req.user!.role }, true) });
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const targetUserId = Number(req.params.id);
  const schema = z.object({ role: z.enum(['user', 'moderator', 'admin']) });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid user ID or role.' });
    return;
  }

  const target = db.select().from(users).where(eq(users.id, targetUserId)).get();
  if (!target || target.email === 'demo-sandbox@scamshield.invalid') {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.update(users).set({ role: parsed.data.role }).where(eq(users.id, targetUserId)).run();
  writeAuditLog({
    actorUserId: req.user!.sub,
    actorEmail: req.user!.email,
    action: 'user_role_change',
    resourceType: 'user',
    resourceId: targetUserId,
    outcome: 'allowed',
    details: `${target.role} -> ${parsed.data.role} for ${target.email}`,
  });

  res.json({ ok: true, id: targetUserId, role: parsed.data.role });
});

// Unknown API route handler
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Keep Vite middleware mounted in dev, static dist in prod
async function start() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ScamShield server listening on http://localhost:${port}`);
    const normCheck = normalizeIdentifier('phone', '90000 00101');
    const typeCheck = detectIdentifierType(normCheck);
    console.log(`Ready — DB: ${getDbClientInfo().client}, normalizer self-check: ${typeCheck}`);
  });
}

start().catch((err) => {
  console.error('Failed to start ScamShield server:', err);
  process.exit(1);
});
