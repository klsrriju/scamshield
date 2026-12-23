import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Globe,
  Info,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api.ts';
import type {
  DatasetScope,
  IdentifierSearchResult,
  ThreatIntelCheckResult,
} from '../shared/types.ts';
import { DemoBanner } from './DemoBanner.tsx';
import {
  Button,
  EmptyState,
  Input,
  Panel,
  StatusText,
  ThreatStatusText,
  formatShortDate,
} from './ui/Primitives.tsx';

interface SearchIntelViewProps {
  scope: DatasetScope;
  onScopeChange: (s: DatasetScope) => void;
  initialQuery?: string;
  isSignedIn: boolean;
  onRequireAuth: () => void;
}

export function SearchIntelView({
  scope,
  onScopeChange,
  initialQuery = '',
  isSignedIn,
  onRequireAuth,
}: SearchIntelViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<IdentifierSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // External Threat Intel state (strictly requires consent)
  const [urlConsent, setUrlConsent] = useState(false);
  const [tiLoading, setTiLoading] = useState(false);
  const [tiResults, setTiResults] = useState<ThreatIntelCheckResult[] | null>(null);
  const [tiError, setTiError] = useState<string | null>(null);

  // Dispute state
  const [disputeTargetId, setDisputeTargetId] = useState<number | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);

  const runSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setError('Enter a phone number, email, URL, domain, UPI ID, or keyword.');
      return;
    }
    setLoading(true);
    setError(null);
    setTiResults(null);
    setTiError(null);
    try {
      const data = await apiRequest<IdentifierSearchResult>(
        `/api/intelligence/search?q=${encodeURIComponent(trimmed)}&scope=${scope}`,
      );
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      setQuery(initialQuery);
      runSearch(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, scope]);

  const handleThreatCheck = async () => {
    const targetUrl = query.trim();
    if (!targetUrl) return;
    if (!urlConsent) {
      setTiError('Please confirm consent before sending this URL to external threat-intelligence providers.');
      return;
    }
    setTiLoading(true);
    setTiError(null);
    try {
      const res = await apiRequest<{ results: ThreatIntelCheckResult[] }>(
        '/api/threat-intel/check',
        {
          method: 'POST',
          body: JSON.stringify({
            url: targetUrl,
            userConsented: true,
            providers: ['virustotal', 'google_safe_browsing'],
            scope,
          }),
        },
      );
      setTiResults(res.results);
    } catch (err) {
      setTiError(err instanceof Error ? err.message : 'Threat-intelligence check failed.');
    } finally {
      setTiLoading(false);
    }
  };

  const handleSaveToggle = async (reportId: number) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ saved: boolean }>(`/api/reports/${reportId}/save`, {
        method: 'POST',
      });
      setResult((prev) =>
        prev
          ? {
              ...prev,
              reports: prev.reports.map((r) =>
                r.id === reportId ? { ...r, isSaved: res.saved } : r,
              ),
            }
          : prev,
      );
      toast.success(res.saved ? 'Saved to your dashboard.' : 'Removed from saved reports.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update bookmark.');
    }
  };

  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTargetId) return;
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    setDisputeSubmitting(true);
    try {
      await apiRequest(`/api/reports/${disputeTargetId}/dispute`, {
        method: 'POST',
        body: JSON.stringify({ reason: disputeReason }),
      });
      toast.success('Dispute logged. Report status updated to Disputed pending review.');
      setDisputeTargetId(null);
      setDisputeReason('');
      runSearch(query);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not submit dispute.');
    } finally {
      setDisputeSubmitting(false);
    }
  };

  const isUrlLike =
    result?.detectedType === 'url' ||
    result?.detectedType === 'domain' ||
    /^https?:\/\//i.test(query.trim()) ||
    /^[a-z0-9-]+\.[a-z]{2,}/i.test(query.trim());

  return (
    <div className="space-y-6">
      {scope === 'demo' && <DemoBanner onSwitchToLive={() => onScopeChange('live')} />}

      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
          Identifier Search & Threat Intelligence
        </h1>
        <p className="text-sm text-[#B89AA3] mt-1">
          Search normalized phone numbers, UPI IDs, emails, URLs, domains, or handles. Community allegations are displayed separately from external threat-intelligence checks.
        </p>
      </div>

      <Panel className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8E6E78] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g., 90000 00101, demo.onboarding@exampleupi, or https://example-bank.test/verify"
              className="pl-10 font-mono text-xs sm:text-sm"
            />
          </div>
          <Button type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </Button>
        </form>

        {scope === 'demo' && (
          <div className="flex flex-wrap items-center gap-2 mt-3 text-xs text-[#8E6E78]">
            <span>Fictional samples:</span>
            {['+91 90000 00101', 'demo.onboarding@exampleupi', 'example-bank.test', 'internship'].map(
              (sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQuery(sample);
                    runSearch(sample);
                  }}
                  className="font-mono text-rose-400 hover:text-rose-300 underline underline-offset-2"
                >
                  {sample}
                </button>
              ),
            )}
          </div>
        )}
      </Panel>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Consented External Threat Intelligence Panel */}
      {isUrlLike && (
        <Panel className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#F8ECEF] flex items-center gap-2">
                <Globe className="w-4 h-4 text-rose-400" />
                External Threat Intelligence (VirusTotal & Google Safe Browsing)
              </h2>
              <p className="text-xs text-[#B89AA3] mt-1">
                Strictly separated from community reports. Private, loopback, and internal network addresses are blocked.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#E5CDD4] cursor-pointer">
            <input
              type="checkbox"
              checked={urlConsent}
              onChange={(e) => setUrlConsent(e.target.checked)}
              className="mt-0.5 accent-rose-600"
            />
            <span>
              I consent to sending this URL to configured external threat-intelligence providers (VirusTotal / Google Safe Browsing). I will not submit private URLs containing passwords or personal tokens.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="sm" onClick={handleThreatCheck} disabled={tiLoading}>
              {tiLoading ? 'Checking providers…' : 'Run consented URL check'}
            </Button>
            {tiError && <span className="text-xs text-red-300">{tiError}</span>}
          </div>

          {tiResults && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#381822]">
              {tiResults.map((res, idx) => (
                <div key={idx} className="rounded-lg bg-[#14080C] border border-[#381822] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F8ECEF]">
                      {res.provider === 'virustotal' ? 'VirusTotal v3' : 'Google Safe Browsing v4'}
                    </span>
                    <ThreatStatusText status={res.status} />
                  </div>
                  <p className="text-xs text-[#E5CDD4] leading-relaxed">{res.summary}</p>
                  {res.indicators.length > 0 && (
                    <ul className="text-xs text-[#B89AA3] space-y-1">
                      {res.indicators.map((ind, i) => (
                        <li key={i}>• {ind}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-amber-300/90 pt-1">{res.caveat}</p>
                  <p className="text-[11px] font-mono text-[#8E6E78]">
                    Checked: {formatShortDate(res.checkedAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {!result && !loading && (
        <Panel className="p-8">
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title="Search an identifier to inspect community reports"
            description="Formatting differences like spaces or +91 prefixes are normalized automatically. Absence of reports never guarantees safety."
          />
        </Panel>
      )}

      {result && !loading && (
        <div className="space-y-6">
          {/* Summary */}
          <Panel className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#381822]">
              <div>
                <p className="text-xs text-[#8E6E78] mb-1">
                  Normalized query ({result.detectedType})
                </p>
                <p className="font-mono text-base font-medium text-[#F8ECEF] break-all">
                  {result.normalizedQuery}
                </p>
              </div>
              <div className="flex flex-wrap gap-6 text-right">
                <div>
                  <p className="text-xs text-[#B89AA3]">Independent</p>
                  <p className="font-mono text-xl font-semibold tabular-nums text-[#F8ECEF]">
                    {result.independentReportCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#B89AA3]">Total submissions</p>
                  <p className="font-mono text-xl font-semibold tabular-nums text-[#B89AA3]">
                    {result.totalSubmissionCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#B89AA3]">Duplicates</p>
                  <p className="font-mono text-xl font-semibold tabular-nums text-[#B89AA3]">
                    {result.duplicateSubmissionCount}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-sm text-[#E5CDD4]">
              <Info className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{result.confidenceNote}</p>
            </div>

            {result.hasReports && (
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#B89AA3]">
                <span>
                  Date range:{' '}
                  <strong className="font-mono text-[#E5CDD4]">
                    {result.dateRange.earliest} → {result.dateRange.latest}
                  </strong>
                </span>
                <span>
                  Evidence-backed reports:{' '}
                  <strong className="font-mono text-[#E5CDD4]">{result.evidenceBackedCount}</strong>
                </span>
                <span>
                  Categories:{' '}
                  <strong className="text-[#E5CDD4]">
                    {result.categories.map((c) => `${c.category} (${c.count})`).join(', ')}
                  </strong>
                </span>
              </div>
            )}

            <div className="pt-4 border-t border-[#381822] space-y-1">
              {result.limitations.map((lim, i) => (
                <p key={i} className="text-xs text-[#8E6E78]">
                  • {lim}
                </p>
              ))}
            </div>
          </Panel>

          {/* Matching community reports */}
          {result.reports.length > 0 && (
            <Panel className="overflow-hidden">
              <div className="px-6 py-4 border-b border-[#381822]">
                <h2 className="text-base font-semibold text-[#F8ECEF]">
                  Community-submitted allegations ({result.reports.length})
                </h2>
              </div>
              <div className="divide-y divide-[#381822]">
                {result.reports.map((r) => (
                  <div key={r.id} className="p-6 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#F8ECEF]">{r.title}</h3>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#8E6E78] mt-1">
                          <span>#{r.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{r.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatShortDate(r.incidentDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{r.isDuplicate ? 'Duplicate repeat (excluded from independent count)' : 'Independent report'}</span>
                          <span aria-hidden="true">·</span>
                          <StatusText status={r.neutralStatus} />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleSaveToggle(r.id)}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${r.isSaved ? 'fill-rose-400 text-rose-400' : ''}`} />
                          {r.isSaved ? 'Saved' : 'Save'}
                        </Button>
                        {!r.isDemo && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDisputeTargetId(r.id)}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Dispute
                          </Button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-[#E5CDD4] leading-relaxed">{r.description}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#B89AA3]">
                      {r.identifiers.map((id) => (
                        <span key={id.id} className="font-mono">
                          <span className="text-[#8E6E78]">{id.type}:</span> {id.maskedDisplayValue}
                        </span>
                      ))}
                      {r.evidenceCount > 0 && (
                        <span className="text-sky-400">
                          {r.evidenceCount} restricted evidence file(s) attached
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* Dispute modal */}
      {disputeTargetId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Panel className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-2 text-orange-400">
              <ShieldAlert className="w-5 h-5" />
              <h2 className="font-semibold text-base text-[#F8ECEF]">
                Dispute report #{disputeTargetId}
              </h2>
            </div>
            <p className="text-xs text-[#B89AA3] leading-relaxed">
              Submit a factual reason if this report contains inaccurate information or targets a legitimate organization. Moderators will review the report.
            </p>
            <form onSubmit={handleDisputeSubmit} className="space-y-4">
              <textarea
                required
                minLength={10}
                maxLength={800}
                rows={4}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Explain why this report should be reviewed or corrected…"
                className="w-full rounded-lg bg-[#14080C] border border-[#4A202E] p-3 text-sm text-[#F8ECEF] focus:outline-none focus:border-rose-500"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDisputeTargetId(null);
                    setDisputeReason('');
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={disputeSubmitting}>
                  {disputeSubmitting ? 'Submitting…' : 'Submit dispute'}
                </Button>
              </div>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
