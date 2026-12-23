import { integer, real, sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('user'), // user | moderator | admin
  externalScanConsent: integer('external_scan_consent', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const scamReports = sqliteTable(
  'scam_reports',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    reporterId: integer('reporter_id')
      .notNull()
      .references(() => users.id),
    category: text('category').notNull(),
    channel: text('channel').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    neutralStatus: text('neutral_status').notNull().default('Unverified'),
    officialSourceUrl: text('official_source_url'),
    officialReferenceNumber: text('official_reference_number'),
    incidentDate: text('incident_date').notNull(),
    submissionHash: text('submission_hash').notNull(),
    canonicalReportId: integer('canonical_report_id'),
    isDuplicate: integer('is_duplicate', { mode: 'boolean' }).notNull().default(false),
    isDeleted: integer('is_deleted', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_reports_demo').on(t.isDemo),
    index('idx_reports_hash').on(t.submissionHash),
    index('idx_reports_status').on(t.neutralStatus),
    index('idx_reports_category').on(t.category),
  ],
);

export const reportedIdentifiers = sqliteTable(
  'reported_identifiers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    reportId: integer('report_id')
      .notNull()
      .references(() => scamReports.id, { onDelete: 'cascade' }),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    type: text('type').notNull(), // phone | email | url | domain | upi | social
    rawValue: text('raw_value').notNull(),
    normalizedValue: text('normalized_value').notNull(),
    maskedDisplayValue: text('masked_display_value').notNull(),
  },
  (t) => [
    index('idx_identifiers_normalized').on(t.normalizedValue),
    index('idx_identifiers_demo_norm').on(t.isDemo, t.normalizedValue),
    index('idx_identifiers_report').on(t.reportId),
  ],
);

export const evidence = sqliteTable('evidence', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  reportId: integer('report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  uploaderId: integer('uploader_id')
    .notNull()
    .references(() => users.id),
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storageKey: text('storage_key').notNull(),
  sha256Hash: text('sha256_hash').notNull(),
  reviewStatus: text('review_status').notNull().default('Pending Review'),
  createdAt: text('created_at').notNull(),
});

export const incidentMatches = sqliteTable('incident_matches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  sourceReportId: integer('source_report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  matchedReportId: integer('matched_report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  matchType: text('match_type').notNull(), // exact_duplicate | shared_identifier | text_similarity
  similarityScore: real('similarity_score').notNull().default(0),
  sharedIdentifierCount: integer('shared_identifier_count').notNull().default(0),
  note: text('note').notNull(),
  reviewedByUserId: integer('reviewed_by_user_id'),
  createdAt: text('created_at').notNull(),
});

export const threatIntelligenceChecks = sqliteTable(
  'threat_intelligence_checks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    requestedByUserId: integer('requested_by_user_id'),
    normalizedUrl: text('normalized_url').notNull(),
    provider: text('provider').notNull(), // virustotal | google_safe_browsing
    status: text('status').notNull(), // unavailable | error | no_matches | threat_match
    summary: text('summary').notNull(),
    indicatorsJson: text('indicators_json').notNull().default('[]'),
    caveat: text('caveat').notNull(),
    userConsentedAt: text('user_consented_at'),
    checkedAt: text('checked_at').notNull(),
  },
  (t) => [index('idx_threat_intel_url').on(t.normalizedUrl)],
);

export const officialComplaintReferences = sqliteTable('official_complaint_references', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id),
  reportId: integer('report_id'),
  portalName: text('portal_name').notNull(),
  referenceNumber: text('reference_number').notNull(),
  status: text('status').notNull().default('manually_submitted'),
  notes: text('notes').notNull().default(''),
  updatedAt: text('updated_at').notNull(),
});

export const reportDisputes = sqliteTable('report_disputes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  reportId: integer('report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('Open'), // Open | Resolved | Dismissed
  createdAt: text('created_at').notNull(),
});

export const moderationActions = sqliteTable('moderation_actions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  reportId: integer('report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  moderatorId: integer('moderator_id')
    .notNull()
    .references(() => users.id),
  actionType: text('action_type').notNull(),
  previousStatus: text('previous_status'),
  newStatus: text('new_status'),
  rationale: text('rationale').notNull(),
  createdAt: text('created_at').notNull(),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  actorUserId: integer('actor_user_id'),
  actorEmail: text('actor_email'),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id'),
  outcome: text('outcome').notNull(), // allowed | denied | error
  details: text('details').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

export const scamAnalyses = sqliteTable('scam_analyses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').references(() => users.id),
  channel: text('channel').notNull(),
  inputExcerpt: text('input_excerpt').notNull(),
  detectionSource: text('detection_source').notNull(), // ai | rule_based_fallback
  modelUsed: text('model_used').notNull(),
  riskLevel: text('risk_level').notNull(),
  scamCategory: text('scam_category').notNull(),
  resultJson: text('result_json').notNull(),
  createdAt: text('created_at').notNull(),
});

export const savedReports = sqliteTable(
  'saved_reports',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reportId: integer('report_id')
      .notNull()
      .references(() => scamReports.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('idx_saved_user_report').on(t.userId, t.reportId)],
);

export const searchHistory = sqliteTable('search_history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  query: text('query').notNull(),
  normalizedQuery: text('normalized_query').notNull(),
  scope: text('scope').notNull().default('live'),
  resultCount: integer('result_count').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const incidentProgress = sqliteTable(
  'incident_progress',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scenarioId: text('scenario_id').notNull(),
    stepId: text('step_id').notNull(),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('idx_progress_user_step').on(t.userId, t.scenarioId, t.stepId)],
);

export const adminDuplicateAlerts = sqliteTable('admin_duplicate_alerts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  sourceReportId: integer('source_report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  matchedReportId: integer('matched_report_id')
    .notNull()
    .references(() => scamReports.id, { onDelete: 'cascade' }),
  matchType: text('match_type').notNull(),
  similarityScore: real('similarity_score').notNull().default(0),
  maskedIdentifiersJson: text('masked_identifiers_json').notNull().default('[]'),
  recipientEmail: text('recipient_email').notNull(),
  emailStatus: text('email_status').notNull().default('unavailable'), // sent | unavailable | error
  emailNote: text('email_note').notNull().default(''),
  adminDecision: text('admin_decision').notNull().default('pending'), // pending | safe | scam | uncertain
  adminFeedback: text('admin_feedback'),
  reviewedByUserId: integer('reviewed_by_user_id'),
  reviewedAt: text('reviewed_at'),
  createdAt: text('created_at').notNull(),
});
