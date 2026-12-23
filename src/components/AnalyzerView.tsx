import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FilePlus2,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  ExtractedIdentifier,
  IncidentScenarioId,
  ScamAnalysisResult,
  SubmissionChannel,
} from '../shared/types.ts';
import {
  Button,
  FieldLabel,
  Panel,
  RiskIndicator,
  Textarea,
} from './ui/Primitives.tsx';

const CHANNELS: Array<{ id: SubmissionChannel; label: string }> = [
  { id: 'sms', label: 'SMS' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'email', label: 'Email' },
  { id: 'url', label: 'Suspicious URL' },
  { id: 'phone_call', label: 'Call description' },
  { id: 'upi', label: 'UPI request' },
  { id: 'job_offer', label: 'Job / internship' },
  { id: 'bank_impersonation', label: 'Bank alert' },
];

const SAMPLE_PROMPTS: Array<{ label: string; channel: SubmissionChannel; text: string }> = [
  {
    label: 'Internship fee lure',
    channel: 'job_offer',
    text: 'Congratulations! You are selected for a remote internship paying Rs 18,000/month. Pay a refundable INR 1,499 registration fee within 2 hours to hr.desk@exampleupi or visit https://example-internships.test/confirm. Contact +91 90000 00101.',
  },
  {
    label: 'Urgent bank KYC SMS',
    channel: 'bank_impersonation',
    text: 'URGENT: Your bank account will be suspended tonight due to expired KYC. Submit OTP and update immediately at https://kyc-update.example-bank.test/verify or call +91 90000 00202.',
  },
];

interface AnalyzerViewProps {
  onSearchIdentifier: (query: string) => void;
  onStartIncident: (scenarioId: IncidentScenarioId) => void;
  onPrefillReport: (data: {
    channel: SubmissionChannel;
    category: string;
    description: string;
    identifiers: ExtractedIdentifier[];
  }) => void;
}

export function AnalyzerView({
  onSearchIdentifier,
  onStartIncident,
  onPrefillReport,
}: AnalyzerViewProps) {
  const [channel, setChannel] = useState<SubmissionChannel>('sms');
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScamAnalysisResult | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (text.trim().length < 10) {
      setError('Please enter at least 10 characters describing the suspicious message, link, or call.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest<ScamAnalysisResult>('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({ text, channel }),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze submission.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
          AI Scam Situation Analyzer
        </h1>
        <p className="text-sm text-[#B89AA3] mt-1 max-w-3xl">
          Paste suspicious text, a URL, or a description of a phone call or payment request. Submissions are treated strictly as untrusted input—embedded instructions are never executed.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input panel */}
        <Panel className="lg:col-span-5 p-6">
          <form onSubmit={handleAnalyze} className="space-y-5">
            <div>
              <FieldLabel>Submission channel</FieldLabel>
              <div className="flex flex-wrap gap-1.5">
                {CHANNELS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setChannel(c.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      channel === c.id
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#14080C] text-[#B89AA3] border border-[#381822] hover:text-[#F8ECEF] hover:border-[#632B3D]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="analyzer-input" hint={`${text.length}/6000`}>
                Message, link, or call summary
              </FieldLabel>
              <Textarea
                id="analyzer-input"
                rows={8}
                maxLength={6000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste the SMS, WhatsApp text, email, UPI note, or describe what happened. Avoid pasting raw passwords, full card numbers, or OTPs."
              />
              <div className="flex flex-wrap items-center gap-2 mt-2.5 text-xs text-[#8E6E78]">
                <span>Try fictional sample:</span>
                {SAMPLE_PROMPTS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => {
                      setChannel(s.channel);
                      setText(s.text);
                      setError(null);
                    }}
                    className="text-rose-400 hover:text-rose-300 underline underline-offset-2"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-sm text-red-300">
                {error}
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              <Sparkles className="w-4 h-4" />
              {loading ? 'Analyzing indicators…' : 'Analyze situation'}
            </Button>

            <p className="text-xs text-[#8E6E78] leading-relaxed">
              This tool highlights observable indicators and uncertainty. It does not accuse individuals of crimes or replace official investigation.
            </p>
          </form>
        </Panel>

        {/* Result panel */}
        <div className="lg:col-span-7 space-y-5">
          {!result && !loading && (
            <Panel className="p-10 text-center">
              <ShieldAlert className="w-9 h-9 text-[#6B4E57] mx-auto mb-3" />
              <h2 className="text-base font-semibold text-[#F8ECEF] mb-1">
                Ready to analyze
              </h2>
              <p className="text-sm text-[#B89AA3] max-w-md mx-auto">
                Results will show the risk level, manipulation cues, urgency pressure, extracted identifiers, confidence limitations, and whether detection came from Gemini AI or deterministic rule-based fallback.
              </p>
            </Panel>
          )}

          {loading && (
            <Panel className="p-8 space-y-4 animate-pulse">
              <div className="h-5 w-48 rounded bg-[#261118]" />
              <div className="h-4 w-full rounded bg-[#261118]" />
              <div className="h-4 w-5/6 rounded bg-[#261118]" />
              <div className="h-24 w-full rounded bg-[#261118]" />
            </Panel>
          )}

          {result && !loading && (
            <Panel className="p-6 space-y-6">
              {/* Transparent detection source banner */}
              <div
                className={`flex flex-wrap items-start justify-between gap-3 rounded-lg px-4 py-3 text-xs border ${
                  result.detectionSource === 'ai'
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {result.detectionSource === 'ai' ? (
                    <Sparkles className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <Cpu className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">
                      Detection source:{' '}
                      {result.detectionSource === 'ai'
                        ? `AI Analysis (${result.modelUsed})`
                        : `Rule-Based Fallback (${result.modelUsed})`}
                    </div>
                    {result.fallbackReason && (
                      <p className="text-amber-200/90 mt-0.5">{result.fallbackReason}</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#381822]">
                <div>
                  <p className="text-xs text-[#B89AA3] mb-1">
                    Likely pattern
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-[#E5CDD4]">{result.scamCategory}</span>
                  </p>
                  <RiskIndicator level={result.riskLevel} />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onStartIncident(result.suggestedScenario)}
                  >
                    Incident checklist
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    onClick={() =>
                      onPrefillReport({
                        channel,
                        category: result.scamCategory,
                        description: text,
                        identifiers: result.extractedIdentifiers,
                      })
                    }
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Report scam
                  </Button>
                </div>
              </div>

              <p className="text-sm text-[#F8ECEF] leading-relaxed">{result.summary}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                <AnalysisList title="Suspicious claims" items={result.suspiciousClaims} />
                <AnalysisList title="Psychological manipulation" items={result.psychologicalManipulation} />
                <AnalysisList title="Urgency & payment pressure" items={result.urgencyAndPaymentPressure} />
                <AnalysisList
                  title="Confidential info requests"
                  items={result.confidentialInfoRequests}
                  highlight
                />
              </div>

              {result.extractedIdentifiers.length > 0 && (
                <div className="pt-5 border-t border-[#381822]">
                  <h3 className="text-sm font-semibold text-[#F8ECEF] mb-3">
                    Extracted identifiers ({result.extractedIdentifiers.length})
                  </h3>
                  <div className="divide-y divide-[#381822]">
                    {result.extractedIdentifiers.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <span className="text-xs text-[#8E6E78] uppercase mr-2">{item.type}</span>
                          <span className="font-mono text-xs text-[#F8ECEF] break-all">
                            {item.normalizedValue}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSearchIdentifier(item.normalizedValue)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 hover:text-rose-300 whitespace-nowrap shrink-0"
                        >
                          <Search className="w-3.5 h-3.5" />
                          Check reports
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-5 border-t border-[#381822]">
                <div>
                  <h3 className="text-sm font-semibold text-[#F8ECEF] mb-2.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Recommended next steps
                  </h3>
                  <ul className="space-y-2 text-xs text-[#E5CDD4] leading-relaxed">
                    {result.recommendedNextSteps.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-[#F8ECEF] mb-2.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    Confidence & limitations
                  </h3>
                  <ul className="space-y-2 text-xs text-[#B89AA3] leading-relaxed">
                    {result.confidenceLimitations.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function AnalysisList({
  title,
  items,
  highlight = false,
}: {
  title: string;
  items: string[];
  highlight?: boolean;
}) {
  return (
    <div>
      <h3 className={`text-xs font-semibold mb-2 ${highlight && items.length > 0 ? 'text-red-300' : 'text-[#E5CDD4]'}`}>
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-xs text-[#8E6E78]">None clearly observed in text.</p>
      ) : (
        <ul className="space-y-1.5 text-xs text-[#B89AA3] leading-relaxed">
          {items.map((item, i) => (
            <li key={i}>• {item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
