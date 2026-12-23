import React, { useEffect, useState } from 'react';
import { BarChart3, FlaskConical } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api.ts';
import { NEUTRAL_STATUSES, SCAM_CATEGORIES } from '../shared/incidentGuides.ts';
import type { DashboardStats, DatasetScope, ScamReportDTO } from '../shared/types.ts';
import { DemoBanner } from './DemoBanner.tsx';
import {
  Button,
  EmptyState,
  Panel,
  Select,
  SkeletonRows,
  StatusText,
  formatShortDate,
} from './ui/Primitives.tsx';

interface IntelligenceViewProps {
  scope: DatasetScope;
  onScopeChange: (s: DatasetScope) => void;
  onInspectIdentifier: (query: string) => void;
}

export function IntelligenceView({
  scope,
  onScopeChange,
  onInspectIdentifier,
}: IntelligenceViewProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [reports, setReports] = useState<ScamReportDTO[]>([]);
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiRequest<DashboardStats>(`/api/intelligence/stats?scope=${scope}`),
      apiRequest<{ reports: ScamReportDTO[] }>(
        `/api/reports?scope=${scope}&category=${encodeURIComponent(category)}&status=${encodeURIComponent(status)}`,
      ),
    ])
      .then(([s, r]) => {
        if (!active) return;
        setStats(s);
        setReports(r.reports);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, category, status]);

  return (
    <div className="space-y-6">
      {scope === 'demo' && <DemoBanner onSwitchToLive={() => onScopeChange('live')} />}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
            Community Intelligence Dashboard
          </h1>
          <p className="text-sm text-[#B89AA3] mt-1">
            Track independent reports versus repeated duplicate submissions over time.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <div className="w-48">
            <Select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="all">All categories</option>
              {SCAM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-48">
            <Select
              aria-label="Filter by neutral status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              {NEUTRAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {loading ? (
        <Panel className="p-6">
          <SkeletonRows count={5} />
        </Panel>
      ) : !stats || stats.totalSubmissions === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={<BarChart3 className="w-5 h-5" />}
            title="No intelligence trends available yet"
            description="Submit real incidents into the Live Workspace or switch to the isolated Demo Environment to preview fictional sample trends."
            action={
              scope === 'live' ? (
                <Button variant="secondary" onClick={() => onScopeChange('demo')}>
                  <FlaskConical className="w-4 h-4" />
                  View fictional demo trends
                </Button>
              ) : undefined
            }
          />
        </Panel>
      ) : (
        <>
          <Panel className="p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
              <div>
                <h2 className="text-base font-semibold text-[#F8ECEF]">
                  Independent vs. duplicate submissions over time
                </h2>
                <p className="text-xs text-[#8E6E78] mt-0.5">
                  Duplicates are shown separately so repeat submissions never inflate independent trends.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#B89AA3]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                  Independent ({stats.independentReports})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  Duplicate ({stats.duplicateReports})
                </span>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.overTime} margin={{ left: 0, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#381822" />
                  <XAxis dataKey="date" stroke="#8E6E78" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="#8E6E78" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#16090D',
                      border: '1px solid #4A202E',
                      borderRadius: '8px',
                      color: '#F8ECEF',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="independent"
                    name="Independent"
                    stroke="#E11D48"
                    fill="#E11D48"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="duplicates"
                    name="Duplicate repeat"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="px-6 py-4 border-b border-[#381822] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F8ECEF]">
                Filtered submissions ({reports.length})
              </h2>
              <span className="text-xs text-[#8E6E78]">
                Click an identifier to run a full lookup
              </span>
            </div>
            {reports.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#B89AA3]">
                No reports match the current category and status filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#16090D] text-xs text-[#B89AA3]">
                    <tr>
                      <th className="py-3 px-6 font-medium">Report</th>
                      <th className="py-3 px-4 font-medium">Masked identifiers</th>
                      <th className="py-3 px-4 font-medium">Counting</th>
                      <th className="py-3 px-4 font-medium">Neutral status</th>
                      <th className="py-3 px-6 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#381822]">
                    {reports.map((r) => (
                      <tr key={r.id} className="hover:bg-[#261118]/60 transition-colors">
                        <td className="py-3.5 px-6 max-w-xs">
                          <div className="font-medium text-[#F8ECEF] truncate">{r.title}</div>
                          <div className="text-xs text-[#8E6E78] mt-0.5">
                            #{r.id} · {r.category}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                            {r.identifiers.slice(0, 3).map((id) => (
                              <button
                                key={id.id}
                                type="button"
                                onClick={() => onInspectIdentifier(id.normalizedValue)}
                                className="font-mono text-xs text-rose-400 hover:text-rose-300 underline-offset-2 hover:underline"
                              >
                                {id.maskedDisplayValue}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                          {r.isDuplicate ? (
                            <span className="text-amber-400">Duplicate repeat</span>
                          ) : (
                            <span className="text-[#E5CDD4]">Independent</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={r.neutralStatus} />
                        </td>
                        <td className="py-3.5 px-6 text-right font-mono text-xs tabular-nums text-[#B89AA3] whitespace-nowrap">
                          {formatShortDate(r.incidentDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
