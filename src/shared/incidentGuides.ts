import type { IncidentScenarioId } from './types.ts';

export interface IncidentChecklistStep {
  id: string;
  title: string;
  detail: string;
  priority: 'immediate' | 'next' | 'prevent';
}

export interface IncidentGuide {
  id: IncidentScenarioId;
  title: string;
  shortTitle: string;
  whenToUse: string;
  urgencyLabel: string;
  steps: IncidentChecklistStep[];
  templateHints: string[];
}

export const OFFICIAL_INDIA_RESOURCES = [
  {
    name: 'National Cyber Crime Reporting Portal',
    url: 'https://cybercrime.gov.in/',
    phone: null,
    summary: 'Official Government of India portal to file online cyber fraud and financial crime complaints.',
  },
  {
    name: 'National Cyber Crime Helpline',
    url: 'https://cybercrime.gov.in/',
    phone: '1930',
    summary: 'Call 1930 immediately for financial fraud to improve chances of holding disputed funds before settlement.',
  },
  {
    name: 'RBI Kehta Hai — Fraud Awareness',
    url: 'https://rbikehtahai.rbi.org.in/',
    phone: null,
    summary: 'Reserve Bank of India guidance on safe digital payments, UPI PIN rules, and bank impersonation alerts.',
  },
  {
    name: 'Chakshu / Sanchar Saathi (DoT)',
    url: 'https://sancharsaathi.gov.in/sfc/',
    phone: null,
    summary: 'Department of Telecommunications facility to report suspected fraud calls, SMS, and WhatsApp messages.',
  },
] as const;

export const SCAM_CATEGORIES = [
  'Fake Job / Internship',
  'UPI / Payment Request',
  'Bank Impersonation',
  'Phishing Link',
  'OTP / Credentials Theft',
  'Identity Impersonation',
  'Investment / Crypto Lure',
  'Lottery / Prize Claim',
  'Other Suspicious Activity',
] as const;

export const NEUTRAL_STATUSES = [
  'Unverified',
  'Under Review',
  'Multiple Reports Received',
  'Evidence Supported',
  'Disputed',
  'Officially Confirmed',
] as const;

export const INCIDENT_GUIDES: IncidentGuide[] = [
  {
    id: 'job_internship',
    title: 'Suspicious job or internship offers',
    shortTitle: 'Job or internship',
    whenToUse: 'Unverified recruiter demanding registration fees, refundable deposits, paid tasks, or identity documents before a formal interview.',
    urgencyLabel: 'Act before paying or sharing ID copies',
    steps: [
      {
        id: 'job-1',
        title: 'Pause all payments and document transfers',
        detail: 'Do not pay registration, laptop courier, certification, or task-unlock fees. Legitimate employers do not require upfront payment.',
        priority: 'immediate',
      },
      {
        id: 'job-2',
        title: 'Verify through the company’s official careers site',
        detail: 'Locate the organization independently via search (not the link sent to you) and confirm the recruiter’s email domain matches exactly.',
        priority: 'immediate',
      },
      {
        id: 'job-3',
        title: 'Preserve chat logs, offer PDFs, and payment IDs',
        detail: 'Save full screenshots showing phone numbers, UPI IDs, Telegram/WhatsApp usernames, email headers, and transaction receipts.',
        priority: 'next',
      },
      {
        id: 'job-4',
        title: 'Secure any already-shared identity documents',
        detail: 'If you sent PAN, Aadhaar, or bank details, watch for unauthorized loan inquiries, SIM swaps, or account openings.',
        priority: 'next',
      },
      {
        id: 'job-5',
        title: 'Report money loss via 1930 and cybercrime.gov.in',
        detail: 'If money was transferred, call 1930 promptly and keep the acknowledgement number for follow-up with your bank.',
        priority: 'prevent',
      },
    ],
    templateHints: ['Company name claimed', 'Recruiter email/phone/UPI', 'Fee demanded', 'Date and amount if paid'],
  },
  {
    id: 'upi_payment',
    title: 'UPI and payment-related scams',
    shortTitle: 'UPI & payments',
    whenToUse: 'Unexpected collect requests, QR codes promising refunds or prizes, or money already debited through UPI.',
    urgencyLabel: 'Time-sensitive — report within minutes if debited',
    steps: [
      {
        id: 'upi-1',
        title: 'Call 1930 immediately if money was debited',
        detail: 'Provide exact UTR/transaction ID, sender/receiver UPI handles, timestamp, and amount so banks can attempt a freeze.',
        priority: 'immediate',
      },
      {
        id: 'upi-2',
        title: 'Remember: UPI PIN is only for sending money',
        detail: 'You never need to enter a UPI PIN or scan a QR code to receive refunds, cashback, or buyer payments.',
        priority: 'immediate',
      },
      {
        id: 'upi-3',
        title: 'Notify your bank and UPI app support',
        detail: 'Raise an in-app dispute inside PhonePe/GPay/Paytm/BHIM and file a formal dispute with your bank’s official fraud helpline.',
        priority: 'immediate',
      },
      {
        id: 'upi-4',
        title: 'Save UTR, SMS alerts, and counterparty handles',
        detail: 'Do not delete the payment entry or chat history. Keep original screenshots for cybercrime portal submission.',
        priority: 'next',
      },
      {
        id: 'upi-5',
        title: 'Block unknown collect requests and change UPI PIN',
        detail: 'Decline unexpected requests, revoke unknown auto-pay mandates, and update your UPI PIN if someone watched or coached you.',
        priority: 'prevent',
      },
    ],
    templateHints: ['UTR / RRN number', 'Date and exact timestamp', 'Amount debited', 'Receiver UPI ID or mobile number'],
  },
  {
    id: 'bank_impersonation',
    title: 'Bank impersonation',
    shortTitle: 'Bank impersonation',
    whenToUse: 'Calls, SMS, or WhatsApp messages claiming KYC expiry, account freeze, credit card upgrade, or fraud department verification.',
    urgencyLabel: 'Verify directly on the back of your card',
    steps: [
      {
        id: 'bank-1',
        title: 'End the call and do not share OTP, CVV, or PIN',
        detail: 'Hang up calmly. Legitimate bank staff never ask for OTPs, net-banking passwords, card CVVs, or screen-sharing apps.',
        priority: 'immediate',
      },
      {
        id: 'bank-2',
        title: 'Call your bank using only an official printed number',
        detail: 'Use the customer care number from the back of your debit/credit card or your bank’s official website—never numbers from SMS.',
        priority: 'immediate',
      },
      {
        id: 'bank-3',
        title: 'Check and remove remote-access apps',
        detail: 'If asked to install AnyDesk, TeamViewer, QuickSupport, or APK files, uninstall immediately and turn off Wi-Fi/mobile data.',
        priority: 'immediate',
      },
      {
        id: 'bank-4',
        title: 'Freeze cards or net-banking if anything was shared',
        detail: 'Temporarily block cards/UPI in your official banking app and check recent mini-statements for unfamiliar payees.',
        priority: 'next',
      },
      {
        id: 'bank-5',
        title: 'Report suspected fraud numbers to Chakshu / 1930',
        detail: 'Log the calling number and SMS header on Sanchar Saathi (Chakshu), or call 1930 if financial loss occurred.',
        priority: 'prevent',
      },
    ],
    templateHints: ['Bank name claimed', 'Caller phone number', 'SMS sender ID / link', 'Whether OTP or app was shared'],
  },
  {
    id: 'phishing_link',
    title: 'Phishing and suspicious links',
    shortTitle: 'Phishing links',
    whenToUse: 'Shortened links, misspelled domains, urgent delivery/utility bills, or APK attachments received via SMS, email, or chat.',
    urgencyLabel: 'Avoid clicking or entering credentials',
    steps: [
      {
        id: 'phish-1',
        title: 'Do not open, forward, or install attachments',
        detail: 'If you already tapped the link, close the tab immediately without entering passwords, OTPs, or card numbers.',
        priority: 'immediate',
      },
      {
        id: 'phish-2',
        title: 'If credentials were entered, reset them right away',
        detail: 'Change the affected password from a clean device, enable two-factor authentication, and sign out of all active sessions.',
        priority: 'immediate',
      },
      {
        id: 'phish-3',
        title: 'Scan your device if an APK or file downloaded',
        detail: 'Remove unknown installed apps, revoke Accessibility/SMS permissions, and run an official device security scan.',
        priority: 'next',
      },
      {
        id: 'phish-4',
        title: 'Check URL reputation with consent before sharing',
        detail: 'You can use ScamShield’s Identifier Search or run a consented threat-intel lookup when keys are configured.',
        priority: 'next',
      },
      {
        id: 'phish-5',
        title: 'Report the message inside your email/SMS client',
        detail: 'Mark as phishing/spam and submit a community report using masked details so others recognize the pattern.',
        priority: 'prevent',
      },
    ],
    templateHints: ['Exact URL received', 'Sender email or number', 'What page asked for', 'Any file downloaded'],
  },
  {
    id: 'account_compromise',
    title: 'Account compromise',
    shortTitle: 'Account compromise',
    whenToUse: 'Unexpected logins, OTP requests you did not trigger, changed recovery email/phone, or messages sent from your account without permission.',
    urgencyLabel: 'Act immediately to reclaim access',
    steps: [
      {
        id: 'acct-1',
        title: 'Change password from a trusted device',
        detail: 'Use a unique strong password (14+ characters) that you do not use on any other service.',
        priority: 'immediate',
      },
      {
        id: 'acct-2',
        title: 'Log out all active sessions and unknown devices',
        detail: 'Review linked devices (WhatsApp, Google, email, social media) and revoke any unfamiliar browsers or phones.',
        priority: 'immediate',
      },
      {
        id: 'acct-3',
        title: 'Inspect recovery settings and forwarding rules',
        detail: 'Remove unauthorized recovery emails, phone numbers, auto-forwarding mail filters, and third-party OAuth apps.',
        priority: 'immediate',
      },
      {
        id: 'acct-4',
        title: 'Enable authenticator-app or hardware 2FA',
        detail: 'Prefer an authenticator app over SMS OTP where supported, and store backup codes offline.',
        priority: 'next',
      },
      {
        id: 'acct-5',
        title: 'Warn trusted contacts',
        detail: 'Let close contacts know via a separate channel not to send money if they received unusual requests from your handle.',
        priority: 'prevent',
      },
    ],
    templateHints: ['Platform affected', 'Time of suspicious login', 'Changed email/phone if known', 'Related financial apps'],
  },
  {
    id: 'personal_info_exposure',
    title: 'Personal information exposure',
    shortTitle: 'Personal info exposed',
    whenToUse: 'Government IDs, bank account numbers, private photos, or home address accidentally shared with an untrusted party or exposed online.',
    urgencyLabel: 'Limit misuse and monitor accounts',
    steps: [
      {
        id: 'pii-1',
        title: 'List exactly which details were shared',
        detail: 'Document whether it included PAN, Aadhaar, passport, bank details, address, or biometric/OTP information.',
        priority: 'immediate',
      },
      {
        id: 'pii-2',
        title: 'Lock sensitive government/financial controls',
        detail: 'Consider locking Aadhaar biometrics via official UIDAI channels and placing transaction alerts on bank accounts.',
        priority: 'immediate',
      },
      {
        id: 'pii-3',
        title: 'Monitor credit reports and SIM activity',
        detail: 'Check credit reports periodically for unauthorized loans or cards, and act quickly if mobile signal drops unexpectedly.',
        priority: 'next',
      },
      {
        id: 'pii-4',
        title: 'Never attach full unredacted IDs to public reports',
        detail: 'If filing a ScamShield community report, mask ID digits and avoid sharing residential addresses or private phone numbers.',
        priority: 'next',
      },
      {
        id: 'pii-5',
        title: 'File a record on cybercrime.gov.in if misused',
        detail: 'Save screenshots and dates of exposure so you have a clear timeline if impersonation or fraud occurs later.',
        priority: 'prevent',
      },
    ],
    templateHints: ['Types of data exposed (do NOT paste raw IDs here)', 'When and how shared', 'Any follow-up contact received'],
  },
];

export const SCENARIO_MAP: Record<IncidentScenarioId, IncidentGuide> = Object.fromEntries(
  INCIDENT_GUIDES.map((g) => [g.id, g]),
) as Record<IncidentScenarioId, IncidentGuide>;
