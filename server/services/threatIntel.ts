import { normalizeIdentifier } from '../lib/normalize.ts';
import { validatePublicUrlForExternalCheck } from '../lib/security.ts';
import type { ThreatIntelCheckResult } from '../../src/shared/types.ts';

/**
 * Returns provider configuration status without exposing secret values.
 */
export function getThreatIntelAvailability() {
  return {
    virustotal: Boolean(process.env.VIRUSTOTAL_API_KEY?.trim()),
    google_safe_browsing: Boolean(process.env.GOOGLE_SAFE_BROWSING_API_KEY?.trim()),
  };
}

/**
 * Checks a consented public URL against VirusTotal v3 API when configured.
 * Strictly distinguishes: unavailable | error | no_matches | threat_match.
 * Never treats missing/unavailable results as proof a URL is safe.
 */
export async function checkVirusTotal(rawUrl: string): Promise<ThreatIntelCheckResult> {
  const checkedAt = new Date().toISOString();
  const urlCheck = validatePublicUrlForExternalCheck(rawUrl);
  if (!urlCheck.ok) {
    return {
      provider: 'virustotal',
      normalizedUrl: rawUrl.trim(),
      status: 'error',
      summary: `Blocked before external request: ${urlCheck.reason}`,
      indicators: [],
      checkedAt,
      caveat: 'Only public http/https URLs can be sent to external threat-intelligence services.',
    };
  }

  const normalizedUrl = normalizeIdentifier('url', urlCheck.parsed.toString());
  const apiKey = process.env.VIRUSTOTAL_API_KEY?.trim();

  if (!apiKey) {
    return {
      provider: 'virustotal',
      normalizedUrl,
      status: 'unavailable',
      summary: 'VirusTotal API key is not configured on the server.',
      indicators: [],
      checkedAt,
      caveat: 'Service unavailable does NOT mean this URL is safe.',
    };
  }

  try {
    // VirusTotal URL identifier uses base64url encoding without padding
    const urlId = Buffer.from(normalizedUrl).toString('base64url');
    const resp = await fetch(`https://www.virustotal.com/api/v3/urls/${urlId}`, {
      method: 'GET',
      headers: { 'x-apikey': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });

    if (resp.status === 404) {
      return {
        provider: 'virustotal',
        normalizedUrl,
        status: 'no_matches',
        summary: 'No existing VirusTotal scan record was found for this exact URL.',
        indicators: [],
        checkedAt,
        caveat: 'No existing record does NOT prove a URL is safe. Brand-new phishing URLs often have no prior scans.',
      };
    }

    if (!resp.ok) {
      return {
        provider: 'virustotal',
        normalizedUrl,
        status: 'error',
        summary: `VirusTotal returned HTTP ${resp.status}.`,
        indicators: [],
        checkedAt,
        caveat: 'An API error does NOT indicate safety.',
      };
    }

    const data = (await resp.json()) as {
      data?: {
        attributes?: {
          last_analysis_stats?: {
            malicious?: number;
            suspicious?: number;
            harmless?: number;
            undetected?: number;
          };
          categories?: Record<string, string>;
        };
      };
    };

    const stats = data.data?.attributes?.last_analysis_stats;
    const malicious = stats?.malicious ?? 0;
    const suspicious = stats?.suspicious ?? 0;
    const harmless = stats?.harmless ?? 0;
    const indicators: string[] = [];

    if (malicious > 0) indicators.push(`${malicious} security engine(s) flagged this URL as malicious.`);
    if (suspicious > 0) indicators.push(`${suspicious} security engine(s) flagged this URL as suspicious.`);
    if (harmless > 0) indicators.push(`${harmless} engine(s) reported no issue in last cached scan.`);

    const categories = Object.values(data.data?.attributes?.categories || {}).slice(0, 3);
    if (categories.length > 0) indicators.push(`Categories: ${categories.join(', ')}`);

    if (malicious > 0 || suspicious > 0) {
      return {
        provider: 'virustotal',
        normalizedUrl,
        status: 'threat_match',
        summary: `VirusTotal matched potential risk indicators (${malicious} malicious, ${suspicious} suspicious).`,
        indicators,
        checkedAt,
        caveat: 'Do not open or enter credentials on this URL.',
      };
    }

    return {
      provider: 'virustotal',
      normalizedUrl,
      status: 'no_matches',
      summary: 'No malicious or suspicious flags were found in VirusTotal’s latest cached scan.',
      indicators,
      checkedAt,
      caveat: 'No current flags do NOT guarantee the link is safe—verify the domain independently.',
    };
  } catch (err) {
    console.warn('[ThreatIntel] VirusTotal check failed:', err instanceof Error ? err.message : err);
    return {
      provider: 'virustotal',
      normalizedUrl,
      status: 'error',
      summary: 'Could not reach VirusTotal API (network error or timeout).',
      indicators: [],
      checkedAt,
      caveat: 'API failure must never be treated as a safe result.',
    };
  }
}

/**
 * Checks a consented public URL against Google Safe Browsing Lookup API v4 when configured.
 */
export async function checkGoogleSafeBrowsing(rawUrl: string): Promise<ThreatIntelCheckResult> {
  const checkedAt = new Date().toISOString();
  const urlCheck = validatePublicUrlForExternalCheck(rawUrl);
  if (!urlCheck.ok) {
    return {
      provider: 'google_safe_browsing',
      normalizedUrl: rawUrl.trim(),
      status: 'error',
      summary: `Blocked before external request: ${urlCheck.reason}`,
      indicators: [],
      checkedAt,
      caveat: 'Only public http/https URLs can be sent to external threat-intelligence services.',
    };
  }

  const normalizedUrl = normalizeIdentifier('url', urlCheck.parsed.toString());
  const apiKey = process.env.GOOGLE_SAFE_BROWSING_API_KEY?.trim();

  if (!apiKey) {
    return {
      provider: 'google_safe_browsing',
      normalizedUrl,
      status: 'unavailable',
      summary: 'Google Safe Browsing API key is not configured on the server.',
      indicators: [],
      checkedAt,
      caveat: 'Service unavailable does NOT mean this URL is safe.',
    };
  }

  try {
    const endpoint = `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client: { clientId: 'scamshield-mvp', clientVersion: '1.0.0' },
        threatInfo: {
          threatTypes: [
            'MALWARE',
            'SOCIAL_ENGINEERING',
            'UNWANTED_SOFTWARE',
            'POTENTIALLY_HARMFUL_APPLICATION',
          ],
          platformTypes: ['ANY_PLATFORM'],
          threatEntryTypes: ['URL'],
          threatEntries: [{ url: normalizedUrl }],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      return {
        provider: 'google_safe_browsing',
        normalizedUrl,
        status: 'error',
        summary: `Google Safe Browsing returned HTTP ${resp.status}.`,
        indicators: [],
        checkedAt,
        caveat: 'An API error does NOT indicate safety.',
      };
    }

    const data = (await resp.json()) as {
      matches?: Array<{ threatType?: string; platformType?: string }>;
    };

    const matches = data.matches || [];
    if (matches.length > 0) {
      return {
        provider: 'google_safe_browsing',
        normalizedUrl,
        status: 'threat_match',
        summary: `Google Safe Browsing reported ${matches.length} matching threat list entry(s).`,
        indicators: matches.map((m) => `Match type: ${m.threatType || 'UNKNOWN'} (${m.platformType || 'ANY'})`),
        checkedAt,
        caveat: 'Avoid opening this link or entering sensitive information.',
      };
    }

    return {
      provider: 'google_safe_browsing',
      normalizedUrl,
      status: 'no_matches',
      summary: 'No matching threat entries were returned by Google Safe Browsing.',
      indicators: [],
      checkedAt,
      caveat: 'Absence from Safe Browsing lists does NOT guarantee a link is safe.',
    };
  } catch (err) {
    console.warn('[ThreatIntel] Safe Browsing check failed:', err instanceof Error ? err.message : err);
    return {
      provider: 'google_safe_browsing',
      normalizedUrl,
      status: 'error',
      summary: 'Could not reach Google Safe Browsing API (network error or timeout).',
      indicators: [],
      checkedAt,
      caveat: 'API failure must never be treated as a safe result.',
    };
  }
}
