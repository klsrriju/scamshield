import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { NeutralReportStatus, RiskLevel, ThreatIntelStatus } from '../../shared/types.ts';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80 disabled:opacity-50 disabled:cursor-not-allowed';

  const variants = {
    primary: 'bg-rose-600 text-white hover:bg-rose-500 active:bg-rose-700',
    secondary:
      'bg-[#261118] text-[#F8ECEF] border border-[#4A202E] hover:bg-[#2E141D] hover:border-[#632B3D]',
    ghost: 'text-[#B89AA3] hover:text-[#F8ECEF] hover:bg-[#261118]',
    danger:
      'bg-red-500/10 text-red-300 border border-red-500/30 hover:bg-red-500/20 hover:text-red-200',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-sm',
  };

  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Panel({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`bg-[#1B0C11] border border-[#381822] rounded-xl ${className}`}>
      {children}
    </div>
  );
}

/**
 * Interactive 3D perspective card with subtle cursor-tracked tilt and crimson specular sheen.
 * Automatically stays flat when prefers-reduced-motion is enabled.
 */
export function TiltCard({
  className = '',
  maxTilt = 6,
  children,
}: {
  className?: string;
  maxTilt?: number;
  children: React.ReactNode;
}) {
  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * maxTilt * 2;
    const ry = (px - 0.5) * maxTilt * 2;
    el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
    el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`;
  };

  const handleLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0px)';
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`card-3d bg-[#1B0C11] border border-[#381822] rounded-xl ${className}`}
    >
      {children}
    </div>
  );
}

export function Input({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-lg bg-[#14080C] border border-[#4A202E] px-3.5 py-2.5 text-sm text-[#F8ECEF] placeholder:text-[#8E6E78] focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-colors ${className}`}
      {...props}
    />
  );
}

export function Textarea({
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full rounded-lg bg-[#14080C] border border-[#4A202E] px-3.5 py-2.5 text-sm text-[#F8ECEF] placeholder:text-[#8E6E78] focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-colors leading-relaxed ${className}`}
      {...props}
    />
  );
}

export function Select({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded-lg bg-[#14080C] border border-[#4A202E] px-3.5 py-2.5 text-sm text-[#F8ECEF] focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-colors ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-sm font-medium text-[#E5CDD4]">
        {children}
      </label>
      {hint && <span className="text-xs text-[#8E6E78]">{hint}</span>}
    </div>
  );
}

/**
 * Unboxed neutral status indicator pairing icon + text (never color-only, never pill clutter).
 */
export function StatusText({ status }: { status: NeutralReportStatus | string }) {
  switch (status) {
    case 'Officially Confirmed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Evidence Supported':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Multiple Reports Received':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Disputed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-400 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Under Review':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B89AA3] whitespace-nowrap">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{status || 'Unverified'}</span>
        </span>
      );
  }
}

export function RiskIndicator({ level }: { level: RiskLevel }) {
  const map: Record<RiskLevel, { label: string; cls: string; icon: React.ReactNode }> = {
    high: {
      label: 'High caution advised',
      cls: 'text-red-400',
      icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
    },
    moderate: {
      label: 'Moderate caution indicators',
      cls: 'text-amber-400',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
    },
    low: {
      label: 'Limited indicators found',
      cls: 'text-emerald-400',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
    },
    uncertain: {
      label: 'Uncertain — verify manually',
      cls: 'text-[#B89AA3]',
      icon: <HelpCircle className="w-4 h-4 shrink-0" />,
    },
  };
  const item = map[level] || map.uncertain;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${item.cls}`}>
      {item.icon}
      <span>{item.label}</span>
    </span>
  );
}

export function ThreatStatusText({ status }: { status: ThreatIntelStatus }) {
  switch (status) {
    case 'threat_match':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>Threat match</span>
        </span>
      );
    case 'no_matches':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>No matches found (not proof of safety)</span>
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>API error — check failed</span>
        </span>
      );
    case 'unavailable':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B89AA3] whitespace-nowrap">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Service unavailable</span>
        </span>
      );
  }
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="w-11 h-11 rounded-xl bg-[#261118] border border-[#4A202E] flex items-center justify-center text-[#B89AA3] mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[#F8ECEF] mb-1.5">{title}</h3>
      <p className="text-sm text-[#B89AA3] max-w-md mb-5 leading-relaxed">{description}</p>
      {action}
    </div>
  );
}

export function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-14 rounded-lg bg-[#261118]/70 border border-[#381822]" />
      ))}
    </div>
  );
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
