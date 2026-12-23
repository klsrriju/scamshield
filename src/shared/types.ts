export type UserRole = 'user' | 'moderator' | 'admin';

export type DatasetScope = 'live' | 'demo';

export type IdentifierType = 'phone' | 'email' | 'url' | 'domain' | 'upi' | 'social';

export type NeutralReportStatus =
  | 'Unverified'
  | 'Under Review'
  | 'Multiple Reports Received'
  | 'Evidence Supported'
  | 'Disputed'
  | 'Officially Confirmed';

export type ScamCategory =
  | 'Fake Job / Internship'
  | 'UPI / Payment Request'
  | 'Bank Impersonation'
  | 'Phishing Link'
  | 'OTP / Credentials Theft'
  | 'Identity Impersonation'
  | 'Investment / Crypto Lure'
  | 'Lottery / Prize Claim'
  | 'Other Suspicious Activity';

export type SubmissionChannel =
  | 'sms'
  | 'whatsapp'
  | 'email'
  | 'url'
  | 'phone_call'
  | 'upi'
  | 'job_offer'
  | 'bank_impersonation';

export type RiskLevel = 'low' | 'moderate' | 'high' | 'uncertain';

export type DetectionSource = 'ai' | 'rule_based_fallback';

export type ThreatIntelStatus = 'unavailable' | 'error' | 'no_matches' | 'threat_match';

export type IncidentScenarioId =
  | 'job_internship'
  | 'upi_payment'
  | 'bank_impersonation'
  | 'phishing_link'
  | 'account_compromise'
  | 'personal_info_exposure';

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  role: UserRole;
  externalScanConsent: boolean;
  createdAt: string;
}

export interface ExtractedIdentifier {
  type: IdentifierType;
  value: string;
  normalizedValue: string;
  maskedValue: string;
  context?: string;
}

export interface ScamAnalysisResult {
  id?: number;
  detectionSource: DetectionSource;
  modelUsed: string;
  fallbackReason?: string;
  scamCategory: ScamCategory;
  riskLevel: RiskLevel;
  summary: string;
  suspiciousClaims: string[];
  psychologicalManipulation: string[];
  urgencyAndPaymentPressure: string[];
  confidentialInfoRequests: string[];
  extractedIdentifiers: ExtractedIdentifier[];
  evidenceObserved: string[];
  confidenceLimitations: string[];
  recommendedNextSteps: string[];
  suggestedScenario: IncidentScenarioId;
  createdAt?: string;
}

export interface ReportIdentifierDTO {
  id: number;
  type: IdentifierType;
  normalizedValue: string;
  maskedDisplayValue: string;
  rawValue?: string; // Included ONLY for owner / moderator / admin
}

export interface EvidenceDTO {
  id: number;
  reportId: number;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  reviewStatus: string;
  createdAt: string;
}

export interface IncidentMatchDTO {
  id: number;
  sourceReportId: number;
  matchedReportId: number;
  matchedReportTitle?: string;
  matchType: 'exact_duplicate' | 'shared_identifier' | 'text_similarity';
  similarityScore: number;
  sharedIdentifierCount: number;
  note: string;
  createdAt: string;
}

export interface ScamReportDTO {
  id: number;
  isDemo: boolean;
  reporterId: number;
  reporterLabel: string;
  category: ScamCategory;
  channel: SubmissionChannel;
  title: string;
  description: string;
  neutralStatus: NeutralReportStatus;
  officialSourceUrl?: string | null;
  officialReferenceNumber?: string | null;
  incidentDate: string;
  isDuplicate: boolean;
  canonicalReportId?: number | null;
  isDeleted: boolean;
  createdAt: string;
  identifiers: ReportIdentifierDTO[];
  evidenceCount: number;
  evidence?: EvidenceDTO[];
  matches?: IncidentMatchDTO[];
  independentGroupCount?: number;
  totalGroupSubmissions?: number;
  isSaved?: boolean;
  disputeCount?: number;
}

export interface ThreatIntelCheckResult {
  id?: number;
  provider: 'virustotal' | 'google_safe_browsing';
  normalizedUrl: string;
  status: ThreatIntelStatus;
  summary: string;
  indicators: string[];
  checkedAt: string;
  caveat: string;
  isDemo?: boolean;
}

export interface IdentifierSearchResult {
  query: string;
  normalizedQuery: string;
  detectedType: IdentifierType | 'unknown';
  scope: DatasetScope;
  hasReports: boolean;
  independentReportCount: number;
  totalSubmissionCount: number;
  duplicateSubmissionCount: number;
  categories: Array<{ category: string; count: number }>;
  dateRange: { earliest: string | null; latest: string | null };
  statuses: Array<{ status: string; count: number }>;
  evidenceBackedCount: number;
  reports: ScamReportDTO[];
  threatIntelChecks: ThreatIntelCheckResult[];
  confidenceNote: string;
  limitations: string[];
}

export interface DashboardStats {
  scope: DatasetScope;
  totalSubmissions: number;
  independentReports: number;
  duplicateReports: number;
  uniqueIdentifiers: number;
  evidenceFiles: number;
  threatIntelChecksCount: number;
  disputedReports: number;
  underReviewReports: number;
  byCategory: Array<{ name: string; count: number }>;
  byStatus: Array<{ name: string; count: number }>;
  overTime: Array<{ date: string; independent: number; duplicates: number }>;
  recentReports: ScamReportDTO[];
}

export interface GraphNode {
  id: string;
  label: string;
  fullMaskedLabel: string;
  type: IdentifierType | 'category';
  reportCount: number;
  independentCount: number;
  categories?: string[];
  neutralStatuses?: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
  label: 'Reported association';
  reportIds: number[];
}

export interface NetworkGraphData {
  scope: DatasetScope;
  nodes: GraphNode[];
  edges: GraphEdge[];
  disclaimer: string;
}

export interface OfficialComplaintRefDTO {
  id: number;
  reportId: number | null;
  portalName: string;
  referenceNumber: string;
  status: 'draft_prepared' | 'manually_submitted' | 'under_inquiry' | 'resolved';
  notes: string;
  updatedAt: string;
}

export interface ModerationActionDTO {
  id: number;
  reportId: number;
  moderatorId: number;
  moderatorEmail: string;
  actionType: string;
  previousStatus: string | null;
  newStatus: string | null;
  rationale: string;
  createdAt: string;
}

export interface AuditLogDTO {
  id: number;
  actorUserId: number | null;
  actorEmail: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'allowed' | 'denied' | 'error';
  details: string;
  createdAt: string;
}

export interface AdminDuplicateAlertDTO {
  id: number;
  isDemo: boolean;
  sourceReportId: number;
  sourceReportTitle: string;
  matchedReportId: number;
  matchedReportTitle: string;
  matchType: 'exact_duplicate' | 'shared_identifier' | 'text_similarity';
  similarityScore: number;
  maskedIdentifiers: string[];
  recipientEmail: string;
  emailStatus: 'sent' | 'unavailable' | 'error';
  emailNote: string;
  adminDecision: 'pending' | 'safe' | 'scam' | 'uncertain';
  adminFeedback: string | null;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  createdAt: string;
}
