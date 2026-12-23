import React, { useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Phone,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { CrimsonAmbientCanvas } from './three/CrimsonAmbientCanvas.tsx';
import { CrimsonShieldScene } from './three/CrimsonShieldScene.tsx';
import { Button, TiltCard } from './ui/Primitives.tsx';

interface LandingViewProps {
  isSignedIn: boolean;
  onEnterWorkspace: (view: string, scope?: 'live' | 'demo') => void;
  onOpenAuth: () => void;
}

const PRISM_IMG = '/src/assets/images/safety_verification_prism_1798019832341.jpg';

export function LandingView({ isSignedIn, onEnterWorkspace, onOpenAuth }: LandingViewProps) {
  const [prismErr, setPrismErr] = useState(false);

  return (
    <div className="relative min-h-screen bg-[#0D0608] text-[#F8ECEF] flex flex-col">
      <CrimsonAmbientCanvas />
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-30 bg-[#0D0608]/92 backdrop-blur-md border-b border-[#381822]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-display font-bold tracking-tight text-[#F8ECEF] whitespace-nowrap shrink-0"
          >
            ScamShield
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B89AA3]">
            <button
              onClick={() => onEnterWorkspace('analyzer', 'live')}
              className="hover:text-[#F8ECEF] transition-colors whitespace-nowrap shrink-0"
            >
              Analyzer
            </button>
            <button
              onClick={() => onEnterWorkspace('search', 'demo')}
              className="hover:text-[#F8ECEF] transition-colors whitespace-nowrap shrink-0"
            >
              Search
            </button>
            <button
              onClick={() => onEnterWorkspace('incidents', 'live')}
              className="hover:text-[#F8ECEF] transition-colors whitespace-nowrap shrink-0"
            >
              Incident Guide
            </button>
            <button
              onClick={() => onEnterWorkspace('dashboard', 'demo')}
              className="hover:text-[#F8ECEF] transition-colors whitespace-nowrap shrink-0"
            >
              Demo Sandbox
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <Button
              size="sm"
              onClick={() => (isSignedIn ? onEnterWorkspace('dashboard', 'live') : onOpenAuth())}
            >
              {isSignedIn ? 'Open workspace' : 'Sign in'}
            </Button>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10 flex-1">
        {/* Hero section */}
        <section className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-rose-400 mb-4">
                Community scam intelligence & incident response
              </p>
              <h1 className="font-display font-bold tracking-tight text-[#F8ECEF] text-balance text-4xl sm:text-5xl leading-[1.1] mb-6">
                Verify suspicious messages before you click or pay.
              </h1>
              <p className="text-base sm:text-lg text-[#B89AA3] leading-relaxed max-w-xl mb-8">
                ScamShield helps everyday users inspect SMS, WhatsApp, email, UPI, and job offers, check recurring identifiers with honest independent-versus-duplicate counts, and follow calm, verified recovery steps.
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-8">
                <Button size="lg" onClick={() => onEnterWorkspace('analyzer', 'live')}>
                  Analyze a suspicious message
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => onEnterWorkspace('dashboard', 'demo')}
                >
                  Explore fictional demo
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#B89AA3] pt-6 border-t border-[#381822]">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-rose-400" />
                  India cybercrime helpline: <strong className="font-mono tabular-nums text-[#F8ECEF]">1930</strong>
                </span>
                <span aria-hidden="true">·</span>
                <a
                  href="https://cybercrime.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#E5CDD4] hover:text-rose-400 transition-colors"
                >
                  cybercrime.gov.in
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-6 flex animate-rise-3d">
              <div className="relative w-full rounded-2xl overflow-hidden border border-[#4A202E] bg-[#110609] min-h-[360px] lg:min-h-[430px] shadow-[0_24px_60px_-24px_rgba(225,29,72,0.35)]">
                <CrimsonShieldScene />
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities list (asymmetric, clean hairline dividers) */}
        <section className="border-t border-[#381822] bg-[#12070A]">
          <div className="max-w-7xl mx-auto px-6 py-20">
            <div className="max-w-2xl mb-14">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8ECEF] text-balance mb-3">
                Designed for clarity, privacy, and honest evidence.
              </h2>
              <p className="text-sm sm:text-base text-[#B89AA3] leading-relaxed">
                Community reports are separated from external threat intelligence, duplicate submissions never inflate counts, and unavailable external APIs are never presented as safe.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 perspective-stage">
              <TiltCard className="p-6">
                <h3 className="text-base font-semibold text-[#F8ECEF] mb-2">
                  01. AI analysis with transparent fallback
                </h3>
                <p className="text-sm text-[#B89AA3] leading-relaxed">
                  Structured triage extracts manipulation pressure, urgency cues, and identifiers via Gemini AI, falling back to deterministic rules when unavailable—always labeling the source clearly.
                </p>
              </TiltCard>
              <TiltCard className="p-6">
                <h3 className="text-base font-semibold text-[#F8ECEF] mb-2">
                  02. Independent vs. duplicate counts
                </h3>
                <p className="text-sm text-[#B89AA3] leading-relaxed">
                  Phone numbers, UPI IDs, emails, and URLs are normalized. Exact duplicates are caught and separated so repeated submissions never overstate independent reports.
                </p>
              </TiltCard>
              <TiltCard className="p-6">
                <h3 className="text-base font-semibold text-[#F8ECEF] mb-2">
                  03. Consented threat-intel checks
                </h3>
                <p className="text-sm text-[#B89AA3] leading-relaxed">
                  VirusTotal and Google Safe Browsing checks run only after explicit consent and SSRF safety filtering, distinguishing unavailable, error, no-match, and confirmed threat matches.
                </p>
              </TiltCard>
            </div>
          </div>
        </section>

        {/* Incident response highlight */}
        <section className="max-w-7xl mx-auto px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden border border-[#381822] bg-[#16090D] aspect-[4/3]">
                {!prismErr ? (
                  <img
                    src={PRISM_IMG}
                    alt="Precision brushed-slate compass and frosted glass prism on a deep navy desk"
                    referrerPolicy="no-referrer"
                    onError={() => setPrismErr(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#1B0C11]">
                    <ShieldCheck className="w-12 h-12 text-rose-400" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8ECEF] text-balance mb-4">
                Six guided response checklists when minutes matter.
              </h2>
              <p className="text-sm sm:text-base text-[#B89AA3] leading-relaxed mb-6 max-w-2xl">
                Whether you received a suspicious internship fee demand, approved an unexpected UPI collect request, or shared an OTP, work through practical step-by-step checklists and copy a clean summary for official reporting.
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-[#E5CDD4] mb-8">
                <span>Job & internship offers</span>
                <span aria-hidden="true" className="text-[#6B4E57]">·</span>
                <span>UPI & payments</span>
                <span aria-hidden="true" className="text-[#6B4E57]">·</span>
                <span>Bank impersonation</span>
                <span aria-hidden="true" className="text-[#6B4E57]">·</span>
                <span>Phishing links</span>
                <span aria-hidden="true" className="text-[#6B4E57]">·</span>
                <span>Account compromise</span>
                <span aria-hidden="true" className="text-[#6B4E57]">·</span>
                <span>Personal info exposure</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={() => onEnterWorkspace('incidents', 'live')}>
                  Open incident response center
                </Button>
                <Button variant="ghost" onClick={() => onEnterWorkspace('search', 'demo')}>
                  <Search className="w-4 h-4" />
                  Try identifier search (demo)
                </Button>
              </div>
              <p className="text-xs text-[#8E6E78] mt-5">
                Notice: ScamShield does not submit official police or cybercrime complaints on your behalf unless an authorized integration is implemented.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-[#381822] bg-[#12070A]">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#8E6E78]">
          <div>
            <span className="font-semibold text-[#E5CDD4]">ScamShield</span> — Neutral community scam intelligence and prevention platform.
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://cybercrime.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#E5CDD4] transition-colors"
            >
              National Cyber Crime Portal
            </a>
            <a
              href="https://rbikehtahai.rbi.org.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#E5CDD4] transition-colors"
            >
              RBI Fraud Awareness
            </a>
            <span>Helpline: 1930</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
