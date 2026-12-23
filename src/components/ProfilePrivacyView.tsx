import React, { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api.ts';
import type { AuthUser, OfficialComplaintRefDTO, ScamReportDTO } from '../shared/types.ts';
import { Button, Panel, RiskIndicator, StatusText, formatShortDate } from './ui/Primitives.tsx';

interface ProfileData {
  analyses: Array<{
    id: number;
    channel: string;
    inputExcerpt: string;
    detectionSource: string;
    modelUsed: string;
    riskLevel: 'low' | 'moderate' | 'high' | 'uncertain';
    scamCategory: string;
    createdAt: string;
  }>;
  myReports: ScamReportDTO[];
  savedReports: ScamReportDTO[];
  searchHistory: Array<{
    id: number;
    query: string;
    normalizedQuery: string;
    scope: string;
    resultCount: number;
    createdAt: string;
  }>;
  complaintRefs: OfficialComplaintRefDTO[];
}

interface ProfilePrivacyViewProps {
  user: AuthUser | null;
  onUserUpdate: (u: AuthUser) => void;
  onRequireAuth: () => void;
  onSearchAgain: (q: string) => void;
}

export function ProfilePrivacyView({
  user,
  onUserUpdate,
  onRequireAuth,
  onSearchAgain,
}: ProfilePrivacyViewProps) {
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiRequest<ProfileData>('/api/user/dashboard')
      .then(setData)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [user]);

  if (!user) {
    return (
      <Panel className="p-10 text-center max-w-xl mx-auto mt-8">
        <h1 className="font-display text-xl font-bold text-[#F8ECEF] mb-2">
          Sign in to manage history & privacy
        </h1>
        <p className="text-sm text-[#B89AA3] mb-6">
          View your submitted reports, saved items, analysis history, export your data, and adjust consent controls.
        </p>
        <Button onClick={onRequireAuth}>Sign in</Button>
      </Panel>
    );
  }

  const toggleConsent = async () => {
    const next = !user.externalScanConsent;
    try {
      await apiRequest('/api/privacy/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ externalScanConsent: next }),
      });
      onUserUpdate({ ...user, externalScanConsent: next });
      toast.success('Privacy preference saved.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Update failed.');
    }
  };

  const handleDeleteReport = async (id: number) => {
    try {
      await apiRequest(`/api/reports/${id}`, { method: 'DELETE' });
      toast.success('Report removed from public views.');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Delete failed.');
    }
  };

  const handleExport = async () => {
    try {
      const exported = await apiRequest<Record<string, unknown>>('/api/user/export');
      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scamshield-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Downloaded your data export (JSON).');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed.');
    }
  };

  const clearHistory = async (kind: 'searches' | 'analyses') => {
    try {
      await apiRequest(`/api/user/history/${kind}`, { method: 'DELETE' });
      toast.success(`Cleared ${kind} history.`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Clear failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
            Profile & Privacy Settings
          </h1>
          <p className="text-sm text-[#B89AA3] mt-1">
            {user.displayName} · <span className="font-mono text-xs">{user.email}</span> · Role: {user.role}
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={handleExport}>
          <Download className="w-3.5 h-3.5" />
          Export my data (JSON)
        </Button>
      </div>

      {/* Privacy controls */}
      <Panel className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#F8ECEF]">Privacy & consent controls</h2>
        <label className="flex items-start gap-3 text-sm text-[#E5CDD4] cursor-pointer">
          <input
            type="checkbox"
            checked={user.externalScanConsent}
            onChange={toggleConsent}
            className="mt-1 accent-rose-600"
          />
          <span>
            Remember my preference for external URL checks. Even with this enabled, ScamShield asks for confirmation before dispatching unfamiliar URLs to VirusTotal or Google Safe Browsing.
          </span>
        </label>
        <div className="flex flex-wrap gap-3 pt-2 border-t border-[#381822]">
          <Button variant="ghost" size="sm" onClick={() => clearHistory('searches')}>
            <Trash2 className="w-3.5 h-3.5" />
            Clear search history
          </Button>
          <Button variant="ghost" size="sm" onClick={() => clearHistory('analyses')}>
            <Trash2 className="w-3.5 h-3.5" />
            Clear analysis history
          </Button>
        </div>
      </Panel>

      {loading || !data ? (
        <Panel className="p-8 text-center text-sm text-[#B89AA3]">Loading your history…</Panel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Submitted reports */}
          <Panel className="p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#F8ECEF]">
              Submitted reports ({data.myReports.length})
            </h2>
            {data.myReports.length === 0 ? (
              <p className="text-xs text-[#8E6E78]">You have not submitted any reports yet.</p>
            ) : (
              <div className="divide-y divide-[#381822]">
                {data.myReports.map((r) => (
                  <div key={r.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F8ECEF] truncate">{r.title}</div>
                      <div className="text-xs text-[#8E6E78] mt-0.5 flex flex-wrap gap-2 items-center">
                        <span>{formatShortDate(r.incidentDate)}</span>
                        <span>·</span>
                        <StatusText status={r.neutralStatus} />
                      </div>
                    </div>
                    <Button variant="danger" size="sm" onClick={() => handleDeleteReport(r.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Saved reports */}
          <Panel className="p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#F8ECEF]">
              Saved reports ({data.savedReports.length})
            </h2>
            {data.savedReports.length === 0 ? (
              <p className="text-xs text-[#8E6E78]">No bookmarked reports yet.</p>
            ) : (
              <div className="divide-y divide-[#381822]">
                {data.savedReports.map((r) => (
                  <div key={r.id} className="py-3">
                    <div className="text-sm font-medium text-[#F8ECEF] truncate">{r.title}</div>
                    <div className="text-xs text-[#8E6E78] mt-0.5">
                      {r.isDemo ? 'Demo Sample' : 'Live'} · {r.category} · {formatShortDate(r.incidentDate)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Recent analyses */}
          <Panel className="p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#F8ECEF]">
              Recent analyses ({data.analyses.length})
            </h2>
            {data.analyses.length === 0 ? (
              <p className="text-xs text-[#8E6E78]">No saved analyses yet.</p>
            ) : (
              <div className="divide-y divide-[#381822]">
                {data.analyses.map((a) => (
                  <div key={a.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#E5CDD4]">{a.scamCategory}</span>
                      <span className="text-[11px] text-[#8E6E78]">
                        {a.detectionSource === 'ai' ? 'AI' : 'Rule fallback'} · {formatShortDate(a.createdAt)}
                      </span>
                    </div>
                    <RiskIndicator level={a.riskLevel} />
                    <p className="text-xs text-[#8E6E78] truncate">{a.inputExcerpt}</p>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Search history */}
          <Panel className="p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#F8ECEF]">
              Search history ({data.searchHistory.length})
            </h2>
            {data.searchHistory.length === 0 ? (
              <p className="text-xs text-[#8E6E78]">No identifier searches recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#381822]">
                {data.searchHistory.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <button
                      onClick={() => onSearchAgain(s.query)}
                      className="font-mono text-rose-400 hover:text-rose-300 truncate"
                    >
                      {s.query}
                    </button>
                    <span className="text-[#8E6E78] whitespace-nowrap">
                      {s.scope} · {s.resultCount} hit(s)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
