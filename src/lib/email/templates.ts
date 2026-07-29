/**
 * Transactional email templates.
 *
 * Each template is a pure function of its data returning `{ subject, html }`.
 * Keep them dependency-free and server-safe: they are rendered as plain strings,
 * never as React, so they can be called from Server Actions and cron routes alike.
 *
 * House style follows the site: navy headings, a single gold action button,
 * no images (they trip spam filters and most Kenyan inboxes are mobile).
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://accountants.co.ke';

const NAVY = '#0f172a';
const SLATE = '#475569';
const GOLD = '#d4a53d';

/** Escape user-supplied values so a stray `<` in a firm name cannot break the markup. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function button(href: string, label: string): string {
  return `<a href="${esc(href)}" style="display:inline-block;background:${GOLD};color:${NAVY};font-weight:700;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:15px">${esc(label)}</a>`;
}

/** Wraps body markup in the shared shell. `body` is trusted, pre-escaped markup. */
function shell(body: string): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;border:1px solid #e2e8f0">
    <div style="font-weight:800;font-size:18px;color:${NAVY};margin-bottom:24px">Accountants<span style="color:${GOLD}">.co.ke</span></div>
    ${body}
  </div>
  <div style="max-width:560px;margin:16px auto 0;text-align:center;color:#94a3b8;font-size:12px">
    Accountants.co.ke &middot; Nairobi, Kenya<br>
    <a href="${SITE_URL}" style="color:#94a3b8">${SITE_URL.replace(/^https?:\/\//, '')}</a>
  </div>
</body></html>`;
}

function h1(text: string): string {
  return `<h1 style="margin:0 0 16px;font-size:20px;font-weight:800;color:${NAVY}">${esc(text)}</h1>`;
}

function p(text: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${SLATE}">${text}</p>`;
}

/** Definition list for admin-facing notification emails. */
function facts(rows: [string, unknown][]): string {
  const items = rows
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#94a3b8;font-size:13px;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;color:${NAVY};font-size:13px">${esc(v)}</td></tr>`,
    )
    .join('');
  return `<table style="width:100%;border-collapse:collapse;margin:0 0 20px">${items}</table>`;
}

export const templates = {
  // ---------------------------------------------------------------- auth
  welcome: ({ name }: { name: string }) => ({
    subject: 'Welcome to Accountants.co.ke',
    html: shell(
      h1(`Welcome, ${esc(name)}`) +
        p('Your account is live. You can now complete your profile so clients and employers can find you.') +
        p(button(`${SITE_URL}/dashboard/profile`, 'Complete your profile')),
    ),
  }),

  verifyEmail: ({ name, url }: { name: string; url: string }) => ({
    subject: 'Confirm your email address',
    html: shell(
      h1(`Confirm your email, ${esc(name)}`) +
        p('Tap the button below to confirm this address and finish setting up your account.') +
        p(button(url, 'Confirm email')) +
        p('<span style="font-size:13px;color:#94a3b8">If you did not create an account, ignore this email.</span>'),
    ),
  }),

  passwordReset: ({ name, url }: { name: string; url: string }) => ({
    subject: 'Reset your password',
    html: shell(
      h1(`Reset your password, ${esc(name)}`) +
        p('Tap below to choose a new password. This link expires in one hour.') +
        p(button(url, 'Reset password')) +
        p('<span style="font-size:13px;color:#94a3b8">If you did not request this, you can safely ignore it. Your password will not change.</span>'),
    ),
  }),

  // --------------------------------------------------------------- claims
  claimReceived: ({ name, firmName }: { name: string; firmName: string }) => ({
    subject: `We received your claim for ${firmName}`,
    html: shell(
      h1('Claim received') +
        p(`Thanks ${esc(name)}. We have your request to claim <strong>${esc(firmName)}</strong>.`) +
        p('We check every claim against the ICPAK register before granting access, so this usually takes a working day. We will email you as soon as it is approved.') +
        p('<span style="font-size:13px;color:#94a3b8">No action needed from you right now.</span>'),
    ),
  }),

  claimSubmitted: ({
    firmName,
    claimantName,
    claimantRole,
    claimantEmail,
    claimantPhone,
    message,
  }: {
    firmName: string;
    claimantName: string;
    claimantRole?: string | null;
    claimantEmail: string;
    claimantPhone: string;
    message?: string | null;
  }) => ({
    subject: `New firm claim: ${firmName}`,
    html: shell(
      h1('New firm claim') +
        facts([
          ['Firm', firmName],
          ['Claimant', claimantName],
          ['Role', claimantRole],
          ['Email', claimantEmail],
          ['Phone', claimantPhone],
          ['Message', message],
        ]) +
        p(button(`${SITE_URL}/admin/claims`, 'Review claim')),
    ),
  }),

  claimApproved: ({
    name,
    firmName,
    inviteUrl,
    trialMonths,
    trialEndsOn,
    planLabel,
  }: {
    name: string;
    firmName: string;
    inviteUrl: string;
    trialMonths: number;
    trialEndsOn: string;
    planLabel: string;
  }) => ({
    subject: `${firmName} is now yours to manage`,
    html: shell(
      h1('Your claim is approved') +
        p(`Good news ${esc(name)}. We verified <strong>${esc(firmName)}</strong> against the ICPAK register and your listing is live.`) +
        p('Set your password below, then add your firm details, services and team. Once your page is live you can post accounting jobs to the board.') +
        p(button(inviteUrl, 'Set your password')) +
        `<div style="margin:24px 0;padding:16px 20px;background:#fdfaf3;border:1px solid #f0e3c4;border-radius:10px">
          <div style="font-weight:700;color:${NAVY};font-size:15px;margin-bottom:6px">Free for your first ${trialMonths} months</div>
          <div style="font-size:14px;line-height:1.6;color:${SLATE}">
            Every feature is included until <strong>${esc(trialEndsOn)}</strong> at no cost: top placement, visible contact details, the verified badge and matched client enquiries.
            After that you can continue for ${esc(planLabel)}, or stay on the free listing. We will remind you before the free period ends, and we will never charge you automatically.
          </div>
        </div>` +
        p('<span style="font-size:13px;color:#94a3b8">Your password link is single-use. If it expires, use "Forgot password" on the sign-in page.</span>'),
    ),
  }),

  trialEnding: ({
    name,
    firmName,
    daysLeft,
    trialEndsOn,
    planLabel,
    upgradeUrl,
  }: {
    name: string;
    firmName: string;
    daysLeft: number;
    trialEndsOn: string;
    planLabel: string;
    upgradeUrl: string;
  }) => ({
    subject: `Your free period ends in ${daysLeft} days`,
    html: shell(
      h1('Your free period is ending') +
        p(`${esc(name)}, the free premium period for <strong>${esc(firmName)}</strong> ends on ${esc(trialEndsOn)}, in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`) +
        p(`To keep top placement, visible contact details, the verified badge and matched client enquiries, continue for ${esc(planLabel)}.`) +
        p(button(upgradeUrl, `Continue for ${esc(planLabel)}`)) +
        p('<span style="font-size:13px;color:#94a3b8">Do nothing and your listing simply reverts to the free tier. It stays in the directory, and you are never charged automatically.</span>'),
    ),
  }),

  trialEnded: ({
    name,
    firmName,
    planLabel,
    upgradeUrl,
  }: {
    name: string;
    firmName: string;
    planLabel: string;
    upgradeUrl: string;
  }) => ({
    subject: `${firmName} is now on the free listing`,
    html: shell(
      h1('Your free period has ended') +
        p(`${esc(name)}, the free premium period for <strong>${esc(firmName)}</strong> has ended. Your listing is still in the directory on the free tier, and your page and job postings are unaffected.`) +
        p('What you no longer have: top placement in search, visible contact details, the verified badge and matched client enquiries.') +
        p(button(upgradeUrl, `Restore premium for ${esc(planLabel)}`)),
    ),
  }),

  claimRejected: ({ name, firmName }: { name: string; firmName: string }) => ({
    subject: `About your claim for ${firmName}`,
    html: shell(
      h1('We could not verify this claim') +
        p(`Thanks for your interest ${esc(name)}. We were not able to match your request for <strong>${esc(firmName)}</strong> against the ICPAK register.`) +
        p('This is usually a mismatch between the name on the register and the details you gave us, and it is easily fixed. Reply to this email with your ICPAK membership number and we will take another look.'),
    ),
  }),

  // ----------------------------------------------------------------- jobs
  jobPublished: ({
    name,
    jobTitle,
    jobUrl,
    expiresAt,
  }: {
    name: string;
    jobTitle: string;
    jobUrl: string;
    expiresAt: string;
  }) => ({
    subject: `Your job is live: ${jobTitle}`,
    html: shell(
      h1('Your job is live') +
        p(`${esc(name)}, <strong>${esc(jobTitle)}</strong> is now on the board and open for applications.`) +
        p(`It runs until ${esc(expiresAt)}. Applications arrive by email and are listed in your dashboard.`) +
        p(button(jobUrl, 'View your listing')),
    ),
  }),

  jobExpiring: ({
    name,
    jobTitle,
    daysLeft,
    manageUrl,
  }: {
    name: string;
    jobTitle: string;
    daysLeft: number;
    manageUrl: string;
  }) => ({
    subject: `${jobTitle} expires in ${daysLeft} days`,
    html: shell(
      h1('Your listing is about to expire') +
        p(`${esc(name)}, <strong>${esc(jobTitle)}</strong> comes off the board in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`) +
        p('If the role is still open, repost it from your dashboard to keep it visible.') +
        p(button(manageUrl, 'Manage your jobs')),
    ),
  }),

  newApplication: ({
    name,
    jobTitle,
    applicantName,
    applicantEmail,
    applicantPhone,
    cvUrl,
    coverNote,
    manageUrl,
  }: {
    name: string;
    jobTitle: string;
    applicantName: string;
    applicantEmail: string;
    applicantPhone?: string | null;
    cvUrl?: string | null;
    coverNote?: string | null;
    manageUrl: string;
  }) => ({
    subject: `New application: ${jobTitle}`,
    html: shell(
      h1('You have a new applicant') +
        p(`${esc(name)}, <strong>${esc(applicantName)}</strong> applied for <strong>${esc(jobTitle)}</strong>.`) +
        facts([
          ['Name', applicantName],
          ['Email', applicantEmail],
          ['Phone', applicantPhone],
          ['CV', cvUrl],
          ['Note', coverNote],
        ]) +
        p(button(manageUrl, 'View all applicants')),
    ),
  }),

  applicationReceived: ({
    name,
    jobTitle,
    employer,
  }: {
    name: string;
    jobTitle: string;
    employer: string;
  }) => ({
    subject: `Application sent: ${jobTitle}`,
    html: shell(
      h1('Your application is in') +
        p(`Thanks ${esc(name)}. We passed your application for <strong>${esc(jobTitle)}</strong> to ${esc(employer)}.`) +
        p('They contact candidates directly, so watch your inbox and phone. We do not sit in the middle of hiring decisions and cannot chase them on your behalf.') +
        p(button(`${SITE_URL}/jobs`, 'Browse more roles')),
    ),
  }),

  subscriptionActivated: ({
    name,
    firmName,
    planLabel,
    renewsOn,
    reference,
  }: {
    name: string;
    firmName: string;
    planLabel: string;
    renewsOn: string;
    reference: string;
  }) => ({
    subject: `Payment received — ${firmName} is premium for a year`,
    html: shell(
      h1('Thank you, your premium year is active') +
        p(`${esc(name)}, we received your ${esc(planLabel)} payment for <strong>${esc(firmName)}</strong>.`) +
        facts([
          ['Plan', `Premium, 1 year`],
          ['Runs until', renewsOn],
          ['Reference', reference],
        ]) +
        p('Top placement, visible contact details, the verified badge and matched client enquiries are all switched on.') +
        p(`<span style="font-size:13px;color:#94a3b8">This is a one-off payment, not a standing order. Nothing is ever taken from your M-Pesa or card automatically. We will email you before ${esc(renewsOn)} if you want to continue.</span>`),
    ),
  }),

  // ---------------------------------------------------------------- leads
  leadRouted: ({
    name,
    service,
    location,
    dashboardUrl,
  }: {
    name: string;
    service: string;
    location: string;
    dashboardUrl: string;
  }) => ({
    subject: `New client enquiry: ${service} in ${location}`,
    html: shell(
      h1('A new enquiry is waiting') +
        p(`${esc(name)}, a client is looking for help with <strong>${esc(service)}</strong> in ${esc(location)}.`) +
        p('This enquiry went to a maximum of three matching professionals. Claim it in your dashboard to see their contact details.') +
        p(button(dashboardUrl, 'View the enquiry')),
    ),
  }),
};

export type TemplateName = keyof typeof templates;
export type TemplateData<T extends TemplateName> = Parameters<
  (typeof templates)[T]
>[0];
