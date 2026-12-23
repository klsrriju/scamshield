import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  FilePlus2,
  FlaskConical,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api.ts';
import type { DashboardStats, DatasetScope } from '../shared/types.ts';
import { DemoBanner } from './DemoBanner.tsx';
import {
  Button,
  EmptyState,
  Panel,
  SkeletonRows,
  StatusText,
  TiltCard,
  formatShortDate,
} from './ui/Primitives.tsx';

interface DashboardViewProps {
  scope: DatasetScope;
  onScopeChange: (s: DatasetScope) => void;
  onNavigate: (view: string, payload?: { query?: string; reportId?: number }) => void;
}

export function DashboardView({ scope, onScopeChange, onNavigate }: DashboardViewProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<DashboardStats>(`/api/intelligence/stats?scope=${scope}`)
      .then((data) => {
        if (active) setStats(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load dashboard metrics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope]);

  return (
    <div className="space-y-6">
      {scope === 'demo' && <DemoBanner onSwitchToLive={() => onScopeChange('live')} />}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
            {scope === 'demo' ? 'Overview — Demo Environment' : 'Overview — Live Workspace'}
          </h1>
          <p className="text-sm text-[#B89AA3] mt-1">
            Independent reports are tracked separately from duplicate or repeated submissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={() => onNavigate('analyzer')}>
            <Sparkles className="w-3.5 h-3.5" />
            Analyze message
          </Button>
          <Button size="sm" onClick={() => onNavigate('report')}>
            <FilePlus2 className="w-3.5 h-3.5" />
            Report scam
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* KPI Strip — full-width 4-col row with 3D perspective tilt */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 perspective-stage">
        <TiltCard className="p-5">
          <p className="text-xs text-[#B89AA3] mb-2">Independent reports</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#F8ECEF]">
            {loading ? '—' : stats?.independentReports ?? 0}
          </p>
          <p className="text-xs text-[#8E6E78] mt-1 tabular-nums">
            {loading ? 'Loading…' : `${stats?.totalSubmissions ?? 0} total submissions`}
          </p>
        </TiltCard>

        <TiltCard className="p-5">
          <p className="text-xs text-[#B89AA3] mb-2">Duplicates excluded</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#F8ECEF]">
            {loading ? '—' : stats?.duplicateReports ?? 0}
          </p>
          <p className="text-xs text-[#8E6E78] mt-1">Not counted as independent</p>
        </TiltCard>

        <TiltCard className="p-5">
          <p className="text-xs text-[#B89AA3] mb-2">Unique identifiers</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#F8ECEF]">
            {loading ? '—' : stats?.uniqueIdentifiers ?? 0}
          </p>
          <p className="text-xs text-[#8E6E78] mt-1">Normalized across reports</p>
        </TiltCard>

        <TiltCard className="p-5">
          <p className="text-xs text-[#B89AA3] mb-2">External URL checks</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#F8ECEF]">
            {loading ? '—' : stats?.threatIntelChecksCount ?? 0}
          </p>
          <p className="text-xs text-[#8E6E78] mt-1">Consented provider lookups</p>
        </TiltCard>
      </div>

      {/* Charts + Quick Actions */}
      {loading ? (
        <Panel className="p-6">
          <SkeletonRows count={4} />
        </Panel>
      ) : !stats || stats.totalSubmissions === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={<ShieldAlert className="w-5 h-5" />}
            title="No community reports in Live Workspace yet"
            description="Your live database starts clean with zero fabricated incidents. Analyze a suspicious message, submit the first verified report, or switch to the isolated Demo Environment to explore fictional sample data."
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button onClick={() => onNavigate('report')}>
                  <FilePlus2 className="w-4 h-4" />
                  Submit first report
                </Button>
                <Button variant="secondary" onClick={() => onScopeChange('demo')}>
                  <FlaskConical className="w-4 h-4" />
                  Explore fictional demo
                </Button>
              </div>
            }
          />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Panel className="lg:col-span-7 p-6">
            <div className="flex items-baseline justify-between mb-5">
              <div>
                <h2 className="text-base font-semibold text-[#F8ECEF]">Submissions by category</h2>
                <p className="text-xs text-[#8E6E78] mt-0.5">
                  {scope === 'demo' ? 'Fictional demo counts' : 'Live community submissions'}
                </p>
              </div>
              <button
                onClick={() => onNavigate('intelligence')}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 hover:text-rose-300"
              >
                Full intelligence
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byCategory} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#381822" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="#8E6E78" fontSize={12} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    stroke="#B89AA3"
                    fontSize={12}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#16090D',
                      border: '1px solid #4A202E',
                      borderRadius: '8px',
                      color: '#F8ECEF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Submissions" fill="#E11D48" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="lg:col-span-5 p-6 flex flex-col justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#F8ECEF] mb-1">Neutral status summary</h2>
              <p className="text-xs text-[#8E6E78] mb-5">
                Community reports never assert criminal guilt automatically.
              </p>
              <div className="divide-y divide-[#381822]">
                {stats.byStatus.map((row) => (
                  <div key={row.name} className="flex items-center justify-between py-3">
                    <StatusText status={row.name} />
                    <span className="font-mono text-sm tabular-nums text-[#F8ECEF]">{row.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-4 border-t border-[#381822] flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => onNavigate('search')}>
                <Search className="w-3.5 h-3.5" />
                Search identifier
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('network')}>
                View relationship graph
              </Button>
            </div>
          </Panel>

          {/* Recent reports table */}
          <Panel className="lg:col-span-12 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#381822] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#F8ECEF]">Recent community submissions</h2>
                <p className="text-xs text-[#8E6E78] mt-0.5">
                  Personal identifiers are masked in public views.
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('intelligence')}>
                Browse all
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#16090D] text-xs text-[#B89AA3]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Title & category</th>
                    <th className="py-3 px-4 font-medium">Identifiers (masked)</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#381822]">
                  {stats.recentReports.map((r) => (
                    <tr key={r.id} className="hover:bg-[#261118]/60 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-[#F8ECEF] line-clamp-1">{r.title}</div>
                        <div className="text-xs text-[#8E6E78] mt-0.5">
                          {r.category}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {r.channel.replace('_', ' ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#E5CDD4]">
                        {r.identifiers
                          .slice(0, 2)
                          .map((i) => i.maskedDisplayValue)
                          .join(', ')}
                        {r.identifiers.length > 2 && (
                          <span className="text-[#8E6E78]"> +{r.identifiers.length - 2}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#B89AA3] whitespace-nowrap">
                        {r.isDuplicate ? 'Duplicate repeat' : 'Independent'}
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
          </Panel>
        </div>
      )}
    </div>
  );
}
