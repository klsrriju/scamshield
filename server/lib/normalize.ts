import crypto from 'node:crypto';
import type { ExtractedIdentifier, IdentifierType } from '../../src/shared/types.ts';

/**
 * Deterministic normalization for community intelligence matching.
 * Never claims criminality; normalizes formatting variants so repeated
 * submissions of the same phone, email, URL, domain, UPI, or handle match.
 */
export function normalizeIdentifier(type: IdentifierType, raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  switch (type) {
    case 'phone': {
      // Strip whitespace, punctuation, and common prefixes while keeping digits
      const digits = trimmed.replace(/\D/g, '');
      // Normalize 10-digit Indian mobile numbers consistently (or keep country code if longer)
      if (digits.length === 10) return `+91${digits}`;
      if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
      if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
      return trimmed.startsWith('+') ? `+${digits}` : digits;
    }

    case 'email': {
      const lower = trimmed.toLowerCase();
      const atIdx = lower.indexOf('@');
      if (atIdx === -1) return lower;
      let local = lower.slice(0, atIdx);
      const domain = lower.slice(atIdx + 1);
      // Normalize gmail dots and plus-tagging cautiously
      if (domain === 'gmail.com' || domain === 'googlemail.com') {
        local = local.split('+')[0].replace(/\./g, '');
        return `${local}@gmail.com`;
      }
      return `${local}@${domain}`;
    }

    case 'upi': {
      return trimmed.toLowerCase().replace(/\s+/g, '');
    }

    case 'social': {
      return trimmed
        .toLowerCase()
        .replace(/^https?:\/\/(www\.)?(instagram\.com|t\.me|telegram\.me|x\.com|twitter\.com|linkedin\.com\/in)\//, '@')
        .replace(/^@+/, '@')
        .replace(/\/+$/, '');
    }

    case 'domain': {
      try {
        const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        const parsed = new URL(withScheme);
        return parsed.hostname.toLowerCase().replace(/^www\./, '');
      } catch {
        return trimmed.toLowerCase().replace(/^www\./, '').replace(/\/.*$/, '');
      }
    }

    case 'url': {
      try {
        const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        const parsed = new URL(withScheme);
        parsed.hash = '';
        parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
        // Drop common tracking parameters for canonical matching
        for (const key of Array.from(parsed.searchParams.keys())) {
          if (/^(utm_|fbclid|gclid|ref$)/i.test(key)) {
            parsed.searchParams.delete(key);
          }
        }
        parsed.searchParams.sort();
        const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '';
        const search = parsed.searchParams.toString();
        return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${normalizedPath}${search ? `?${search}` : ''}`;
      } catch {
        return trimmed.toLowerCase();
      }
    }
  }
}

/**
 * Masks personal details for public community intelligence views.
 * Domains and public URL hosts stay recognizable (path/query truncated if long).
 */
export function maskIdentifierForPublic(type: IdentifierType, normalized: string): string {
  if (!normalized) return '';
  switch (type) {
    case 'phone': {
      if (normalized.length <= 6) return '***';
      return `${normalized.slice(0, 4)}••••${normalized.slice(-3)}`;
    }
    case 'email': {
      const [local, domain] = normalized.split('@');
      if (!domain) return '***';
      const vis = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
      return `${vis}•••@${domain}`;
    }
    case 'upi': {
      const [user, handle] = normalized.split('@');
      if (!handle) return '***';
      const vis = user.length <= 2 ? user.slice(0, 1) : user.slice(0, 2);
      return `${vis}•••@${handle}`;
    }
    case 'social': {
      const stripped = normalized.replace(/^@/, '');
      if (stripped.length <= 3) return `@${stripped.slice(0, 1)}••`;
      return `@${stripped.slice(0, 2)}•••${stripped.slice(-1)}`;
    }
    case 'domain':
      return normalized;
    case 'url': {
      try {
        const parsed = new URL(normalized);
        const pathPreview = parsed.pathname.length > 24 ? `${parsed.pathname.slice(0, 24)}…` : parsed.pathname;
        return `${parsed.hostname}${pathPreview === '/' ? '' : pathPreview}`;
      } catch {
        return normalized.length > 42 ? `${normalized.slice(0, 42)}…` : normalized;
      }
    }
  }
}

export function detectIdentifierType(raw: string): IdentifierType | 'unknown' {
  const s = raw.trim();
  if (!s) return 'unknown';
  if (/^https?:\/\//i.test(s)) return 'url';
  if (/^[a-z0-9._%+-]+@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|upi|apl|fbl|jupiteraxis|kotak|sbi|hdfcbank|icici|indus|idfcbank|barodampay|pnb|waaxis|wahdfcbank|waicici|wasbi|fakebank|demo\.upi)$/i.test(s)) {
    return 'upi';
  }
  if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) return 'email';
  if (/^[a-z0-9._-]{2,}@[a-z]{2,}$/i.test(s)) return 'upi';
  if (/^@?[a-z0-9._]{3,}$/i.test(s) && s.startsWith('@')) return 'social';
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 10 && digits.length <= 15 && /^[+\d\s().-]+$/.test(s)) return 'phone';
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/.*)?$/i.test(s)) {
    return s.includes('/') ? 'url' : 'domain';
  }
  return 'unknown';
}

export function extractIdentifiersFromText(text: string): ExtractedIdentifier[] {
  const results: ExtractedIdentifier[] = [];
  const seen = new Set<string>();

  const pushUnique = (type: IdentifierType, value: string) => {
    const normalizedValue = normalizeIdentifier(type, value);
    if (!normalizedValue) return;
    const key = `${type}:${normalizedValue}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      type,
      value: value.trim(),
      normalizedValue,
      maskedValue: maskIdentifierForPublic(type, normalizedValue),
    });
  };

  // URLs
  const urlMatches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  for (const m of urlMatches) {
    const clean = m.replace(/[.,;:!?]+$/, '');
    pushUnique('url', clean);
  }

  // UPI handles (avoid double-counting full emails with TLD dots)
  const handleMatches = text.match(/\b[a-z0-9._-]{2,64}@[a-z0-9.-]{2,64}\b/gi) || [];
  for (const m of handleMatches) {
    const lower = m.toLowerCase();
    if (/\.(com|org|net|in|co|io|edu|gov|info|biz|xyz|online|site|me|app|dev)$/i.test(lower)) {
      pushUnique('email', lower);
    } else {
      pushUnique('upi', lower);
    }
  }

  // Phone numbers (international or 10-digit Indian format)
  const phoneMatches = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}\b/g) || [];
  for (const m of phoneMatches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 13 && !/^(19|20)\d{8}$/.test(digits)) {
      pushUnique('phone', m);
    }
  }

  // Social handles prefixed with @
  const socialMatches = text.match(/(?:^|\s)(@[a-z0-9_.-]{3,32})\b/gi) || [];
  for (const m of socialMatches) {
    const trimmed = m.trim();
    if (!trimmed.includes('.') || trimmed.startsWith('@')) {
      pushUnique('social', trimmed);
    }
  }

  return results;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'can', 'will', 'all', 'been', 'they',
  'their', 'into', 'about', 'would', 'there', 'which', 'more', 'also', 'please',
  'just', 'only', 'very', 'dear', 'sir', 'madam', 'hello', 'received', 'message',
]);

export function tokenizeForSimilarity(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(tokens);
}

/**
 * Jaccard token similarity (0..1) used strictly as SUPPORTING EVIDENCE
 * alongside normalized identifiers — never as standalone proof of duplication.
 */
export function computeTextSimilarity(textA: string, textB: string): number {
  const a = tokenizeForSimilarity(textA);
  const b = tokenizeForSimilarity(textB);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const t of a) {
    if (b.has(t)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 1000) / 1000;
}

/**
 * Canonical SHA-256 hash used to catch exact duplicate submissions.
 */
export function computeSubmissionHash(
  category: string,
  description: string,
  normalizedIdentifiers: Array<{ type: IdentifierType; normalizedValue: string }>,
): string {
  const sortedIds = normalizedIdentifiers
    .map((i) => `${i.type}:${i.normalizedValue}`)
    .sort()
    .join('|');
  const compactText = description.toLowerCase().replace(/\s+/g, ' ').trim();
  return crypto
    .createHash('sha256')
    .update(`${category.toLowerCase().trim()}::${sortedIds}::${compactText}`)
    .digest('hex');
}
