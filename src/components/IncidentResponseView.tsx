import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Copy,
  ExternalLink,
  Phone,
  Square,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api.ts';
import { INCIDENT_GUIDES, OFFICIAL_INDIA_RESOURCES } from '../shared/incidentGuides.ts';
import type { IncidentScenarioId, OfficialComplaintRefDTO } from '../shared/types.ts';
import {
  Button,
  FieldLabel,
  Input,
  Panel,
  Select,
  formatShortDate,
} from './ui/Primitives.tsx';

interface IncidentResponseViewProps {
  initialScenario?: IncidentScenarioId;
  isSignedIn: boolean;
  onRequireAuth: () => void;
}

export function IncidentResponseView({
  initialScenario = 'upi_payment',
  isSignedIn,
  onRequireAuth,
}: IncidentResponseViewProps) {
  const [scenarioId, setScenarioId] = useState<IncidentScenarioId>(initialScenario);
  const [progress, setProgress] = useState<Record<string, boolean>>({});
  const [refs, setRefs] = useState<OfficialComplaintRefDTO[]>([]);
  const [portalName, setPortalName] = useState('National Cyber Crime Reporting Portal');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [refStatus, setRefStatus] = useState<OfficialComplaintRefDTO['status']>('manually_submitted');
  const [refNotes, setRefNotes] = useState('');
  const [savingRef, setSavingRef] = useState(false);

  useEffect(() => {
    setScenarioId(initialScenario);
  }, [initialScenario]);

  useEffect(() => {
    if (!isSignedIn) return;
    apiRequest<{ progress: Record<string, boolean> }>('/api/incidents/progress')
      .then((d) => setProgress(d.progress))
      .catch(() => {});
    apiRequest<{ references: OfficialComplaintRefDTO[] }>('/api/incidents/references')
      .then((d) => setRefs(d.references))
      .catch(() => {});
  }, [isSignedIn]);

  const guide = INCIDENT_GUIDES.find((g) => g.id === scenarioId) || INCIDENT_GUIDES[0];

  const toggleStep = async (stepId: string) => {
    const key = `${guide.id}:${stepId}`;
    const next = !progress[key];
    setProgress((prev) => ({ ...prev, [key]: next }));
    if (isSignedIn) {
      try {
        await apiRequest('/api/incidents/progress', {
          method: 'PUT',
          body: JSON.stringify({ scenarioId: guide.id, stepId, completed: next }),
        });
      } catch {
        // Keep optimistic UI state softly; notify user
        toast.error('Could not sync checklist step.');
      }
    }
  };

  const completedCount = guide.steps.filter((s) => progress[`${guide.id}:${s.id}`]).length;

  const copySummaryTemplate = () => {
    const text = [
      `Incident Category: ${guide.title}`,
      `Prepared on: ${new Date().toLocaleDateString('en-IN')}`,
      '',
      ...guide.templateHints.map((h) => `${h}: [fill in]`),
      '',
      'Completed steps:',
      ...guide.steps
        .filter((s) => progress[`${guide.id}:${s.id}`])
        .map((s) => `- ${s.title}`),
      '',
      'Note: Prepared with ScamShield for manual submission on https://cybercrime.gov.in/ (ScamShield does not file complaints automatically).',
    ].join('\n');

    navigator.clipboard
      .writeText(text)
      .then(() => toast.success('Summary template copied to clipboard.'))
      .catch(() => toast.error('Could not copy template.'));
  };

  const handleSaveRef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    setSavingRef(true);
    try {
      const res = await apiRequest<{ reference: OfficialComplaintRefDTO }>(
        '/api/incidents/references',
        {
          method: 'POST',
          body: JSON.stringify({
            portalName,
            referenceNumber,
            status: refStatus,
            notes: refNotes,
          }),
        },
      );
      setRefs((prev) => [res.reference, ...prev]);
      setReferenceNumber('');
      setRefNotes('');
      toast.success('Manual complaint reference saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save reference.');
    } finally {
      setSavingRef(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
          Incident Response Center
        </h1>
        <p className="text-sm text-[#B89AA3] mt-1 max-w-3xl">
          Practical, verified safety checklists for six common fraud scenarios.{' '}
          <strong className="text-[#E5CDD4]">
            ScamShield does not itself submit an official police or cybercrime complaint
          </strong>{' '}
          unless an authorized integration is implemented—use the official Indian resources below and track your reference manually.
        </p>
      </div>

      {/* Scenario tabs */}
      <div className="flex flex-wrap gap-1.5">
        {INCIDENT_GUIDES.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setScenarioId(g.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              g.id === scenarioId
                ? 'bg-rose-600 text-white'
                : 'bg-[#1B0C11] text-[#B89AA3] border border-[#381822] hover:text-[#F8ECEF] hover:bg-[#261118]'
            }`}
          >
            {g.shortTitle}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active checklist */}
        <Panel className="lg:col-span-7 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#381822]">
            <div>
              <h2 className="text-lg font-semibold text-[#F8ECEF]">{guide.title}</h2>
              <p className="text-xs text-[#B89AA3] mt-1 max-w-xl leading-relaxed">
                {guide.whenToUse}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono text-sm font-semibold tabular-nums text-rose-400">
                {completedCount}/{guide.steps.length} done
              </div>
              <div className="text-[11px] text-[#8E6E78]">{guide.urgencyLabel}</div>
            </div>
          </div>

          <div className="divide-y divide-[#381822]">
            {guide.steps.map((step) => {
              const checked = Boolean(progress[`${guide.id}:${step.id}`]);
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleStep(step.id)}
                  className="w-full text-left py-4 flex items-start gap-3.5 hover:bg-[#261118]/40 rounded-md px-2 -mx-2 transition-colors"
                >
                  {checked ? (
                    <CheckSquare className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-5 h-5 text-[#8E6E78] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-medium ${
                          checked ? 'line-through text-[#8E6E78]' : 'text-[#F8ECEF]'
                        }`}
                      >
                        {step.title}
                      </span>
                      <span className="text-[11px] text-[#8E6E78]">
                        {step.priority === 'immediate' ? 'Immediate' : step.priority === 'next' ? 'Next' : 'Follow-up'}
                      </span>
                    </div>
                    <p className="text-xs text-[#B89AA3] mt-1 leading-relaxed">{step.detail}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-[#381822] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#8E6E78]">
              {isSignedIn
                ? 'Checklist progress syncs to your account.'
                : 'Sign in to save checklist progress across visits.'}
            </span>
            <Button variant="secondary" size="sm" onClick={copySummaryTemplate}>
              <Copy className="w-3.5 h-3.5" />
              Copy complaint summary template
            </Button>
          </div>
        </Panel>

        {/* Official resources + Manual Complaint Reference Tracker */}
        <div className="lg:col-span-5 space-y-6">
          <Panel className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#F8ECEF]">
              Official Indian reporting resources
            </h2>
            <div className="divide-y divide-[#381822]">
              {OFFICIAL_INDIA_RESOURCES.map((res) => (
                <div key={res.name} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                    >
                      {res.name}
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    {res.phone && (
                      <span className="inline-flex items-center gap-1 font-mono text-sm font-semibold tabular-nums text-[#F8ECEF] shrink-0">
                        <Phone className="w-3.5 h-3.5 text-emerald-400" />
                        {res.phone}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#B89AA3] mt-1 leading-relaxed">{res.summary}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#F8ECEF]">
                Manual complaint reference tracker
              </h2>
              <p className="text-xs text-[#8E6E78] mt-0.5">
                After you file directly on an official portal, record the acknowledgement number privately here.
              </p>
            </div>

            <form onSubmit={handleSaveRef} className="space-y-3">
              <div>
                <FieldLabel htmlFor="ref-portal">Portal / helpline</FieldLabel>
                <Input
                  id="ref-portal"
                  required
                  value={portalName}
                  onChange={(e) => setPortalName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel htmlFor="ref-num">Reference number</FieldLabel>
                  <Input
                    id="ref-num"
                    required
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="e.g., 31204260000123"
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="ref-stat">Status</FieldLabel>
                  <Select
                    id="ref-stat"
                    value={refStatus}
                    onChange={(e) => setRefStatus(e.target.value as OfficialComplaintRefDTO['status'])}
                  >
                    <option value="draft_prepared">Draft prepared</option>
                    <option value="manually_submitted">Manually submitted</option>
                    <option value="under_inquiry">Under inquiry</option>
                    <option value="resolved">Resolved</option>
                  </Select>
                </div>
              </div>
              <Button type="submit" size="sm" disabled={savingRef}>
                {savingRef ? 'Saving…' : 'Save reference'}
              </Button>
            </form>

            {refs.length > 0 && (
              <div className="pt-3 border-t border-[#381822] divide-y divide-[#381822]">
                {refs.map((r) => (
                  <div key={r.id} className="py-2.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono text-[#F8ECEF]">{r.referenceNumber}</span>
                      <span className="text-[#B89AA3]">{r.status.replace('_', ' ')}</span>
                    </div>
                    <div className="text-[#8E6E78] mt-0.5">
                      {r.portalName} · {formatShortDate(r.updatedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
