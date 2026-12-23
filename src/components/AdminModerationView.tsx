import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, downloadProtectedFile } from '../lib/api.ts';
import { NEUTRAL_STATUSES } from '../shared/incidentGuides.ts';
import type {
  AdminDuplicateAlertDTO,
  AuditLogDTO,
  AuthUser,
  ModerationActionDTO,
  NeutralReportStatus,
  ScamReportDTO,
} from '../shared/types.ts';
import {
  Button,
  EmptyState,
  FieldLabel,
  Input,
  Panel,
  Select,
  StatusText,
  Textarea,
  formatShortDate,
} from './ui/Primitives.tsx';

interface AdminOverviewResponse {
  smtpConfigured: boolean;
  duplicateAlerts: AdminDuplicateAlertDTO[];
  reports: ScamReportDTO[];
  disputes: Array<{ id: number; reportId: number; reason: string; status: string; createdAt: string }>;
  matches: Array<{
    id: number;
    sourceReportId: number;
    matchedReportId: number;
    matchType: string;
    similarityScore: number;
    note: string;
  }>;
  moderationActions: ModerationActionDTO[];
  auditLogs: AuditLogDTO[];
  users: Array<{ id: number; email: string; displayName: string; role: string; createdAt: string }>;
}

export function AdminModerationView({ currentUser }: { currentUser: AuthUser | null }) {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [tab, setTab] = useState<'alerts' | 'reports' | 'disputes' | 'matches' | 'audit' | 'users'>('alerts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Moderation modal state
  const [activeReport, setActiveReport] = useState<ScamReportDTO | null>(null);
  const [nextStatus, setNextStatus] = useState<NeutralReportStatus>('Under Review');
  const [officialSourceUrl, setOfficialSourceUrl] = useState('');
  const [markDuplicate, setMarkDuplicate] = useState(false);
  const [rationale, setRationale] = useState('');
  const [saving, setSaving] = useState(false);

  // Duplicate alert feedback state
  const [activeAlert, setActiveAlert] = useState<AdminDuplicateAlertDTO | null>(null);
  const [alertDecision, setAlertDecision] = useState<'safe' | 'scam' | 'uncertain'>('scam');
  const [alertFeedback, setAlertFeedback] = useState('');
  const [alertSourceUrl, setAlertSourceUrl] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const isAllowed = currentUser?.role === 'moderator' || currentUser?.role === 'admin';

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAllowed) {
      loadOverview();
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAllowed]);

  if (!isAllowed) {
    return (
      <Panel className="p-10 text-center max-w-xl mx-auto mt-8">
        <h1 className="font-display text-xl font-bold text-[#F8ECEF] mb-2">
          Restricted moderation area
        </h1>
        <p className="text-sm text-[#B89AA3]">
          Moderator or administrator privileges are required to review duplicate alerts, community reports, evidence, disputes, and audit logs.
        </p>
      </Panel>
    );
  }

  const handleModerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReport) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/reports/${activeReport.id}/moderate`, {
        method: 'PATCH',
        body: JSON.stringify({
          neutralStatus: nextStatus,
          rationale,
          officialSourceUrl: officialSourceUrl.trim() || null,
          isDuplicate: markDuplicate,
        }),
      });
      toast.success(`Updated Report #${activeReport.id} to ${nextStatus}.`);
      setActiveReport(null);
      setRationale('');
      setOfficialSourceUrl('');
      loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Moderation update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleAlertFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAlert) return;
    setSubmittingFeedback(true);
    try {
      const res = await apiRequest<{ updatedStatus: string }>(
        `/api/admin/alerts/${activeAlert.id}/feedback`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision: alertDecision,
            feedback: alertFeedback,
            officialSourceUrl: alertSourceUrl.trim() || null,
          }),
        },
      );
      toast.success(`Feedback saved. Linked reports updated to ${res.updatedStatus}.`);
      setActiveAlert(null);
      setAlertFeedback('');
      setAlertSourceUrl('');
      loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleRetryEmail = async (alertId: number) => {
    try {
      const res = await apiRequest<{ status: string; note: string }>(
        `/api/admin/alerts/${alertId}/resend`,
        { method: 'POST' },
      );
      if (res.status === 'sent') toast.success(res.note);
      else toast.message(res.note);
      loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Email retry failed.');
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      toast.success('User role updated.');
      loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const pendingAlertsCount = data?.duplicateAlerts.filter((a) => a.adminDecision === 'pending').length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
          Admin & Moderation Console
        </h1>
        <p className="text-sm text-[#B89AA3] mt-1">
          Review duplicate alerts, record Safe vs. Scam feedback with rationale, manage disputes, and inspect audit logs.
        </p>
      </div>

      {/* SMTP status banner (honest status, never pretends email sent when unconfigured) */}
      {data && (
        <div
          className={`flex flex-wrap items-start gap-3 rounded-xl px-4 py-3 text-xs border ${
            data.smtpConfigured
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          <Mail className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>
              {data.smtpConfigured
                ? 'SMTP email delivery active'
                : 'SMTP email not configured — alerts queued in-app'}
            </strong>
            <p className="opacity-90 mt-0.5">
              {data.smtpConfigured
                ? 'Duplicate and overlap detections automatically email ADMIN_EMAIL asking for Safe vs. Scam feedback.'
                : 'Set SMTP_HOST, SMTP_USER, and SMTP_PASS in server secrets to deliver real emails. Every duplicate alert is still recorded in the Alerts & Feedback tab below.'}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['alerts', `Alerts & Feedback (${pendingAlertsCount} pending)`],
            ['reports', `Reports (${data?.reports.length ?? 0})`],
            ['disputes', `Disputes (${data?.disputes.length ?? 0})`],
            ['matches', `Matches (${data?.matches.length ?? 0})`],
            ['audit', `Audit Logs (${data?.auditLogs.length ?? 0})`],
            ['users', `Users (${data?.users.length ?? 0})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-rose-600 text-white'
                : 'bg-[#1B0C11] text-[#B89AA3] border border-[#381822] hover:text-[#F8ECEF]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <Panel className="p-10 text-center text-sm text-[#B89AA3]">Loading moderation queue…</Panel>
      ) : !data ? null : tab === 'alerts' ? (
        <Panel className="overflow-hidden">
          {data.duplicateAlerts.length === 0 ? (
            <EmptyState
              icon={<Mail className="w-5 h-5" />}
              title="No duplicate review alerts yet"
              description="Whenever a newly submitted report matches an existing report (exact duplicate, shared identifier, or high text overlap), an email review request is sent to ADMIN_EMAIL and logged here for Safe vs. Scam feedback."
            />
          ) : (
            <div className="divide-y divide-[#381822]">
              {data.duplicateAlerts.map((a) => (
                <div key={a.id} className="p-6 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#F8ECEF]">
                        Alert #{a.id}: #{a.sourceReportId} ↔ #{a.matchedReportId}{' '}
                        <span className="font-normal text-[#B89AA3]">
                          ({a.matchType.replace(/_/g, ' ')} · {Math.round(a.similarityScore * 100)}% overlap)
                        </span>
                      </h3>
                      <div className="text-xs text-[#8E6E78] mt-1 flex flex-wrap gap-x-2.5 gap-y-1 items-center">
                        <span>{a.isDemo ? 'Demo Sandbox' : 'Live Workspace'}</span>
                        <span>·</span>
                        <span>To: {a.recipientEmail}</span>
                        <span>·</span>
                        <span
                          className={
                            a.emailStatus === 'sent'
                              ? 'text-emerald-400 font-medium'
                              : a.emailStatus === 'error'
                                ? 'text-red-400 font-medium'
                                : 'text-amber-400 font-medium'
                          }
                        >
                          Email: {a.emailStatus}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{formatShortDate(a.createdAt)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRetryEmail(a.id)}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry email
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setActiveAlert(a);
                          setAlertDecision(a.adminDecision === 'pending' ? 'scam' : a.adminDecision);
                          setAlertFeedback(a.adminFeedback || '');
                          setAlertSourceUrl('');
                        }}
                      >
                        {a.adminDecision === 'pending' ? 'Give feedback' : 'Update feedback'}
                      </Button>
                    </div>
                  </div>

                  <p className="text-xs text-[#E5CDD4]">
                    <span className="text-[#8E6E78]">New:</span> {a.sourceReportTitle}
                    <br />
                    <span className="text-[#8E6E78]">Matched:</span> {a.matchedReportTitle}
                  </p>

                  {a.maskedIdentifiers.length > 0 && (
                    <div className="text-xs font-mono text-[#B89AA3]">
                      {a.maskedIdentifiers.join(' · ')}
                    </div>
                  )}

                  <p className="text-[11px] text-[#8E6E78]">{a.emailNote}</p>

                  {a.adminDecision !== 'pending' && (
                    <div className="pt-2 border-t border-[#381822] text-xs flex flex-wrap items-start gap-2">
                      {a.adminDecision === 'safe' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : a.adminDecision === 'scam' ? (
                        <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <div>
                        <span className="font-semibold text-[#F8ECEF] capitalize">
                          Assessment: {a.adminDecision === 'safe' ? 'Likely safe / false positive' : a.adminDecision === 'scam' ? 'Likely scam pattern' : 'Needs more review'}
                        </span>
                        {a.adminFeedback && <span className="text-[#E5CDD4]"> — {a.adminFeedback}</span>}
                        {a.reviewedByEmail && (
                          <span className="text-[#8E6E78]"> ({a.reviewedByEmail})</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : tab === 'reports' ? (
        <Panel className="overflow-hidden">
          {data.reports.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="w-5 h-5" />}
              title="No Live Workspace reports to review"
              description="Submitted community reports will appear here for status review, duplicate linking, and evidence inspection."
            />
          ) : (
            <div className="divide-y divide-[#381822]">
              {data.reports.map((r) => (
                <div key={r.id} className="p-6 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#F8ECEF]">
                        #{r.id} — {r.title}
                      </h3>
                      <div className="text-xs text-[#8E6E78] mt-1 flex flex-wrap gap-2 items-center">
                        <span>{r.category}</span>
                        <span>·</span>
                        <span>Reporter: {r.reporterLabel}</span>
                        <span>·</span>
                        <span>{r.isDuplicate ? 'Duplicate repeat' : 'Independent'}</span>
                        <span>·</span>
                        <StatusText status={r.neutralStatus} />
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setActiveReport(r);
                        setNextStatus(r.neutralStatus);
                        setOfficialSourceUrl(r.officialSourceUrl || '');
                        setMarkDuplicate(r.isDuplicate);
                      }}
                    >
                      Review / update
                    </Button>
                  </div>
                  <p className="text-xs text-[#E5CDD4] leading-relaxed">{r.description}</p>
                  {r.evidence && r.evidence.length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-1">
                      {r.evidence.map((ev) => (
                        <button
                          key={ev.id}
                          onClick={() =>
                            downloadProtectedFile(
                              `/api/evidence/${ev.id}/download`,
                              ev.originalFilename,
                            ).catch((e) => toast.error(e.message))
                          }
                          className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {ev.originalFilename} ({Math.round(ev.sizeBytes / 1024)} KB)
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : tab === 'disputes' ? (
        <Panel className="divide-y divide-[#381822]">
          {data.disputes.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#B89AA3]">No open or past disputes.</div>
          ) : (
            data.disputes.map((d) => (
              <div key={d.id} className="p-5 text-xs space-y-1">
                <div className="flex justify-between text-[#F8ECEF] font-medium">
                  <span>Dispute #{d.id} on Report #{d.reportId}</span>
                  <span className="text-amber-400">{d.status}</span>
                </div>
                <p className="text-[#E5CDD4]">{d.reason}</p>
                <p className="text-[#8E6E78] font-mono">{formatShortDate(d.createdAt)}</p>
              </div>
            ))
          )}
        </Panel>
      ) : tab === 'matches' ? (
        <Panel className="divide-y divide-[#381822]">
          {data.matches.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#B89AA3]">No duplicate or similarity matches recorded in Live Workspace yet.</div>
          ) : (
            data.matches.map((m) => (
              <div key={m.id} className="p-5 text-xs space-y-1">
                <div className="font-medium text-[#F8ECEF]">
                  Report #{m.sourceReportId} ↔ Report #{m.matchedReportId} ·{' '}
                  {m.matchType.replace('_', ' ')} ({Math.round(m.similarityScore * 100)}% overlap)
                </div>
                <p className="text-[#B89AA3]">{m.note}</p>
              </div>
            ))
          )}
        </Panel>
      ) : tab === 'audit' ? (
        <Panel className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#16090D] text-[#B89AA3]">
              <tr>
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Actor</th>
                <th className="py-3 px-4 font-medium">Outcome</th>
                <th className="py-3 px-4 font-medium">Details</th>
                <th className="py-3 px-4 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#381822]">
              {data.auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-3 px-4 font-mono text-[#F8ECEF]">{l.action}</td>
                  <td className="py-3 px-4 text-[#B89AA3]">{l.actorEmail || 'anonymous'}</td>
                  <td
                    className={`py-3 px-4 font-medium ${
                      l.outcome === 'allowed'
                        ? 'text-emerald-400'
                        : l.outcome === 'denied'
                          ? 'text-red-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {l.outcome}
                  </td>
                  <td className="py-3 px-4 text-[#B89AA3] max-w-xs truncate">{l.details || '—'}</td>
                  <td className="py-3 px-4 text-right font-mono text-[#8E6E78] whitespace-nowrap">
                    {formatShortDate(l.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#16090D] text-[#B89AA3]">
              <tr>
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium text-right">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#381822]">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4 text-[#F8ECEF]">{u.displayName}</td>
                  <td className="py-3 px-4 font-mono text-[#B89AA3]">{u.email}</td>
                  <td className="py-3 px-4">
                    {currentUser?.role === 'admin' ? (
                      <div className="w-36">
                        <Select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className="py-1 text-xs"
                        >
                          <option value="user">user</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </Select>
                      </div>
                    ) : (
                      <span className="text-[#E5CDD4]">{u.role}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#8E6E78]">
                    {formatShortDate(u.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {/* Duplicate alert feedback modal */}
      {activeAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Panel className="w-full max-w-lg p-6 space-y-4">
            <h2 className="font-semibold text-base text-[#F8ECEF]">
              Review Alert #{activeAlert.id} (Reports #{activeAlert.sourceReportId} ↔ #{activeAlert.matchedReportId})
            </h2>
            <p className="text-xs text-[#B89AA3] leading-relaxed">
              Record your assessment and feedback on whether this reported identifier or call appears likely safe, likely a scam pattern, or needs further review.
            </p>
            <form onSubmit={handleAlertFeedbackSubmit} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['safe', 'Likely safe'],
                    ['scam', 'Likely scam'],
                    ['uncertain', 'Needs review'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAlertDecision(val)}
                    className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors ${
                      alertDecision === val
                        ? val === 'safe'
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                          : val === 'scam'
                            ? 'bg-red-500/20 border-red-500/50 text-red-200'
                            : 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-[#14080C] border-[#4A202E] text-[#B89AA3] hover:text-[#F8ECEF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {alertDecision === 'scam' && (
                <div>
                  <FieldLabel htmlFor="alert-src" hint="Optional — upgrades status to Officially Confirmed">
                    Official source URL
                  </FieldLabel>
                  <Input
                    id="alert-src"
                    type="url"
                    value={alertSourceUrl}
                    onChange={(e) => setAlertSourceUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              )}

              <div>
                <FieldLabel htmlFor="alert-fb">Admin feedback / rationale</FieldLabel>
                <Textarea
                  id="alert-fb"
                  required
                  minLength={5}
                  rows={3}
                  value={alertFeedback}
                  onChange={(e) => setAlertFeedback(e.target.value)}
                  placeholder="Explain why you assessed this match as safe, scam, or needing review…"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="ghost" type="button" size="sm" onClick={() => setActiveAlert(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submittingFeedback}>
                  {submittingFeedback ? 'Saving…' : 'Save feedback'}
                </Button>
              </div>
            </form>
          </Panel>
        </div>
      )}

      {/* Moderation modal */}
      {activeReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Panel className="w-full max-w-lg p-6 space-y-4">
            <h2 className="font-semibold text-base text-[#F8ECEF]">
              Moderate Report #{activeReport.id}
            </h2>
            <form onSubmit={handleModerate} className="space-y-4">
              <div>
                <FieldLabel htmlFor="mod-status">Neutral status</FieldLabel>
                <Select
                  id="mod-status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as NeutralReportStatus)}
                >
                  {NEUTRAL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>

              {nextStatus === 'Officially Confirmed' && (
                <div>
                  <FieldLabel htmlFor="mod-src" hint="Required for Officially Confirmed">
                    Official source URL
                  </FieldLabel>
                  <Input
                    id="mod-src"
                    type="url"
                    required
                    value={officialSourceUrl}
                    onChange={(e) => setOfficialSourceUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-[#E5CDD4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={markDuplicate}
                  onChange={(e) => setMarkDuplicate(e.target.checked)}
                  className="accent-rose-600"
                />
                Mark as duplicate / repeat submission (exclude from independent count)
              </label>

              <div>
                <FieldLabel htmlFor="mod-rat">Moderation rationale</FieldLabel>
                <Textarea
                  id="mod-rat"
                  required
                  minLength={5}
                  rows={3}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  placeholder="Document why this status or duplicate classification is being updated…"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="ghost" type="button" size="sm" onClick={() => setActiveReport(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? 'Saving…' : 'Apply moderation action'}
                </Button>
              </div>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
