import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, getAuthToken } from '../lib/api.ts';
import { SCAM_CATEGORIES } from '../shared/incidentGuides.ts';
import type {
  AdminDuplicateAlertDTO,
  ExtractedIdentifier,
  IdentifierType,
  IncidentMatchDTO,
  ScamReportDTO,
  SubmissionChannel,
} from '../shared/types.ts';
import {
  Button,
  FieldLabel,
  Input,
  Panel,
  Select,
  StatusText,
  Textarea,
} from './ui/Primitives.tsx';

interface ReportViewProps {
  scope: 'live' | 'demo';
  onScopeChange: (s: 'live' | 'demo') => void;
  isSignedIn: boolean;
  onRequireAuth: () => void;
  prefill?: {
    channel?: SubmissionChannel;
    category?: string;
    description?: string;
    identifiers?: ExtractedIdentifier[];
  } | null;
  onClearPrefill?: () => void;
  onNavigate: (view: string, payload?: { query?: string; scope?: 'live' | 'demo' }) => void;
}

const IDENTIFIER_TYPES: Array<{ value: IdentifierType; label: string; placeholder: string }> = [
  { value: 'phone', label: 'Phone number', placeholder: '+91 98765 43210' },
  { value: 'upi', label: 'UPI ID', placeholder: 'name@okbank' },
  { value: 'url', label: 'URL', placeholder: 'https://example.test/verify' },
  { value: 'domain', label: 'Domain', placeholder: 'example.test' },
  { value: 'email', label: 'Email address', placeholder: 'sender@example.test' },
  { value: 'social', label: 'Social handle', placeholder: '@username' },
];

export function ReportView({
  scope,
  onScopeChange,
  isSignedIn,
  onRequireAuth,
  prefill,
  onClearPrefill,
  onNavigate,
}: ReportViewProps) {
  const [targetScope, setTargetScope] = useState<'live' | 'demo'>(scope);
  const [category, setCategory] = useState(prefill?.category || SCAM_CATEGORIES[0]);
  const [channel, setChannel] = useState<SubmissionChannel>(prefill?.channel || 'whatsapp');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState(prefill?.description || '');
  const [incidentDate, setIncidentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [officialRef, setOfficialRef] = useState('');
  const [identifiers, setIdentifiers] = useState<Array<{ type: IdentifierType; rawValue: string }>>(
    prefill?.identifiers && prefill.identifiers.length > 0
      ? prefill.identifiers.map((i) => ({ type: i.type, rawValue: i.value }))
      : [{ type: 'phone', rawValue: '' }],
  );
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    report: ScamReportDTO;
    classification: 'independent' | 'exact_duplicate' | 'related_independent';
    matchesFound: IncidentMatchDTO[];
    evidenceStatus?: string;
    adminAlert?: AdminDuplicateAlertDTO | null;
  } | null>(null);

  if (!isSignedIn) {
    return (
      <Panel className="p-10 text-center max-w-xl mx-auto mt-8">
        <h1 className="font-display text-xl font-bold text-[#F8ECEF] mb-2">
          Sign in required to file a report
        </h1>
        <p className="text-sm text-[#B89AA3] mb-6 leading-relaxed">
          Authentication helps prevent spam, enables duplicate vs. independent accounting, and lets you withdraw or manage your own reports later.
        </p>
        <Button onClick={onRequireAuth}>Sign in or create account</Button>
      </Panel>
    );
  }

  const addIdentifierRow = () => {
    if (identifiers.length >= 12) return;
    setIdentifiers((prev) => [...prev, { type: 'upi', rawValue: '' }]);
  };

  const removeIdentifierRow = (idx: number) => {
    setIdentifiers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setEvidenceFile(null);
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'];
    if (!allowed.includes(file.type)) {
      setError('Unsupported file type. Allowed: PNG, JPG, WebP, PDF, or plain text (.txt).');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File exceeds the 5 MB limit.');
      e.target.value = '';
      return;
    }
    setError(null);
    setEvidenceFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedIds = identifiers.filter((i) => i.rawValue.trim().length >= 2);
    if (cleanedIds.length === 0) {
      setError('Add at least one phone number, email, URL, domain, UPI ID, or social handle.');
      return;
    }
    if (!consent) {
      setError('Please confirm the privacy and neutrality statement before submitting.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{
        report: ScamReportDTO;
        classification: 'independent' | 'exact_duplicate' | 'related_independent';
        matchesFound: IncidentMatchDTO[];
        adminAlert?: AdminDuplicateAlertDTO | null;
      }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          category,
          channel,
          title,
          description,
          incidentDate,
          officialReferenceNumber: officialRef.trim() || null,
          consentAccepted: true,
          identifiers: cleanedIds,
          scope: targetScope,
        }),
      });
      onScopeChange(targetScope);

      let evidenceStatus: string | undefined;
      if (evidenceFile) {
        const fd = new FormData();
        fd.append('file', evidenceFile);
        const token = getAuthToken();
        const evResp = await fetch(`/api/reports/${res.report.id}/evidence`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: fd,
        });
        if (!evResp.ok) {
          const evData = (await evResp.json().catch(() => ({}))) as { error?: string };
          evidenceStatus = `Report saved, but evidence upload failed: ${evData.error || 'Unknown error'}`;
        } else {
          evidenceStatus = 'Supporting evidence uploaded and restricted to you and moderators.';
        }
      }

      setCreatedResult({ ...res, evidenceStatus });
      onClearPrefill?.();
      toast.success(
        targetScope === 'demo'
          ? 'Saved to Demo Sandbox database.'
          : 'Saved to Live Workspace database.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setLoading(false);
    }
  };

  if (createdResult) {
    return (
      <div className="max-w-3xl space-y-6">
        <Panel className="p-7 space-y-5">
          <div className="flex items-start gap-3">
            {createdResult.classification === 'exact_duplicate' ? (
              <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div>
              <h1 className="font-display text-xl font-bold text-[#F8ECEF]">
                {createdResult.classification === 'exact_duplicate'
                  ? 'Logged as duplicate / repeat submission'
                  : createdResult.classification === 'related_independent'
                    ? 'Logged as related independent report'
                    : 'Report recorded in Live Workspace'}
              </h1>
              <p className="text-sm text-[#B89AA3] mt-1">
                {createdResult.classification === 'exact_duplicate'
                  ? 'Our matcher found a prior matching submission. This entry is saved for traceability, and is excluded from the independent report count.'
                  : createdResult.classification === 'related_independent'
                    ? 'One or more normalized identifiers match prior submissions. Supporting similarity is shown below without making legal accusations.'
                    : 'Your report starts with neutral status "Unverified" and keeps personal details masked publicly.'}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#381822] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#B89AA3]">
            <span>Report #{createdResult.report.id}</span>
            <span aria-hidden="true">·</span>
            <span>{createdResult.report.category}</span>
            <span aria-hidden="true">·</span>
            <StatusText status={createdResult.report.neutralStatus} />
          </div>

          {createdResult.evidenceStatus && (
            <div className="rounded-lg bg-[#14080C] border border-[#381822] px-4 py-3 text-xs text-[#E5CDD4]">
              {createdResult.evidenceStatus}
            </div>
          )}

          {createdResult.adminAlert && (
            <div
              className={`rounded-lg px-4 py-3 text-xs border ${
                createdResult.adminAlert.emailStatus === 'sent'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <div className="font-semibold mb-0.5">
                Admin review notification ({createdResult.adminAlert.emailStatus})
              </div>
              <p className="opacity-90 leading-relaxed">
                {createdResult.adminAlert.emailStatus === 'sent'
                  ? `An email asking for Safe vs. Scam feedback was sent to ${createdResult.adminAlert.recipientEmail}.`
                  : createdResult.adminAlert.emailNote}
              </p>
            </div>
          )}

          {createdResult.matchesFound.length > 0 && (
            <div className="pt-4 border-t border-[#381822]">
              <h2 className="text-sm font-semibold text-[#F8ECEF] mb-3">
                Detected overlaps ({createdResult.matchesFound.length})
              </h2>
              <div className="divide-y divide-[#381822]">
                {createdResult.matchesFound.map((m) => (
                  <div key={m.id} className="py-2.5 text-xs">
                    <div className="font-medium text-[#F8ECEF]">
                      {m.matchType.replace('_', ' ')} with Report #{m.matchedReportId}
                      {m.matchedReportTitle ? ` — ${m.matchedReportTitle}` : ''}
                    </div>
                    <p className="text-[#B89AA3] mt-0.5">{m.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setCreatedResult(null);
                setTitle('');
                setDescription('');
                setEvidenceFile(null);
                setConsent(false);
                setIdentifiers([{ type: 'phone', rawValue: '' }]);
              }}
            >
              Submit another report
            </Button>
            <Button
              onClick={() => {
                const first = createdResult.report.identifiers[0]?.normalizedValue;
                onNavigate('search', first ? { query: first } : undefined);
              }}
            >
              View in identifier search
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
          ScamTrace Community Report
        </h1>
        <p className="text-sm text-[#B89AA3] mt-1">
          Submit objective details to help others recognize repeated patterns. Reports enter the Live Workspace with neutral status and masked public identifiers.
        </p>
      </div>

      <Panel className="p-6 sm:p-7">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="rep-cat">Category</FieldLabel>
              <Select id="rep-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                {SCAM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="rep-chan">Channel</FieldLabel>
              <Select
                id="rep-chan"
                value={channel}
                onChange={(e) => setChannel(e.target.value as SubmissionChannel)}
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS</option>
                <option value="email">Email</option>
                <option value="phone_call">Phone call</option>
                <option value="upi">UPI app</option>
                <option value="url">Website / URL</option>
                <option value="job_offer">Job / internship portal</option>
                <option value="bank_impersonation">Bank impersonation</option>
              </Select>
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="rep-title">Short summary title</FieldLabel>
            <Input
              id="rep-title"
              required
              minLength={5}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Upfront registration fee requested for remote internship"
            />
          </div>

          <div>
            <FieldLabel htmlFor="rep-desc" hint="Do not include your own passwords, OTPs, or home address">
              What happened
            </FieldLabel>
            <Textarea
              id="rep-desc"
              required
              rows={5}
              minLength={15}
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the sequence of events objectively without defamatory labels."
            />
          </div>

          {/* Identifiers */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <FieldLabel hint="Normalized automatically for duplicate detection">
                Reported identifiers
              </FieldLabel>
              <Button type="button" variant="ghost" size="sm" onClick={addIdentifierRow}>
                <Plus className="w-3.5 h-3.5" />
                Add identifier
              </Button>
            </div>

            {identifiers.map((row, idx) => {
              const meta = IDENTIFIER_TYPES.find((t) => t.value === row.type) || IDENTIFIER_TYPES[0];
              return (
                <div key={idx} className="flex flex-col sm:flex-row gap-2.5">
                  <div className="sm:w-44 shrink-0">
                    <Select
                      aria-label={`Identifier type ${idx + 1}`}
                      value={row.type}
                      onChange={(e) =>
                        setIdentifiers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, type: e.target.value as IdentifierType } : item,
                          ),
                        )
                      }
                    >
                      {IDENTIFIER_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Input
                    aria-label={`Identifier value ${idx + 1}`}
                    value={row.rawValue}
                    onChange={(e) =>
                      setIdentifiers((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, rawValue: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder={meta.placeholder}
                    className="font-mono text-xs"
                  />
                  {identifiers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeIdentifierRow(idx)}
                      aria-label="Remove identifier"
                      className="px-3 py-2 rounded-lg text-[#8E6E78] hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="rep-date">Incident date</FieldLabel>
              <Input
                id="rep-date"
                type="date"
                required
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="rep-ref" hint="Optional">
                Official complaint ref (e.g. 1930 / portal)
              </FieldLabel>
              <Input
                id="rep-ref"
                maxLength={100}
                value={officialRef}
                onChange={(e) => setOfficialRef(e.target.value)}
                placeholder="Kept private to you & moderators"
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="rep-evidence" hint="Optional · PNG/JPG/WebP/PDF/TXT · Max 5 MB">
              Supporting evidence attachment
            </FieldLabel>
            <label
              htmlFor="rep-evidence"
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#14080C] border border-dashed border-[#592637] hover:border-rose-500 cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2 text-xs text-[#B89AA3] truncate">
                <Upload className="w-4 h-4 shrink-0" />
                {evidenceFile
                  ? `${evidenceFile.name} (${Math.round(evidenceFile.size / 1024)} KB)`
                  : 'Choose redacted screenshot or document (never upload raw government IDs)'}
              </span>
              <input
                id="rep-evidence"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf,.txt"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <label className="flex items-start gap-3 text-xs text-[#B89AA3] leading-relaxed cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-rose-600 rounded"
            />
            <span>
              I confirm this submission describes an event I genuinely experienced or observed, excludes unnecessary private personal information (addresses, passwords, OTPs), and I understand community reports are labeled neutrally rather than as criminal accusations.
            </span>
          </label>

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-sm text-red-300">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-[#B89AA3]">
              <span>Save to database:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#14080C] border border-[#381822]">
                <button
                  type="button"
                  onClick={() => setTargetScope('live')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    targetScope === 'live'
                      ? 'bg-rose-600 text-white'
                      : 'text-[#B89AA3] hover:text-[#F8ECEF]'
                  }`}
                >
                  Live
                </button>
                <button
                  type="button"
                  onClick={() => setTargetScope('demo')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    targetScope === 'demo'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-[#B89AA3] hover:text-[#F8ECEF]'
                  }`}
                >
                  Demo
                </button>
              </div>
            </div>
            <Button type="submit" disabled={loading} size="lg">
              {loading ? 'Submitting…' : `Save report to ${targetScope === 'demo' ? 'Demo' : 'Live'} DB`}
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
