import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminDuplicateAlerts,
  evidence,
  incidentMatches,
  reportDisputes,
  reportedIdentifiers,
  savedReports,
  scamReports,
  threatIntelligenceChecks,
  users,
} from '../db/schema.ts';
import {
  getAdminAlertRecipients,
  sendDuplicateAdminAlertEmail,
} from './mailer.ts';
import {
  computeSubmissionHash,
  computeTextSimilarity,
  detectIdentifierType,
  maskIdentifierForPublic,
  normalizeIdentifier,
} from '../lib/normalize.ts';
import type {
  AdminDuplicateAlertDTO,
  DashboardStats,
  DatasetScope,
  GraphEdge,
  GraphNode,
  IdentifierSearchResult,
  IdentifierType,
  IncidentMatchDTO,
  NetworkGraphData,
  NeutralReportStatus,
  ReportIdentifierDTO,
  ScamCategory,
  ScamReportDTO,
  SubmissionChannel,
  ThreatIntelCheckResult,
} from '../../src/shared/types.ts';

export function parseScope(raw: unknown): DatasetScope {
  return String(raw || '').toLowerCase() === 'demo' ? 'demo' : 'live';
}

export function isPrivilegedRole(role?: string): boolean {
  return role === 'moderator' || role === 'admin';
}

export function hydrateReport(
  reportRow: typeof scamReports.$inferSelect,
  viewer?: { id: number; role: string } | null,
  includeDetails = false,
): ScamReportDTO {
  const canSeeRaw = Boolean(viewer && (viewer.id === reportRow.reporterId || isPrivilegedRole(viewer.role)));

  const idRows = db
    .select()
    .from(reportedIdentifiers)
    .where(eq(reportedIdentifiers.reportId, reportRow.id))
    .all();

  const identifiers: ReportIdentifierDTO[] = idRows.map((r) => ({
    id: r.id,
    type: r.type as IdentifierType,
    normalizedValue: canSeeRaw ? r.normalizedValue : r.maskedDisplayValue,
    maskedDisplayValue: r.maskedDisplayValue,
    ...(canSeeRaw ? { rawValue: r.rawValue } : {}),
  }));

  const evRows = db
    .select({
      id: evidence.id,
      reportId: evidence.reportId,
      originalFilename: evidence.originalFilename,
      mimeType: evidence.mimeType,
      sizeBytes: evidence.sizeBytes,
      sha256Hash: evidence.sha256Hash,
      reviewStatus: evidence.reviewStatus,
      createdAt: evidence.createdAt,
    })
    .from(evidence)
    .where(eq(evidence.reportId, reportRow.id))
    .all();

  const disputeRows = db
    .select({ id: reportDisputes.id })
    .from(reportDisputes)
    .where(and(eq(reportDisputes.reportId, reportRow.id), eq(reportDisputes.status, 'Open')))
    .all();

  let isSaved = false;
  if (viewer) {
    const saved = db
      .select({ id: savedReports.id })
      .from(savedReports)
      .where(and(eq(savedReports.userId, viewer.id), eq(savedReports.reportId, reportRow.id)))
      .get();
    isSaved = Boolean(saved);
  }

  let matches: IncidentMatchDTO[] | undefined;
  if (includeDetails) {
    const matchRows = db
      .select()
      .from(incidentMatches)
      .where(eq(incidentMatches.sourceReportId, reportRow.id))
      .all();

    matches = matchRows.map((m) => {
      const target = db
        .select({ title: scamReports.title })
        .from(scamReports)
        .where(eq(scamReports.id, m.matchedReportId))
        .get();
      return {
        id: m.id,
        sourceReportId: m.sourceReportId,
        matchedReportId: m.matchedReportId,
        matchedReportTitle: target?.title,
        matchType: m.matchType as IncidentMatchDTO['matchType'],
        similarityScore: m.similarityScore,
        sharedIdentifierCount: m.sharedIdentifierCount,
        note: m.note,
        createdAt: m.createdAt,
      };
    });
  }

  // Never publish private reporter email/name publicly; show anonymous label unless demo or privileged
  const reporterLabel = reportRow.isDemo
    ? 'Fictional Demo Sample'
    : viewer && (viewer.id === reportRow.reporterId || isPrivilegedRole(viewer.role))
      ? db.select({ email: users.email }).from(users).where(eq(users.id, reportRow.reporterId)).get()?.email || 'Reporter'
      : 'Community member';

  return {
    id: reportRow.id,
    isDemo: reportRow.isDemo,
    reporterId: reportRow.reporterId,
    reporterLabel,
    category: reportRow.category as ScamCategory,
    channel: reportRow.channel as SubmissionChannel,
    title: reportRow.title,
    description: reportRow.description,
    neutralStatus: reportRow.neutralStatus as NeutralReportStatus,
    officialSourceUrl: reportRow.officialSourceUrl,
    officialReferenceNumber: canSeeRaw ? reportRow.officialReferenceNumber : null,
    incidentDate: reportRow.incidentDate,
    isDuplicate: reportRow.isDuplicate,
    canonicalReportId: reportRow.canonicalReportId,
    isDeleted: reportRow.isDeleted,
    createdAt: reportRow.createdAt,
    identifiers,
    evidenceCount: evRows.length,
    ...(includeDetails && canSeeRaw ? { evidence: evRows } : {}),
    ...(includeDetails ? { matches } : {}),
    isSaved,
    disputeCount: disputeRows.length,
  };
}

export interface CreateReportInput {
  reporterId: number;
  category: ScamCategory;
  channel: SubmissionChannel;
  title: string;
  description: string;
  incidentDate: string;
  officialReferenceNumber?: string | null;
  identifiers: Array<{ type: IdentifierType; rawValue: string }>;
  isDemo?: boolean;
}

/**
 * Inserts a new report into the database, normalizes all identifiers,
 * runs exact-duplicate hash detection + shared-identifier linking +
 * supporting text similarity scoring, and distinguishes independent
 * incidents from repeat/duplicate submissions.
 */
export function createCommunityReport(input: CreateReportInput): {
  report: ScamReportDTO;
  classification: 'independent' | 'exact_duplicate' | 'related_independent';
  matchesFound: IncidentMatchDTO[];
} {
  const isDemo = Boolean(input.isDemo);
  const now = new Date().toISOString();

  // Deduplicate & normalize submitted identifiers
  const seenKey = new Set<string>();
  const normalizedIds: Array<{
    type: IdentifierType;
    rawValue: string;
    normalizedValue: string;
    maskedDisplayValue: string;
  }> = [];

  for (const item of input.identifiers) {
    const rawValue = item.rawValue.trim();
    if (!rawValue) continue;
    const normalizedValue = normalizeIdentifier(item.type, rawValue);
    if (!normalizedValue) continue;
    const key = `${item.type}:${normalizedValue}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    normalizedIds.push({
      type: item.type,
      rawValue,
      normalizedValue,
      maskedDisplayValue: maskIdentifierForPublic(item.type, normalizedValue),
    });
  }

  const submissionHash = computeSubmissionHash(input.category, input.description, normalizedIds);

  // Check exact duplicate ONLY inside the same scope (live vs demo) and non-deleted
  const exactMatch = db
    .select()
    .from(scamReports)
    .where(
      and(
        eq(scamReports.isDemo, isDemo),
        eq(scamReports.isDeleted, false),
        eq(scamReports.submissionHash, submissionHash),
      ),
    )
    .orderBy(scamReports.id)
    .get();

  let isDuplicate = false;
  let canonicalReportId: number | null = null;
  let classification: 'independent' | 'exact_duplicate' | 'related_independent' = 'independent';

  if (exactMatch) {
    isDuplicate = true;
    canonicalReportId = exactMatch.canonicalReportId ?? exactMatch.id;
    classification = 'exact_duplicate';
  }

  // Insert the report record (always neutral status initially)
  const inserted = db
    .insert(scamReports)
    .values({
      isDemo,
      reporterId: input.reporterId,
      category: input.category,
      channel: input.channel,
      title: input.title,
      description: input.description,
      neutralStatus: 'Unverified',
      officialReferenceNumber: input.officialReferenceNumber || null,
      incidentDate: input.incidentDate,
      submissionHash,
      canonicalReportId,
      isDuplicate,
      isDeleted: false,
      createdAt: now,
    })
    .returning()
    .get();

  for (const item of normalizedIds) {
    db.insert(reportedIdentifiers)
      .values({
        reportId: inserted.id,
        isDemo,
        type: item.type,
        rawValue: item.rawValue,
        normalizedValue: item.normalizedValue,
        maskedDisplayValue: item.maskedDisplayValue,
      })
      .run();
  }

  const createdMatches: IncidentMatchDTO[] = [];

  if (exactMatch) {
    const m = db
      .insert(incidentMatches)
      .values({
        isDemo,
        sourceReportId: inserted.id,
        matchedReportId: exactMatch.id,
        matchType: 'exact_duplicate',
        similarityScore: 1,
        sharedIdentifierCount: normalizedIds.length,
        note: 'Exact duplicate submission (matching category, normalized identifiers, and report text). Excluded from independent report count.',
        createdAt: now,
      })
      .returning()
      .get();

    createdMatches.push({
      id: m.id,
      sourceReportId: m.sourceReportId,
      matchedReportId: m.matchedReportId,
      matchedReportTitle: exactMatch.title,
      matchType: 'exact_duplicate',
      similarityScore: 1,
      sharedIdentifierCount: normalizedIds.length,
      note: m.note,
      createdAt: m.createdAt,
    });
  } else {
    // Compare against existing active reports in same scope for shared identifiers and supporting similarity
    const existingReports = db
      .select()
      .from(scamReports)
      .where(and(eq(scamReports.isDemo, isDemo), eq(scamReports.isDeleted, false)))
      .all()
      .filter((r) => r.id !== inserted.id);

    const normSet = new Set(normalizedIds.map((i) => i.normalizedValue));
    const sharedByReport = new Map<number, number>();

    if (normSet.size > 0) {
      const candidateIds = db
        .select()
        .from(reportedIdentifiers)
        .where(
          and(
            eq(reportedIdentifiers.isDemo, isDemo),
            inArray(reportedIdentifiers.normalizedValue, Array.from(normSet)),
          ),
        )
        .all();

      for (const row of candidateIds) {
        if (row.reportId === inserted.id) continue;
        sharedByReport.set(row.reportId, (sharedByReport.get(row.reportId) || 0) + 1);
      }
    }

    const reportById = new Map(existingReports.map((r) => [r.id, r]));

    // Track matches
    let independentSharedHit = false;
    for (const candidate of existingReports) {
      const sharedCount = sharedByReport.get(candidate.id) || 0;
      const similarity = computeTextSimilarity(input.description, candidate.description);

      // Same reporter repeating nearly identical text with shared identifier => duplicate repeat
      const isSameReporterRepeat =
        candidate.reporterId === input.reporterId && sharedCount > 0 && similarity >= 0.72;

      if (isSameReporterRepeat && !isDuplicate) {
        isDuplicate = true;
        canonicalReportId = candidate.canonicalReportId ?? candidate.id;
        classification = 'exact_duplicate';
        db.update(scamReports)
          .set({ isDuplicate: true, canonicalReportId })
          .where(eq(scamReports.id, inserted.id))
          .run();

        const m = db
          .insert(incidentMatches)
          .values({
            isDemo,
            sourceReportId: inserted.id,
            matchedReportId: candidate.id,
            matchType: 'exact_duplicate',
            similarityScore: similarity,
            sharedIdentifierCount: sharedCount,
            note: 'Likely repeated submission by the same reporter (shared identifier + high text overlap). Not counted as an independent report.',
            createdAt: now,
          })
          .returning()
          .get();

        createdMatches.push({
          id: m.id,
          sourceReportId: m.sourceReportId,
          matchedReportId: m.matchedReportId,
          matchedReportTitle: candidate.title,
          matchType: 'exact_duplicate',
          similarityScore: similarity,
          sharedIdentifierCount: sharedCount,
          note: m.note,
          createdAt: m.createdAt,
        });
      } else if (sharedCount > 0) {
        independentSharedHit = true;
        const m = db
          .insert(incidentMatches)
          .values({
            isDemo,
            sourceReportId: inserted.id,
            matchedReportId: candidate.id,
            matchType: 'shared_identifier',
            similarityScore: similarity,
            sharedIdentifierCount: sharedCount,
            note: `Shares ${sharedCount} normalized identifier(s). Text similarity (${Math.round(similarity * 100)}%) is supporting evidence only, not proof.`,
            createdAt: now,
          })
          .returning()
          .get();

        createdMatches.push({
          id: m.id,
          sourceReportId: m.sourceReportId,
          matchedReportId: m.matchedReportId,
          matchedReportTitle: candidate.title,
          matchType: 'shared_identifier',
          similarityScore: similarity,
          sharedIdentifierCount: sharedCount,
          note: m.note,
          createdAt: m.createdAt,
        });

        // Upgrade neutral status to 'Multiple Reports Received' when independent reports share an identifier
        if (!candidate.isDuplicate && candidate.reporterId !== input.reporterId) {
          if (candidate.neutralStatus === 'Unverified') {
            db.update(scamReports)
              .set({ neutralStatus: 'Multiple Reports Received' })
              .where(eq(scamReports.id, candidate.id))
              .run();
          }
        }
      } else if (similarity >= 0.45) {
        const m = db
          .insert(incidentMatches)
          .values({
            isDemo,
            sourceReportId: inserted.id,
            matchedReportId: candidate.id,
            matchType: 'text_similarity',
            similarityScore: similarity,
            sharedIdentifierCount: 0,
            note: `Similar wording detected (${Math.round(similarity * 100)}% token overlap). Supporting evidence only — not proof of same actor or duplicate.`,
            createdAt: now,
          })
          .returning()
          .get();

        createdMatches.push({
          id: m.id,
          sourceReportId: m.sourceReportId,
          matchedReportId: m.matchedReportId,
          matchedReportTitle: reportById.get(candidate.id)?.title,
          matchType: 'text_similarity',
          similarityScore: similarity,
          sharedIdentifierCount: 0,
          note: m.note,
          createdAt: m.createdAt,
        });
      }
    }

    if (!isDuplicate && independentSharedHit) {
      classification = 'related_independent';
      // Only mark Multiple Reports Received if at least one match is from a DIFFERENT reporter
      const hasOtherReporter = createdMatches.some((m) => {
        if (m.matchType !== 'shared_identifier') return false;
        const matched = reportById.get(m.matchedReportId);
        return matched && matched.reporterId !== input.reporterId && !matched.isDuplicate;
      });
      if (hasOtherReporter) {
        db.update(scamReports)
          .set({ neutralStatus: 'Multiple Reports Received' })
          .where(eq(scamReports.id, inserted.id))
          .run();
      }
    }
  }

  const fresh = db.select().from(scamReports).where(eq(scamReports.id, inserted.id)).get()!;
  return {
    report: hydrateReport(fresh, { id: input.reporterId, role: 'user' }, true),
    classification,
    matchesFound: createdMatches,
  };
}

export function searchCommunityIntelligence(
  rawQuery: string,
  scope: DatasetScope,
  viewer?: { id: number; role: string } | null,
): IdentifierSearchResult {
  const isDemo = scope === 'demo';
  const query = rawQuery.trim();
  const detectedType = detectIdentifierType(query);
  const normalizedQuery =
    detectedType === 'unknown' ? query.toLowerCase() : normalizeIdentifier(detectedType, query);

  const matchingIdentifierRows = query
    ? db
        .select()
        .from(reportedIdentifiers)
        .where(eq(reportedIdentifiers.isDemo, isDemo))
        .all()
        .filter((row) => {
          const norm = row.normalizedValue.toLowerCase();
          const rawLower = row.rawValue.toLowerCase();
          const qLower = normalizedQuery.toLowerCase();
          if (detectedType !== 'unknown') {
            return norm === qLower || norm.includes(qLower);
          }
          return norm.includes(qLower) || rawLower.includes(qLower);
        })
    : [];

  const reportIds = new Set<number>(matchingIdentifierRows.map((r) => r.reportId));

  // If generic keyword search, also match titles/categories/descriptions safely
  if (query && detectedType === 'unknown') {
    const textMatches = db
      .select()
      .from(scamReports)
      .where(and(eq(scamReports.isDemo, isDemo), eq(scamReports.isDeleted, false)))
      .all()
      .filter(
        (r) =>
          r.title.toLowerCase().includes(normalizedQuery) ||
          r.category.toLowerCase().includes(normalizedQuery) ||
          r.description.toLowerCase().includes(normalizedQuery),
      );
    for (const r of textMatches) reportIds.add(r.id);
  }

  const matchedReports =
    reportIds.size > 0
      ? db
          .select()
          .from(scamReports)
          .where(
            and(
              eq(scamReports.isDemo, isDemo),
              eq(scamReports.isDeleted, false),
              inArray(scamReports.id, Array.from(reportIds)),
            ),
          )
          .orderBy(desc(scamReports.createdAt))
          .all()
      : [];

  const totalSubmissionCount = matchedReports.length;
  const independentReportCount = matchedReports.filter((r) => !r.isDuplicate).length;
  const duplicateSubmissionCount = totalSubmissionCount - independentReportCount;

  const catCounts = new Map<string, number>();
  const statusCounts = new Map<string, number>();
  let earliest: string | null = null;
  let latest: string | null = null;
  let evidenceBackedCount = 0;

  const hydrated = matchedReports.map((r) => {
    catCounts.set(r.category, (catCounts.get(r.category) || 0) + 1);
    statusCounts.set(r.neutralStatus, (statusCounts.get(r.neutralStatus) || 0) + 1);
    if (!earliest || r.incidentDate < earliest) earliest = r.incidentDate;
    if (!latest || r.incidentDate > latest) latest = r.incidentDate;
    const h = hydrateReport(r, viewer, false);
    if (h.evidenceCount > 0) evidenceBackedCount++;
    return h;
  });

  // Lookup cached threat intelligence checks ONLY for same scope and URL-like query
  const tiRows =
    detectedType === 'url' || detectedType === 'domain'
      ? db
          .select()
          .from(threatIntelligenceChecks)
          .where(eq(threatIntelligenceChecks.isDemo, isDemo))
          .orderBy(desc(threatIntelligenceChecks.checkedAt))
          .all()
          .filter((t) => t.normalizedUrl.toLowerCase().includes(normalizedQuery.toLowerCase()))
      : [];

  const threatIntelChecks: ThreatIntelCheckResult[] = tiRows.map((t) => ({
    id: t.id,
    provider: t.provider as ThreatIntelCheckResult['provider'],
    normalizedUrl: t.normalizedUrl,
    status: t.status as ThreatIntelCheckResult['status'],
    summary: t.summary,
    indicators: safeJsonArray(t.indicatorsJson),
    checkedAt: t.checkedAt,
    caveat: t.caveat,
    isDemo: t.isDemo,
  }));

  const confidenceNote =
    independentReportCount === 0
      ? 'No matching community reports were found in this environment. Absence of reports does NOT prove an identifier is safe.'
      : independentReportCount === 1
        ? 'Single uncorroborated report available. Treat as a caution signal, not proof of wrongdoing.'
        : `${independentReportCount} independent report(s) found (${totalSubmissionCount} total submissions including ${duplicateSubmissionCount} duplicate/repeat submission(s)). Multiple reports warrant extra verification, not automatic accusation.`;

  const limitations = [
    'Community reports reflect user-submitted allegations and are NOT judicial or police determinations.',
    'Personal identifiers are partially masked in public search results to protect privacy.',
    'External threat-intelligence checks are strictly separate from community submissions and require consent.',
  ];
  if (isDemo) {
    limitations.unshift('DEMO ENVIRONMENT: Results below are fictional sample records for demonstration only.');
  }

  return {
    query,
    normalizedQuery,
    detectedType,
    scope,
    hasReports: matchedReports.length > 0,
    independentReportCount,
    totalSubmissionCount,
    duplicateSubmissionCount,
    categories: Array.from(catCounts.entries()).map(([category, count]) => ({ category, count })),
    dateRange: { earliest, latest },
    statuses: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    evidenceBackedCount,
    reports: hydrated,
    threatIntelChecks,
    confidenceNote,
    limitations,
  };
}

export function getDashboardStats(scope: DatasetScope, viewer?: { id: number; role: string } | null): DashboardStats {
  const isDemo = scope === 'demo';
  const reports = db
    .select()
    .from(scamReports)
    .where(and(eq(scamReports.isDemo, isDemo), eq(scamReports.isDeleted, false)))
    .orderBy(desc(scamReports.createdAt))
    .all();

  const totalSubmissions = reports.length;
  const independentReports = reports.filter((r) => !r.isDuplicate).length;
  const duplicateReports = totalSubmissions - independentReports;
  const disputedReports = reports.filter((r) => r.neutralStatus === 'Disputed').length;
  const underReviewReports = reports.filter((r) => r.neutralStatus === 'Under Review').length;

  const activeReportIds = new Set(reports.map((r) => r.id));

  const idRows = db
    .select({ normalizedValue: reportedIdentifiers.normalizedValue, reportId: reportedIdentifiers.reportId })
    .from(reportedIdentifiers)
    .where(eq(reportedIdentifiers.isDemo, isDemo))
    .all()
    .filter((i) => activeReportIds.has(i.reportId));

  const uniqueIdentifiers = new Set(idRows.map((i) => i.normalizedValue)).size;

  const evRows = db
    .select({ reportId: evidence.reportId })
    .from(evidence)
    .all()
    .filter((e) => activeReportIds.has(e.reportId));

  const tiCount = db
    .select({ id: threatIntelligenceChecks.id })
    .from(threatIntelligenceChecks)
    .where(eq(threatIntelligenceChecks.isDemo, isDemo))
    .all().length;

  const byCategoryMap = new Map<string, number>();
  const byStatusMap = new Map<string, number>();
  const overTimeMap = new Map<string, { independent: number; duplicates: number }>();

  for (const r of reports) {
    byCategoryMap.set(r.category, (byCategoryMap.get(r.category) || 0) + 1);
    byStatusMap.set(r.neutralStatus, (byStatusMap.get(r.neutralStatus) || 0) + 1);
    const day = r.incidentDate.slice(0, 10);
    const slot = overTimeMap.get(day) || { independent: 0, duplicates: 0 };
    if (r.isDuplicate) slot.duplicates += 1;
    else slot.independent += 1;
    overTimeMap.set(day, slot);
  }

  return {
    scope,
    totalSubmissions,
    independentReports,
    duplicateReports,
    uniqueIdentifiers,
    evidenceFiles: evRows.length,
    threatIntelChecksCount: tiCount,
    disputedReports,
    underReviewReports,
    byCategory: Array.from(byCategoryMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    byStatus: Array.from(byStatusMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    overTime: Array.from(overTimeMap.entries())
      .map(([date, counts]) => ({ date, ...counts }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    recentReports: reports.slice(0, 6).map((r) => hydrateReport(r, viewer, false)),
  };
}

export function buildNetworkGraph(scope: DatasetScope, categoryFilter?: string): NetworkGraphData {
  const isDemo = scope === 'demo';
  const reports = db
    .select()
    .from(scamReports)
    .where(and(eq(scamReports.isDemo, isDemo), eq(scamReports.isDeleted, false)))
    .all()
    .filter((r) => !categoryFilter || categoryFilter === 'all' || r.category === categoryFilter);

  const nodeMap = new Map<
    string,
    {
      node: GraphNode;
      reportIds: Set<number>;
      independentIds: Set<number>;
      categories: Set<string>;
      statuses: Set<string>;
    }
  >();

  const edgeMap = new Map<string, { source: string; target: string; reportIds: Set<number> }>();

  const ensureNode = (id: string, label: string, fullMaskedLabel: string, type: GraphNode['type']) => {
    let entry = nodeMap.get(id);
    if (!entry) {
      entry = {
        node: { id, label, fullMaskedLabel, type, reportCount: 0, independentCount: 0 },
        reportIds: new Set(),
        independentIds: new Set(),
        categories: new Set(),
        statuses: new Set(),
      };
      nodeMap.set(id, entry);
    }
    return entry;
  };

  const addEdge = (a: string, b: string, reportId: number) => {
    const [source, target] = a < b ? [a, b] : [b, a];
    const key = `${source}__${target}`;
    let edge = edgeMap.get(key);
    if (!edge) {
      edge = { source, target, reportIds: new Set() };
      edgeMap.set(key, edge);
    }
    edge.reportIds.add(reportId);
  };

  for (const report of reports) {
    const catId = `category:${report.category}`;
    const catNode = ensureNode(catId, report.category, report.category, 'category');
    catNode.reportIds.add(report.id);
    if (!report.isDuplicate) catNode.independentIds.add(report.id);
    catNode.statuses.add(report.neutralStatus);

    const idRows = db
      .select()
      .from(reportedIdentifiers)
      .where(eq(reportedIdentifiers.reportId, report.id))
      .all();

    const reportNodeIds: string[] = [];

    for (const row of idRows) {
      const nodeId = `${row.type}:${row.normalizedValue}`;
      const shortLabel =
        row.maskedDisplayValue.length > 22
          ? `${row.maskedDisplayValue.slice(0, 20)}…`
          : row.maskedDisplayValue;
      const n = ensureNode(nodeId, shortLabel, row.maskedDisplayValue, row.type as IdentifierType);
      n.reportIds.add(report.id);
      if (!report.isDuplicate) n.independentIds.add(report.id);
      n.categories.add(report.category);
      n.statuses.add(report.neutralStatus);
      reportNodeIds.push(nodeId);
      addEdge(nodeId, catId, report.id);
    }

    // Link identifiers appearing in the same report as reported associations
    for (let i = 0; i < reportNodeIds.length; i++) {
      for (let j = i + 1; j < reportNodeIds.length; j++) {
        addEdge(reportNodeIds[i], reportNodeIds[j], report.id);
      }
    }
  }

  const nodes: GraphNode[] = Array.from(nodeMap.values()).map((entry) => ({
    ...entry.node,
    reportCount: entry.reportIds.size,
    independentCount: entry.independentIds.size,
    categories: Array.from(entry.categories),
    neutralStatuses: Array.from(entry.statuses),
  }));

  const edges: GraphEdge[] = Array.from(edgeMap.entries()).map(([id, e]) => ({
    id,
    source: e.source,
    target: e.target,
    weight: e.reportIds.size,
    label: 'Reported association',
    reportIds: Array.from(e.reportIds),
  }));

  return {
    scope,
    nodes,
    edges,
    disclaimer: isDemo
      ? 'Fictional demo graph: edges represent synthetic reported associations for demonstration only.'
      : 'Edges represent reported associations across community submissions — NOT proven criminal or legal relationships.',
  };
}

export async function dispatchDuplicateAdminAlert(params: {
  sourceReport: ScamReportDTO;
  match: IncidentMatchDTO;
}): Promise<AdminDuplicateAlertDTO> {
  const { sourceReport, match } = params;
  const recipientEmail = getAdminAlertRecipients().join(', ') || 'krijutom3@gmail.com';
  const matchedReport = db
    .select({ id: scamReports.id, title: scamReports.title })
    .from(scamReports)
    .where(eq(scamReports.id, match.matchedReportId))
    .get();
  const maskedIdentifiers = sourceReport.identifiers.map((i) => `${i.type}: ${i.maskedDisplayValue}`);
  const now = new Date().toISOString();

  const inserted = db
    .insert(adminDuplicateAlerts)
    .values({
      isDemo: sourceReport.isDemo,
      sourceReportId: sourceReport.id,
      matchedReportId: match.matchedReportId,
      matchType: match.matchType,
      similarityScore: match.similarityScore,
      maskedIdentifiersJson: JSON.stringify(maskedIdentifiers),
      recipientEmail,
      emailStatus: 'unavailable',
      emailNote: 'Pending dispatch.',
      adminDecision: 'pending',
      createdAt: now,
    })
    .returning()
    .get();

  const mailOutcome = await sendDuplicateAdminAlertEmail({
    alertId: inserted.id,
    isDemo: sourceReport.isDemo,
    sourceReportId: sourceReport.id,
    sourceTitle: sourceReport.title,
    matchedReportId: match.matchedReportId,
    matchedTitle: matchedReport?.title || `Report #${match.matchedReportId}`,
    category: sourceReport.category,
    matchType: match.matchType,
    similarityScore: match.similarityScore,
    maskedIdentifiers,
  });

  db.update(adminDuplicateAlerts)
    .set({
      emailStatus: mailOutcome.status,
      emailNote: mailOutcome.note,
    })
    .where(eq(adminDuplicateAlerts.id, inserted.id))
    .run();

  return {
    id: inserted.id,
    isDemo: inserted.isDemo,
    sourceReportId: inserted.sourceReportId,
    sourceReportTitle: sourceReport.title,
    matchedReportId: inserted.matchedReportId,
    matchedReportTitle: matchedReport?.title || `Report #${match.matchedReportId}`,
    matchType: inserted.matchType as AdminDuplicateAlertDTO['matchType'],
    similarityScore: inserted.similarityScore,
    maskedIdentifiers,
    recipientEmail,
    emailStatus: mailOutcome.status,
    emailNote: mailOutcome.note,
    adminDecision: 'pending',
    adminFeedback: null,
    reviewedByEmail: null,
    reviewedAt: null,
    createdAt: now,
  };
}

export function listAdminDuplicateAlerts(): AdminDuplicateAlertDTO[] {
  const rows = db
    .select()
    .from(adminDuplicateAlerts)
    .orderBy(desc(adminDuplicateAlerts.createdAt))
    .limit(60)
    .all();

  return rows.map((row) => {
    const src = db
      .select({ title: scamReports.title })
      .from(scamReports)
      .where(eq(scamReports.id, row.sourceReportId))
      .get();
    const tgt = db
      .select({ title: scamReports.title })
      .from(scamReports)
      .where(eq(scamReports.id, row.matchedReportId))
      .get();
    const reviewer = row.reviewedByUserId
      ? db.select({ email: users.email }).from(users).where(eq(users.id, row.reviewedByUserId)).get()
      : null;

    return {
      id: row.id,
      isDemo: row.isDemo,
      sourceReportId: row.sourceReportId,
      sourceReportTitle: src?.title || `Report #${row.sourceReportId}`,
      matchedReportId: row.matchedReportId,
      matchedReportTitle: tgt?.title || `Report #${row.matchedReportId}`,
      matchType: row.matchType as AdminDuplicateAlertDTO['matchType'],
      similarityScore: row.similarityScore,
      maskedIdentifiers: safeJsonArray(row.maskedIdentifiersJson),
      recipientEmail: row.recipientEmail,
      emailStatus: row.emailStatus as AdminDuplicateAlertDTO['emailStatus'],
      emailNote: row.emailNote,
      adminDecision: row.adminDecision as AdminDuplicateAlertDTO['adminDecision'],
      adminFeedback: row.adminFeedback,
      reviewedByEmail: reviewer?.email ?? null,
      reviewedAt: row.reviewedAt,
      createdAt: row.createdAt,
    };
  });
}

function safeJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
