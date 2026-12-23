import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  incidentMatches,
  reportedIdentifiers,
  scamReports,
  threatIntelligenceChecks,
  users,
} from './schema.ts';
import {
  computeSubmissionHash,
  computeTextSimilarity,
  maskIdentifierForPublic,
  normalizeIdentifier,
} from '../lib/normalize.ts';
import type { IdentifierType } from '../../src/shared/types.ts';

const DEMO_SYSTEM_EMAIL = 'demo-sandbox@scamshield.invalid';

/**
 * Seeds the strictly isolated FICTIONAL Demo Environment (`isDemo = true`).
 * Never inserts into Live Workspace (`isDemo = false`).
 * Idempotent: skips if demo reports already exist.
 */
export function ensureDemoDatasetSeeded(): void {
  const existing = db
    .select({ id: scamReports.id })
    .from(scamReports)
    .where(eq(scamReports.isDemo, true))
    .limit(1)
    .all();

  if (existing.length === 0) {

  // Create a non-loginable synthetic owner for fictional demo entries
  let demoUser = db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, DEMO_SYSTEM_EMAIL))
    .get();

  if (!demoUser) {
    const unloginableHash = `disabled:${crypto.randomBytes(32).toString('hex')}`;
    const inserted = db
      .insert(users)
      .values({
        email: DEMO_SYSTEM_EMAIL,
        displayName: 'Fictional Demo Dataset',
        passwordHash: unloginableHash,
        role: 'user',
        externalScanConsent: false,
        createdAt: '2026-12-01T09:00:00.000Z',
      })
      .returning({ id: users.id })
      .get();
    demoUser = inserted;
  }

  const seedReports: Array<{
    title: string;
    category: string;
    channel: string;
    description: string;
    neutralStatus: string;
    incidentDate: string;
    createdAt: string;
    isDuplicate?: boolean;
    canonicalIndex?: number;
    identifiers: Array<{ type: IdentifierType; raw: string }>;
  }> = [
    {
      title: '[Fictional Demo] Remote Data Analytics Internship Fee Request',
      category: 'Fake Job / Internship',
      channel: 'whatsapp',
      description:
        'FICTIONAL SAMPLE: A message claiming to represent ExampleTech Talent asked the applicant to pay a refundable INR 1,499 onboarding and certificate verification fee within two hours via UPI to secure a remote internship slot.',
      neutralStatus: 'Multiple Reports Received',
      incidentDate: '2026-12-10',
      createdAt: '2026-12-10T10:15:00.000Z',
      identifiers: [
        { type: 'phone', raw: '+91 90000 00101' },
        { type: 'upi', raw: 'demo.onboarding@exampleupi' },
        { type: 'email', raw: 'hr.careers@example-internships.test' },
        { type: 'url', raw: 'https://example-internships.test/apply/onboarding-fee' },
      ],
    },
    {
      title: '[Fictional Demo] Follow-up Report: Paid Internship Registration Link',
      category: 'Fake Job / Internship',
      channel: 'email',
      description:
        'FICTIONAL SAMPLE: Second independent student reported receiving an offer letter PDF requesting an INR 1,499 laptop security deposit paid to the same fictional UPI handle before joining orientation.',
      neutralStatus: 'Multiple Reports Received',
      incidentDate: '2026-12-12',
      createdAt: '2026-12-12T14:20:00.000Z',
      identifiers: [
        { type: 'upi', raw: 'demo.onboarding@exampleupi' },
        { type: 'domain', raw: 'example-internships.test' },
        { type: 'social', raw: '@example_hr_desk' },
      ],
    },
    {
      title: '[Fictional Demo] Marketplace Refund UPI Collect Request',
      category: 'UPI / Payment Request',
      channel: 'upi',
      description:
        'FICTIONAL SAMPLE: Caller posing as a used-furniture buyer sent a UPI collect request claiming the seller had to enter their UPI PIN to receive an advance refund payment.',
      neutralStatus: 'Under Review',
      incidentDate: '2026-12-14',
      createdAt: '2026-12-14T16:45:00.000Z',
      identifiers: [
        { type: 'phone', raw: '+91 90000 00101' },
        { type: 'upi', raw: 'demo.refunddesk@exampleupi' },
      ],
    },
    {
      title: '[Fictional Demo] Urgent Bank KYC Suspension SMS Alert',
      category: 'Bank Impersonation',
      channel: 'sms',
      description:
        'FICTIONAL SAMPLE: Text message claimed a fictional bank account would be frozen by midnight unless KYC details and an OTP were submitted through a lookalike web portal link.',
      neutralStatus: 'Multiple Reports Received',
      incidentDate: '2026-12-16',
      createdAt: '2026-12-16T08:30:00.000Z',
      identifiers: [
        { type: 'phone', raw: '+91 90000 00202' },
        { type: 'url', raw: 'https://kyc-update.example-bank.test/verify' },
        { type: 'domain', raw: 'example-bank.test' },
      ],
    },
    {
      title: '[Fictional Demo] Urgent Bank KYC Suspension SMS Alert',
      category: 'Bank Impersonation',
      channel: 'sms',
      description:
        'FICTIONAL SAMPLE: Text message claimed a fictional bank account would be frozen by midnight unless KYC details and an OTP were submitted through a lookalike web portal link.',
      neutralStatus: 'Unverified',
      incidentDate: '2026-12-16',
      createdAt: '2026-12-16T11:05:00.000Z',
      isDuplicate: true,
      canonicalIndex: 3,
      identifiers: [
        { type: 'phone', raw: '+91 90000 00202' },
        { type: 'url', raw: 'https://kyc-update.example-bank.test/verify' },
        { type: 'domain', raw: 'example-bank.test' },
      ],
    },
  ];

  const insertedIds: number[] = [];

  for (const r of seedReports) {
    const normalizedIds = r.identifiers.map((i) => ({
      type: i.type,
      rawValue: i.raw,
      normalizedValue: normalizeIdentifier(i.type, i.raw),
    }));
    const hash = computeSubmissionHash(r.category, r.description, normalizedIds);
    const canonicalId = typeof r.canonicalIndex === 'number' ? insertedIds[r.canonicalIndex] : null;

    const inserted = db
      .insert(scamReports)
      .values({
        isDemo: true,
        reporterId: demoUser.id,
        category: r.category,
        channel: r.channel,
        title: r.title,
        description: r.description,
        neutralStatus: r.neutralStatus,
        incidentDate: r.incidentDate,
        submissionHash: hash,
        canonicalReportId: canonicalId,
        isDuplicate: Boolean(r.isDuplicate),
        isDeleted: false,
        createdAt: r.createdAt,
      })
      .returning({ id: scamReports.id })
      .get();

    insertedIds.push(inserted.id);

    for (const idItem of normalizedIds) {
      db.insert(reportedIdentifiers)
        .values({
          reportId: inserted.id,
          isDemo: true,
          type: idItem.type,
          rawValue: idItem.rawValue,
          normalizedValue: idItem.normalizedValue,
          maskedDisplayValue: maskIdentifierForPublic(idItem.type, idItem.normalizedValue),
        })
        .run();
    }
  }

  // Record explicit demo incident matches so duplicate & shared-identifier logic is visible
  const simInternship = computeTextSimilarity(seedReports[0].description, seedReports[1].description);
  db.insert(incidentMatches)
    .values([
      {
        isDemo: true,
        sourceReportId: insertedIds[1],
        matchedReportId: insertedIds[0],
        matchType: 'shared_identifier',
        similarityScore: simInternship,
        sharedIdentifierCount: 1,
        note: 'Fictional demo link: shares normalized UPI handle. Text similarity is supporting evidence only.',
        createdAt: '2026-12-12T14:20:01.000Z',
      },
      {
        isDemo: true,
        sourceReportId: insertedIds[2],
        matchedReportId: insertedIds[0],
        matchType: 'shared_identifier',
        similarityScore: computeTextSimilarity(seedReports[2].description, seedReports[0].description),
        sharedIdentifierCount: 1,
        note: 'Fictional demo link: shares normalized phone number across two distinct categories.',
        createdAt: '2026-12-14T16:45:01.000Z',
      },
      {
        isDemo: true,
        sourceReportId: insertedIds[4],
        matchedReportId: insertedIds[3],
        matchType: 'exact_duplicate',
        similarityScore: 1,
        sharedIdentifierCount: 3,
        note: 'Fictional demo exact duplicate submission — excluded from independent report count.',
        createdAt: '2026-12-16T11:05:01.000Z',
      },
    ])
    .run();

  // Sample threat-intelligence statuses illustrating honest unavailable/no-match distinction
  db.insert(threatIntelligenceChecks)
    .values([
      {
        isDemo: true,
        normalizedUrl: 'https://kyc-update.example-bank.test/verify',
        provider: 'virustotal',
        status: 'unavailable',
        summary: '[Fictional Demo Example] VirusTotal API credentials are not configured in this environment.',
        indicatorsJson: JSON.stringify([]),
        caveat: 'Unavailable does NOT mean safe. Always avoid opening unverified banking links.',
        checkedAt: '2026-12-16T08:35:00.000Z',
      },
      {
        isDemo: true,
        normalizedUrl: 'https://example-internships.test/apply/onboarding-fee',
        provider: 'google_safe_browsing',
        status: 'unavailable',
        summary: '[Fictional Demo Example] Google Safe Browsing API key is not configured.',
        indicatorsJson: JSON.stringify([]),
        caveat: 'Missing external threat-intelligence results never prove a URL is safe.',
        checkedAt: '2026-12-10T10:20:00.000Z',
      },
    ])
    .run();
  }

  // Additional fictional reports inserted idempotently (safe on existing DBs)
  const extraReports: Array<{
    title: string;
    category: string;
    channel: string;
    description: string;
    neutralStatus: string;
    incidentDate: string;
    createdAt: string;
    isDuplicate?: boolean;
    identifiers: Array<{ type: IdentifierType; raw: string }>;
  }> = [
    {
      title: '[Fictional Demo] Courier Customs Hold Phishing SMS',
      category: 'Phishing Link',
      channel: 'sms',
      description:
        'FICTIONAL SAMPLE: SMS warned that an unpaid parcel fee would return a package to sender unless paid within 4 hours via a shortened link impersonating a courier service.',
      neutralStatus: 'Evidence Supported',
      incidentDate: '2026-12-18',
      createdAt: '2026-12-18T09:40:00.000Z',
      identifiers: [
        { type: 'url', raw: 'https://track-parcel.example-ship.test/fee' },
        { type: 'domain', raw: 'example-ship.test' },
        { type: 'phone', raw: '+91 90000 00303' },
      ],
    },
    {
      title: '[Fictional Demo] Courier Customs Hold Phishing SMS',
      category: 'Phishing Link',
      channel: 'sms',
      description:
        'FICTIONAL SAMPLE: SMS warned that an unpaid parcel fee would return a package to sender unless paid within 4 hours via a shortened link impersonating a courier service.',
      neutralStatus: 'Unverified',
      incidentDate: '2026-12-18',
      createdAt: '2026-12-18T12:10:00.000Z',
      isDuplicate: true,
      identifiers: [
        { type: 'url', raw: 'https://track-parcel.example-ship.test/fee' },
        { type: 'domain', raw: 'example-ship.test' },
        { type: 'phone', raw: '+91 90000 00303' },
      ],
    },
    {
      title: '[Fictional Demo] Guaranteed Daily Return Telegram Group',
      category: 'Investment / Crypto Lure',
      channel: 'whatsapp',
      description:
        'FICTIONAL SAMPLE: Unknown contact invited members to a fictional trading group claiming guaranteed 18% weekly returns and requested an initial transfer via UPI.',
      neutralStatus: 'Under Review',
      incidentDate: '2026-12-19',
      createdAt: '2026-12-19T15:00:00.000Z',
      identifiers: [
        { type: 'social', raw: '@example_alpha_signals' },
        { type: 'upi', raw: 'demo.investdesk@exampleupi' },
        { type: 'url', raw: 'https://example-ship.test/join-bonus' },
      ],
    },
    {
      title: '[Fictional Demo] Online Store Billing Confusion (Disputed)',
      category: 'Other Suspicious Activity',
      channel: 'email',
      description:
        'FICTIONAL SAMPLE: Customer flagged an unfamiliar merchant descriptor before checking family card statements. Marked Disputed after follow-up review request.',
      neutralStatus: 'Disputed',
      incidentDate: '2026-12-21',
      createdAt: '2026-12-21T11:30:00.000Z',
      identifiers: [
        { type: 'email', raw: 'billing@example-store.test' },
        { type: 'domain', raw: 'example-store.test' },
      ],
    },
  ];

  // Ensure demoUser exists even when base seed already ran
  const baseDemoUser = db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, DEMO_SYSTEM_EMAIL))
    .get();
  if (!baseDemoUser) return;

  const existingExtraRows = db
    .select({ id: scamReports.id, title: scamReports.title, isDuplicate: scamReports.isDuplicate, submissionHash: scamReports.submissionHash })
    .from(scamReports)
    .where(eq(scamReports.isDemo, true))
    .all();

  const existingHashes = new Set(existingExtraRows.map((r) => `${r.submissionHash}:${r.isDuplicate ? 1 : 0}`));
  const canonicalByHash = new Map<string, number>();
  for (const r of existingExtraRows) {
    if (!r.isDuplicate) canonicalByHash.set(r.submissionHash, r.id);
  }

  for (const r of extraReports) {
    const normalizedIds = r.identifiers.map((i) => ({
      type: i.type,
      rawValue: i.raw,
      normalizedValue: normalizeIdentifier(i.type, i.raw),
    }));
    const hash = computeSubmissionHash(r.category, r.description, normalizedIds);
    const dedupeKey = `${hash}:${r.isDuplicate ? 1 : 0}`;
    if (existingHashes.has(dedupeKey)) continue;

    const canonicalId = r.isDuplicate ? canonicalByHash.get(hash) ?? null : null;
    const inserted = db
      .insert(scamReports)
      .values({
        isDemo: true,
        reporterId: baseDemoUser.id,
        category: r.category,
        channel: r.channel,
        title: r.title,
        description: r.description,
        neutralStatus: r.neutralStatus,
        incidentDate: r.incidentDate,
        submissionHash: hash,
        canonicalReportId: canonicalId,
        isDuplicate: Boolean(r.isDuplicate),
        isDeleted: false,
        createdAt: r.createdAt,
      })
      .returning({ id: scamReports.id })
      .get();

    existingHashes.add(dedupeKey);
    if (!r.isDuplicate) canonicalByHash.set(hash, inserted.id);

    for (const idItem of normalizedIds) {
      db.insert(reportedIdentifiers)
        .values({
          reportId: inserted.id,
          isDemo: true,
          type: idItem.type,
          rawValue: idItem.rawValue,
          normalizedValue: idItem.normalizedValue,
          maskedDisplayValue: maskIdentifierForPublic(idItem.type, idItem.normalizedValue),
        })
        .run();
    }

    if (r.isDuplicate && canonicalId) {
      db.insert(incidentMatches)
        .values({
          isDemo: true,
          sourceReportId: inserted.id,
          matchedReportId: canonicalId,
          matchType: 'exact_duplicate',
          similarityScore: 1,
          sharedIdentifierCount: normalizedIds.length,
          note: 'Fictional demo exact duplicate submission — excluded from independent report count.',
          createdAt: r.createdAt,
        })
        .run();
    }
  }
}
