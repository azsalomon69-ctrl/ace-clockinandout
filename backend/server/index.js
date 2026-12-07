import { registerOnboardingRoutes } from './onboarding.js';
import { resolveAuditLabels, auditNameSearch } from './audit-labels.js';
import { auditRequestDetails, auditRecordDetails, recoverLegacyAuditInsert } from './audit-details.js';
import { enrichPlannedAttendance } from './planned-attendance.js';
import { registerPlanningRoutes } from './shift-planning.js';
import { registerManagerRoutes } from './project-managers.js';
import { registerMembershipRoutes } from './project-memberships.js';
import { projectPayload, projectAvailable } from './project-lifecycle.js';
// Akio <3: Project source maintained by Akio Zaki Salomon.
import 'dotenv/config';
import { registerClientRoutes } from './client-access.js';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { createHash, createPublicKey, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';
import nodemailer from 'nodemailer';
import { countActiveEmployeeClockIns } from './clock-in-count.js';
import { createSessionSecurity } from './session-security.js';

const required = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_PUBLISHABLE_KEY'];
const missing = required.filter(name => !process.env[name]);
if (missing.length) throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
});

const sessionSecurity = createSessionSecurity(db);
const cloudinaryConfigured = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'].every(key => Boolean(process.env[key]));
if (cloudinaryConfigured) cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
const app = express();
const authUserCache = new Map();
const profileCache = new Map();
const avatarPersistenceCache = new Map();
const revokedTokenCache = new Map();
const referenceDataCache = new Map();
let supabaseJwksCache = { keys: new Map(), expiresAt: 0, refresh: null };
const cacheMaxEntries = 500;
const referenceDataTtlMs = 15 * 60 * 1000;
const cached = (cache, key, ttlMs, loader) => {
  const now = Date.now();
  for (const [expiredKey, value] of cache) if (value.expiresAt <= now) cache.delete(expiredKey);
  const existing = cache.get(key);
  if (existing && existing.expiresAt > now) return existing.promise;
  if (cache.size >= cacheMaxEntries) cache.delete(cache.keys().next().value);
  const promise = Promise.resolve().then(loader).catch(error => { cache.delete(key); throw error; });
  cache.set(key, { promise, expiresAt: now + ttlMs });
  return promise;
};

const tokenCacheKey = token => createHash('sha256').update(token).digest('base64url');
const revokeToken = tokenKey => {
  const now = Date.now();
  for (const [expiredKey, expiresAt] of revokedTokenCache) if (expiresAt <= now) revokedTokenCache.delete(expiredKey);
  if (revokedTokenCache.size >= cacheMaxEntries) revokedTokenCache.delete(revokedTokenCache.keys().next().value);
  revokedTokenCache.set(tokenKey, now + 60 * 60 * 1000);
};

const clearReferenceData = prefix => {
  for (const key of referenceDataCache.keys()) if (key.startsWith(prefix)) referenceDataCache.delete(key);
};

const isTokenRevoked = tokenKey => revokedTokenCache.get(tokenKey) > Date.now();
const frontendOrigins = (process.env.FRONTEND_ORIGIN || '').split(',').map(value => value.trim()).filter(Boolean);
if (process.env.NODE_ENV === 'production' && !frontendOrigins.length) {
  throw new Error('FRONTEND_ORIGIN is required in production');
}
// This service is an API, not an embeddable document.  Keep the header policy
// explicit so API responses cannot be framed or interpreted as active content.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"]
    }
  },
  crossOriginResourcePolicy: false
}));

app.use(cors({
  origin(origin, callback) {
    // Browser requests must come from an explicitly configured frontend. A
    // request without an Origin header is a non-browser/server request.
    if (!origin || frontendOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed'));
  },
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-ID'],
  maxAge: 600
}));

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  const supplied = req.get('x-request-id');
  req.requestId = isUuid(supplied) ? supplied.toLowerCase() : randomUUID();
  res.set('X-Request-ID', req.requestId);
  next();
});

morgan.token('request-id', req => req.requestId || '-');
morgan.token('request-path', req => req.path);
app.use(morgan(process.env.NODE_ENV === 'production' ? ':remote-addr :method :request-path :status :res[content-length] - :response-time ms request_id=:request-id' : ':method :request-path :status :response-time ms request_id=:request-id', {
  skip: (_req, res) => process.env.NODE_ENV === 'production' && res.statusCode < 400
}));
// Render is a reverse-proxy deployment. Trusting its first proxy hop gives
// rate limiting the actual visitor address instead of the proxy address.
app.set('trust proxy', 1);
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a few minutes and try again.' }
});

const sensitiveActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a few minutes and try again.' }
});

app.use('/v1', apiLimiter);
app.use('/v1/auth/config', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many configuration requests. Please try again later.' }
}));

const smtpUser = process.env.SMTP_USER?.trim();
// Google displays app passwords in grouped blocks. Whitespace is not part of
// the password, so accepting either the grouped or ungrouped form prevents a
// common Render configuration mistake.
const smtpAppPassword = process.env.SMTP_APP_PASSWORD?.replace(/\s/g, '');
const smtpConfigured = Boolean(smtpUser && smtpAppPassword);
const gmailClientId = process.env.GMAIL_CLIENT_ID?.trim();
const gmailClientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
const gmailRefreshToken = process.env.GMAIL_REFRESH_TOKEN?.trim();
const gmailConfigured = Boolean(gmailClientId && gmailClientSecret && gmailRefreshToken);
// Gmail supports TLS submission on 587 as well as implicit TLS on 465. Render
// cannot reach Gmail's 465 endpoint from this service, so use 587 by default.
const configuredSmtpPort = Number.parseInt(process.env.SMTP_PORT || '587', 10);
const smtpPort = configuredSmtpPort === 465 ? 465 : 587;
const mailTransport = smtpConfigured ? nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: smtpPort,
  secure: smtpPort === 465,
  requireTLS: smtpPort === 587,
  // An unreachable SMTP service must not leave the invitation screen waiting
  // indefinitely after access has already been granted in the database.
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 12000,
  // Render exposes IPv4 through an internal interface. Tell Nodemailer to
  // consider it when resolving Gmail so it does not attempt an unreachable
  // IPv6-only route first.
  allowInternalNetworkInterfaces: true,
  auth: { user: smtpUser, pass: smtpAppPassword }
}) : null;

const applicationUrl = (frontendOrigins[0] || 'https://aceclock.onrender.com').replace(/\/$/, '');
const base64Url = value => Buffer.from(value, 'utf8').toString('base64url');
const emailHeader = value => {
  const clean = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  // Gmail API receives the complete RFC 2822 message. Encode any non-ASCII
  // header value instead of relying on a recipient to guess its charset.
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
};

const gmailApiError = (message, status) => Object.assign(new Error(message), { code: 'EGMAILAPI', status });
const getGmailAccessToken = async () => {
  const body = new URLSearchParams({
    client_id: gmailClientId,
    client_secret: gmailClientSecret,
    refresh_token: gmailRefreshToken,
    grant_type: 'refresh_token'
  });
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) {
    throw gmailApiError(payload.error || 'Could not refresh the Gmail API authorization.', response.status);
  }
  return payload.access_token;
};

const sendWithGmailApi = async ({ from, to, replyTo, subject, text, html }) => {
  const accessToken = await getGmailAccessToken();
  // RFC 2822 message encoded as base64url, as required by Gmail's send API.
  // Values originate from validated email addresses and fixed application text.
  const raw = [
    `From: ${emailHeader(from)}`,
    `To: ${emailHeader(to)}`,
    ...(replyTo ? [`Reply-To: ${emailHeader(replyTo)}`] : []),
    `Subject: ${emailHeader(subject)}`,
    'MIME-Version: 1.0',
    ...(html ? [
      'Content-Type: multipart/alternative; boundary="ace-clock-invitation"',
      '',
      '--ace-clock-invitation',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      text,
      '--ace-clock-invitation',
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      html,
      '--ace-clock-invitation--'
    ] : [
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(text, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n')
    ]),
    ''
  ].join('\r\n');
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ raw: base64Url(raw) })
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw gmailApiError(payload.error?.message || 'Gmail API did not accept the message.', response.status);
  }
};

const buildInvitationEmail = ({ email, role, invitedBy }) => {
  const recipient = htmlEscape(email);
  const inviterName = invitedBy || 'an ACE administrator';
  const inviter = htmlEscape(inviterName);
  const roleName = role === 'CLIENT' ? 'Client' : role === 'ADMIN' ? 'Administrator' : 'Employee';
  const roleDetails = role === 'CLIENT'
    ? 'View employee attendance, worked hours, recorded activities, and CSV/Excel exports for the projects shared with you. This access is read-only: you cannot change attendance, manage employees, or plan shifts.'
    : role === 'ADMIN'
    ? 'You will be able to manage people, work records, reports, and workspace settings.'
    : 'You will be able to clock in, clock out, review your time, and stay up to date with your work.';
  const loginUrl = `${applicationUrl}/login`;
  const preheader = `You have been invited to ACE Clock In/Out with ${roleName.toLowerCase()} access.`;
  return {
    // Keep the visible subject deliberately plain ASCII across Gmail, Outlook,
    // and clients that display malformed UTF-8 headers literally.
    subject: `ACE Clock In Out invitation - ${roleName}`,
    text: `${role === 'CLIENT' ? 'You have been invited to ACE Clock.' : 'Your workspace is ready.'}

${inviterName} has invited you to ACE Clock with ${roleName.toLowerCase()} access.

Your Google account: ${email}
Use this exact account when signing in with Google.

Open ACE Clock: ${loginUrl}

${roleDetails}

${role === 'CLIENT' ? 'How to sign in' : role === 'ADMIN' ? 'Set up your workspace' : 'Before your first shift'}:
01. Sign in with Google using the account listed above.
02. ${role === 'CLIENT' ? 'Open your client dashboard after signing in.' : 'Complete your profile in Profile & settings.'}
03. ${role === 'CLIENT' ? 'View your assigned projects. If none are listed, contact your administrator.' : role === 'ADMIN' ? 'Open your admin workspace to manage people, time entries, and reports.' : 'Start your first shift: clock in, record your activities, and clock out.'}

No new password is needed. If you have trouble signing in, contact your administrator or HR representative.

ACE Clock by ACE Outsource Solutions
Invitation for ${email}`,
    // Table layout and inline CSS keep this dependable in Gmail and Outlook.
    html: `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${preheader}</title>
<!--[if !mso]><!--><style>@import url("https://rsms.me/inter/inter.css");</style><!--<![endif]-->
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media only screen and (max-width:600px){.email-shell{padding:20px 12px!important}.email-pad{padding-left:24px!important;padding-right:24px!important}.email-heading{font-size:32px!important;line-height:1.15!important;letter-spacing:-1px!important}.email-art{width:100px!important;height:100px!important}.email-art-cell{width:100px!important;padding-left:4px!important}.email-brand-name{font-size:12px!important}.email-hero{padding-top:26px!important;padding-bottom:22px!important}}
@media only screen and (max-width:360px){.email-heading{font-size:28px!important}.email-art,.email-art-cell{width:64px!important}.email-art{height:64px!important}}
@media (prefers-color-scheme:dark){.email-bg{background-color:#081a2f!important}.email-surface{background-color:#102943!important;border-color:#304c68!important}.email-title{color:#f4f9fd!important}.email-copy{color:#b8ced0!important}.email-muted{color:#a8c1c4!important}.email-account{background-color:#173853!important;border-color:#315a79!important}.email-rule{border-color:#304c68!important}.email-step{background-color:#123d59!important;color:#70def7!important}.email-footer{background-color:#122e4a!important}.email-brand-tile{background-color:#ffffff!important}}
</style><!--[if mso]><style>body,table,td,a,h1,h2,p,span,strong{font-family:Arial,Helvetica,sans-serif!important}</style><![endif]--></head>
<body class="email-bg" style="margin:0;padding:0;background-color:#f4f9fd;font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;font-size:15px;line-height:25px;font-weight:400;-webkit-text-size-adjust:100%;color:#102d50">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;color:transparent">${preheader}&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="email-bg" bgcolor="#f4f9fd" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:100%;background-color:#f4f9fd"><tr><td align="center" class="email-shell" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:32px 16px">
<!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:100%;max-width:600px">
<tr><td style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:0 8px 22px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td width="48" class="email-brand-tile" bgcolor="#ffffff" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:48px;border:1px solid #d9e5ef;border-radius:11px;background-color:#ffffff"><img src="${applicationUrl}/assets/images/ace-logo.png" width="48" height="48" alt="ACE" style="display:block;width:48px;height:48px;border:0;border-radius:10px"></td><td style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding-left:12px"><p class="email-title email-brand-name" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#102d50;font-size:14px;line-height:20px;font-weight:600">ACE Outsource Solutions</p><p class="email-muted" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:3px 0 0;color:#617b80;font-size:11px;line-height:16px">ACE Clock &nbsp;/&nbsp; Time &amp; attendance</p></td></tr></table></td></tr>
<tr><td class="email-surface" bgcolor="#ffffff" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;background-color:#ffffff;border:1px solid #d9e5ef;border-radius:12px;overflow:hidden;box-shadow:0 5px 20px rgba(7,59,73,.04)"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">

<tr><td class="email-pad" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:0 36px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td width="64" bgcolor="#22c8ed" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:64px;height:4px;background-color:#22c8ed;font-size:0;line-height:0">&nbsp;</td><td></td></tr></table></td></tr>
<tr><td class="email-pad email-hero" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:32px 36px 26px"><p class="email-muted" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0 0 18px;color:#44768f;font-size:11px;line-height:15px;font-weight:600;letter-spacing:1.6px">${role === 'CLIENT' ? 'CLIENT INVITATION' : 'WORKSPACE INVITATION'}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td valign="middle"><h1 class="email-heading email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#102d50;font-size:40px;line-height:1.12;letter-spacing:-1.4px;font-weight:700">${role === 'CLIENT' ? 'ACE Clock<br>client invitation.' : 'Your workspace<br>is ready.'}</h1></td><td valign="middle" align="right" width="142" class="email-art-cell" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:142px;padding-left:10px"><img class="email-art" src="${applicationUrl}/assets/images/invitation-clock.png" width="142" height="142" alt="" role="presentation" style="display:block;width:142px;height:142px;border:0"></td></tr></table>
<p class="email-copy" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:19px 0 0;color:#536d73;font-size:15px;line-height:25px"><strong class="email-title" style="font-weight:600;font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;color:#173c60">${inviter}</strong> has invited you to <strong class="email-title" style="font-weight:600;font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;color:#173c60">ACE Clock</strong> with ${roleName.toLowerCase()} access. Sign in to get started.</p>
</td></tr>
${role === 'CLIENT' ? `<tr><td class="email-pad" style="padding:0 36px 24px;font-family:Inter,Segoe UI,Arial,sans-serif"><h2 class="email-title" style="margin:0 0 10px;color:#102d50;font-size:18px;line-height:25px;font-weight:600">What you can view</h2><p class="email-copy" style="margin:0;color:#536d73;font-size:14px;line-height:23px">View employee attendance, worked hours, and recorded activities. Download CSV and Excel reports for the projects shared with you.</p><p class="email-muted" style="margin:10px 0 0;color:#61798d;font-size:12px;line-height:20px">You can view only the projects assigned to you. You cannot edit attendance. If no projects are listed, contact your administrator.</p></td></tr>` : ''}
<tr><td class="email-pad" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:0 36px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="email-account" bgcolor="#f4f9fd" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;background-color:#f4f9fd;border:1px solid #d5e6f1;border-left:3px solid #0678a3"><tr><td style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:16px 18px"><p class="email-muted" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0 0 7px;color:#52778d;font-size:11px;line-height:14px;font-weight:600;letter-spacing:1px">YOUR GOOGLE ACCOUNT</p><p class="email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#102d50;font-size:15px;line-height:25px;letter-spacing:-.15px;font-weight:600;word-break:break-word;overflow-wrap:anywhere">${recipient}</p><p class="email-copy" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:7px 0 0;color:#597176;font-size:14px;line-height:22px">Use this exact account when signing in with Google.</p></td></tr></table></td></tr>
<tr><td class="email-pad" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:22px 36px 26px">
<!--[if mso]><v:roundrect href="${loginUrl}" style="height:52px;v-text-anchor:middle;width:240px" arcsize="12%" strokecolor="#0678a3" fillcolor="#0678a3"><w:anchorlock/><center style="color:#ffffff;font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;font-size:15px;font-weight:bold">${role === 'CLIENT' ? 'Open client dashboard' : 'Open ACE Clock'} &#8594;</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><table role="presentation" cellspacing="0" cellpadding="0" border="0" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:240px;max-width:100%"><tr><td align="center" bgcolor="#0678a3" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;background-color:#0678a3;border-radius:6px"><a href="${loginUrl}" target="_blank" style="display:block;border:1px solid #0678a3;border-radius:6px;padding:14px 22px;font-size:15px;line-height:22px;font-weight:600;letter-spacing:-.1px;font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;color:#ffffff;text-decoration:none;text-align:center">${role === 'CLIENT' ? 'Open client dashboard' : 'Open ACE Clock'} &nbsp;&#8594;</a></td></tr></table><!--<![endif]-->
<p class="email-muted" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:11px 0 0;color:#6b8084;font-size:14px;line-height:22px">Continue with Google. No new password needed.</p></td></tr>
<tr><td class="email-pad" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:0 36px 28px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-rule" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;border-top:1px solid #dce7ef;padding-top:24px"><h2 class="email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0 0 19px;color:#102d50;font-size:18px;line-height:25px">${role === 'CLIENT' ? 'How to sign in' : role === 'ADMIN' ? 'Set up your workspace' : 'Before your first shift'}</h2>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
<tr><td width="34" valign="top" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:34px"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-step" align="center" bgcolor="#e7f7fc" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:28px;height:28px;line-height:28px;background-color:#e7f7fc;color:#0678a3;font-size:11px;font-weight:600;border-radius:50%">01</td></tr><tr><td align="center" height="28" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;height:28px"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-rule" height="22" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;height:22px;border-left:1px solid #cde4f0"></td></tr></table></td></tr></table></td><td valign="top" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:3px 0 18px 10px"><p class="email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#173c60;font-size:15px;line-height:22px;font-weight:600">Sign in with Google</p><p class="email-copy" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:3px 0 0;color:#627a7f;font-size:14px;line-height:22px">Choose the Google account listed above.</p></td></tr>
<tr><td width="34" valign="top"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-step" align="center" bgcolor="#e7f7fc" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:28px;height:28px;line-height:28px;background-color:#e7f7fc;color:#0678a3;font-size:11px;font-weight:600;border-radius:50%">02</td></tr><tr><td align="center" height="28" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;height:28px"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-rule" height="22" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;height:22px;border-left:1px solid #cde4f0"></td></tr></table></td></tr></table></td><td valign="top" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:3px 0 18px 10px"><p class="email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#173c60;font-size:15px;line-height:22px;font-weight:600">${role === 'CLIENT' ? 'Open your client dashboard' : 'Complete your profile'}</p><p class="email-copy" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:3px 0 0;color:#627a7f;font-size:14px;line-height:22px">${role === 'CLIENT' ? 'You will be taken there after signing in.' : 'Review your details in Profile &amp; settings.'}</p></td></tr>
<tr><td width="34" valign="top"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-step" align="center" bgcolor="#e7f7fc" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;width:28px;height:28px;line-height:28px;background-color:#e7f7fc;color:#0678a3;font-size:11px;font-weight:600;border-radius:50%">03</td></tr></table></td><td valign="top" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:3px 0 0 10px"><p class="email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#173c60;font-size:15px;line-height:22px;font-weight:600">${role === 'CLIENT' ? 'View your projects' : role === 'ADMIN' ? 'Open your admin workspace' : 'Start your first shift'}</p><p class="email-copy" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:3px 0 0;color:#627a7f;font-size:14px;line-height:22px">${role === 'CLIENT' ? 'If no projects are listed, contact your administrator.' : role === 'ADMIN' ? 'Manage people, time entries, and reports.' : 'Clock in, record your activities, and clock out.'}</p></td></tr>
</table></td></tr></table></td></tr>
<tr><td class="email-pad email-footer email-rule" bgcolor="#f7fbff" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:18px 36px;background-color:#f7fbff;border-top:1px solid #dce7ef"><p class="email-copy" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;margin:0;color:#5e767c;font-size:14px;line-height:22px"><strong class="email-title" style="font-weight:600;font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;color:#234968">Need help?</strong> Contact your administrator or HR representative if you have trouble signing in.</p></td></tr>
</table></td></tr>
<tr><td class="email-muted" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;padding:20px 8px 0;color:#71858a;font-size:11px;line-height:18px"><strong class="email-title" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;color:#42616a;font-weight:600">ACE Clock</strong> &nbsp;by ACE Outsource Solutions<br>Invitation for <span style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;word-break:break-word;overflow-wrap:anywhere">${recipient}</span><br><a class="email-muted" href="${loginUrl}" style="font-family:'Inter', 'Segoe UI', Helvetica, Arial, sans-serif;color:#54767b;text-decoration:underline;word-break:break-all">${loginUrl}</a></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`
  };
};

const invitationSender = () => {
  const configured = (process.env.GMAIL_FROM?.trim() || process.env.SMTP_FROM || smtpUser || '').trim();
  const address = configured.match(/<([^<>]+)>$/)?.[1].trim() || configured;
  if (/[\r\n]/.test(configured) || !/^[^<>\s@,;]+@[^<>\s@,;]+\.[^<>\s@,;]+$/.test(address)) {
    throw new Error('Invalid invitation sender address');
  }
  return `"ACE Outsource" <${address}>`;
};

const sendInvitationEmail = async ({ email, role, invitedBy }) => {
  if (!gmailConfigured && !mailTransport) return false;
  const message = {
    from: invitationSender(),
    to: email,
    ...buildInvitationEmail({ email, role, invitedBy })
  };
  if (gmailConfigured) await sendWithGmailApi(message);
  else await mailTransport.sendMail(message);
  return true;
};

const invitationMailIssue = error => {
  if (!gmailConfigured && !smtpConfigured) return 'Email delivery is not configured on Render.';
  if (error?.code === 'EGMAILAPI') {
    if (error?.message === 'invalid_grant') return 'Gmail authorization expired. Generate and save a new Gmail refresh token in Render.';
    return 'Gmail API could not send this invitation. Check the Render service logs.';
  }
  if (error?.code === 'EAUTH') return 'Gmail rejected the sender sign-in. Check SMTP_USER and SMTP_APP_PASSWORD in Render.';
  if (error?.code === 'EENVELOPE') return 'Gmail rejected SMTP_FROM. Use the same Gmail address as SMTP_USER.';
  if (['ECONNECTION', 'ETIMEDOUT', 'ENOTFOUND'].includes(error?.code)) return 'Render could not reach Gmail. Check the Render service logs.';
  return 'The email service could not send this invitation. Check the Render service logs.';
};

const fail = (res, status, message) => res.status(status).json({ error: message });
const query = async builder => { const { data, error } = await builder; if (error) throw error; return data; };
const pageParams = req => ({ page: Math.max(1, Number.parseInt(req.query.page, 10) || 1), pageSize: Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 25)), paged: req.query.page !== undefined });
const pagedResult = async (request, { page, pageSize, paged }) => {
  if (!paged) return query(request);
  const { data, error, count } = await request.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw error;
  return { items: data || [], total: count || 0, page, pageSize };
};

const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const isDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const isTimestamp = value => typeof value === 'string' && value.length <= 80 && !Number.isNaN(Date.parse(value));
const isTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '');
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const htmlEscape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const optionalText = (value, maximum = 500) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length <= maximum ? (text || null) : undefined;
};

const requireText = (value, field, maximum = 160) => {
  const text = optionalText(value, maximum);
  if (!text) throw Object.assign(new Error(`${field} is required and must be at most ${maximum} characters`), { status: 400, expose: true });
  return text;
};

const optionalUuid = value => value === undefined || value === null || value === '' ? null : (isUuid(value) ? value : undefined);
app.param('id', (req, res, next, id) => isUuid(id) ? next() : fail(res, 400, 'Invalid record ID'));
app.param('projectId', (req, res, next, id) => isUuid(id) ? next() : fail(res, 400, 'Invalid project ID'));
const allowedDomains = (process.env.ALLOWED_EMAIL_DOMAINS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
const isAllowedCompanyEmail = email => !allowedDomains.length || allowedDomains.some(domain => email.endsWith(`@${domain}`));
const googleAvatarUrl = user => {
  const candidates = [user?.user_metadata?.avatar_url, user?.user_metadata?.picture, ...((user?.identities || []).flatMap(identity => [identity.identity_data?.avatar_url, identity.identity_data?.picture]))];
  return candidates.find(value => {
    if (typeof value !== 'string' || value.length > 2048) return false;
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
  }) || null;
};

const persistGoogleAvatar = async (profile, user) => {
  if (profile.profile_picture_url || profile.profile_picture_public_id) return profile;
  const avatarUrl = googleAvatarUrl(user);
  if (!avatarUrl) return profile;
  const persisted = await cached(avatarPersistenceCache, profile.id, 60_000, async () => {
    const { data, error } = await db.from('profiles').update({ profile_picture_url: avatarUrl })
      .eq('id', profile.id).is('profile_picture_url', null).select().maybeSingle();
    return error || !data ? profile : data;
  });
  profileCache.set(profile.id, { promise: Promise.resolve(persisted), expiresAt: Date.now() + 5_000 });
  return persisted;
};

const supabaseJwtSecret = process.env.SUPABASE_JWT_SECRET?.trim();
const supabaseJwtIssuer = `${process.env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1`;
const supabaseJwksUrl = `${supabaseJwtIssuer}/.well-known/jwks.json`;
const getSupabaseJwks = async forceRefresh => {
  if (!forceRefresh && supabaseJwksCache.expiresAt > Date.now()) return supabaseJwksCache.keys;
  if (!forceRefresh && supabaseJwksCache.refresh) return supabaseJwksCache.refresh;
  const refresh = (async () => {
    const response = await fetch(supabaseJwksUrl);
    if (!response.ok) throw new Error('Supabase signing keys are unavailable');
    const payload = await response.json();
    const keys = new Map((payload.keys || [])
      .filter(key => key.kid && key.kty === 'EC' && key.crv === 'P-256' && key.alg === 'ES256' && key.use === 'sig')
      .map(key => [key.kid, createPublicKey({ key, format: 'jwk' })]));
    if (!keys.size) throw new Error('Supabase signing keys are unavailable');
    supabaseJwksCache = { keys, expiresAt: Date.now() + 10 * 60 * 1000, refresh: null };
    return keys;
  })();
  supabaseJwksCache.refresh = refresh;
  try { return await refresh; } finally {
    if (supabaseJwksCache.refresh === refresh) supabaseJwksCache.refresh = null;
  }
};

const jwtUser = claims => {
  if (!claims?.sub || !isUuid(claims.sub)) throw new Error('Invalid or expired session');
  return {
    id: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : undefined,
    user_metadata: typeof claims.user_metadata === 'object' && claims.user_metadata ? claims.user_metadata : {}
  };
};

const verifySupabaseJwt = async token => {
  if (supabaseJwtSecret) return jwtUser(jwt.verify(token, supabaseJwtSecret, {
    algorithms: ['HS256'],
    audience: 'authenticated',
    issuer: supabaseJwtIssuer
  }));
  const decoded = jwt.decode(token, { complete: true });
  const kid = decoded?.header?.kid;
  if (!kid || decoded.header.alg !== 'ES256') throw new Error('Invalid or expired session');
  let key = (await getSupabaseJwks()).get(kid);
  if (!key) key = (await getSupabaseJwks(true)).get(kid);
  if (!key) throw new Error('Invalid or expired session');
  return jwtUser(jwt.verify(token, key, {
    algorithms: ['ES256'],
    audience: 'authenticated',
    issuer: supabaseJwtIssuer
  }));
};

class InvalidSessionError extends Error {}
const invalidSessionCodes = new Set(['bad_jwt', 'invalid_jwt', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned']);
const getFreshUserFromGoTrue = async token => {
  const { data, error } = await db.auth.getUser(token);
  if (error) {
    if (invalidSessionCodes.has(error.code) || error.name === 'AuthSessionMissingError' ||
        (!error.code && (error.status === 401 || error.status === 403))) {
      throw new InvalidSessionError('Invalid or expired session');
    }
    throw error;
  }
  if (!data?.user) throw new Error('Authentication response did not include a user');
  return data.user;
};

const getUserFromGoTrue = (token, tokenKey) =>
  cached(authUserCache, tokenKey, 30_000, () => getFreshUserFromGoTrue(token));
const respondToAuthFailure = (req, res, error) => {
  if (error instanceof InvalidSessionError) return fail(res, 401, error.message);
  console.warn('Authentication dependency unavailable', { requestId: req.requestId });
  return fail(res, 503, 'ACE could not verify your account right now. Please try again.');
};

async function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return fail(res, 401, 'Missing bearer token');
  try {
    const tokenKey = tokenCacheKey(token);
    if (revokedTokenCache.get(tokenKey) > Date.now()) return fail(res, 401, 'Session has ended');
    // Verify locally against either an explicitly configured legacy HS256
    // secret or the project's current public ES256 signing keys.
    let user;
    try {
      user = await verifySupabaseJwt(token);
    } catch {
      // A stale or rotated local key must not lock out valid sessions. GoTrue
      // remains the authoritative fallback and rejects invalid/revoked tokens.
      user = await getUserFromGoTrue(token, tokenKey);
    }
    req.profile = await cached(profileCache, user.id, 5_000, () => query(db.from('profiles').select('*').eq('id', user.id).is('permanently_deleted_at', null).maybeSingle()));
    if (!req.profile) return fail(res, 403, 'User profile is not available');
    req.profile = await persistGoogleAvatar(req.profile, user);
    req.authUser = user;
    req.authToken = token;
    req.authTokenCacheKey = tokenKey;
    req.authSessionId = jwt.decode(token)?.session_id;
  } catch (error) { return respondToAuthFailure(req, res, error); }
  if (req.profile.role === 'CLIENT' && ![
    'GET /v1/me', 'GET /v1/me/onboarding', 'PATCH /v1/me/onboarding', 'POST /v1/auth/session-start', 'POST /v1/auth/session-end',
    'GET /v1/client/projects', 'POST /v1/client/employees/search', 'POST /v1/client/attendance/search', 'POST /v1/client/attendance/export'
  ].includes(req.method + ' ' + req.path) && !/^(GET \/v1\/planning\/(projects|[0-9a-f-]{36}\/(board|access))|POST \/v1\/planning\/[0-9a-f-]{36}\/(shifts|publish|cancel|copy-week|templates)|DELETE \/v1\/planning\/[0-9a-f-]{36}\/templates\/[0-9a-f-]{36})$/i.test(req.method+' '+req.path)) return fail(res, 403, 'Client access is limited to assigned projects and granted permissions');
  return next();
}

const adminOnly = async (req, res, next) => {
  if (req.profile.role !== 'ADMIN' || req.profile.status !== 'ACTIVE') return fail(res, 403, 'Active administrator access required');
  try {
    // Administrator requests deliberately obtain fresh GoTrue metadata. Normal
    // employee requests use local verification and avoid this Auth log line.
    req.authUser = await getFreshUserFromGoTrue(req.authToken);
  } catch (error) { return respondToAuthFailure(req, res, error); }
  return next();
};

const activeOnly = (req, res, next) => req.profile.status === 'ACTIVE' ? next() : fail(res, 403, req.profile.status === 'DENIED'
  ? 'Your account is inactive. Contact an administrator if you believe this is a mistake.'
  : 'Your account is not active. Contact your administrator or HR representative for an invitation.');
const employeeOnly = (req, res, next) => req.profile.role === 'USER' && req.profile.status === 'ACTIVE'
  ? next()
  : fail(res, 403, 'Employee access is required');
const headAdminEmail = process.env.HEAD_ADMIN_EMAIL?.trim().toLowerCase();
if (!headAdminEmail) throw new Error('HEAD_ADMIN_EMAIL is required');
const isHeadAdmin = req => req.profile.email?.toLowerCase() === headAdminEmail;

const helpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  keyGenerator: req => req.profile.id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'You have sent several help questions. Wait a few minutes before sending another.' }
});

app.post('/v1/help-requests', authenticate, activeOnly, helpRequestLimiter, async (req, res, next) => {
  const question = optionalText(req.body?.question, 1000);
  if (!question) return fail(res, 400, 'Enter a question up to 1,000 characters.');
  try {
    // Saving is the delivery guarantee. Mail is an optional notification.
    const inquiry = await query(db.from('help_inquiries').insert({
      user_id: req.profile.id, sender_name: req.profile.full_name || '',
      sender_email: req.profile.email, question
    }).select('id').single());
    if (gmailConfigured || mailTransport) {
      const message = { from: process.env.GMAIL_FROM?.trim() || process.env.SMTP_FROM || smtpUser,
        to: headAdminEmail, replyTo: req.profile.email, subject: 'ACE Help question',
        text: 'Question from ' + (req.profile.full_name || req.profile.email) + ' (' + req.profile.email + '):\n\n' + question + '\n\nReview it in Administration → Chatbot Inquiry.' };
      try { if (gmailConfigured) await sendWithGmailApi(message); else await mailTransport.sendMail(message); }
      catch (error) { console.warn('ACE Help notification failed; inquiry saved', { requestId: req.requestId, code: error.code }); }
    }
    res.status(201).json({ id: inquiry.id });
  } catch (error) { next(error); }
});

app.get('/v1/help-requests', authenticate, adminOnly, async (req, res, next) => {
  if (!isHeadAdmin(req)) return fail(res, 403, 'Head administrator access required.');
  try {
    const paging = pageParams(req);
    let request = db.from('help_inquiries').select('*', paging.paged ? { count: 'exact' } : undefined).order('created_at', { ascending: false });
    if (req.query.q) {
      const search = String(req.query.q).slice(0, 200).replace(/[%_,().\"\\]/g, ' ');
      request = request.or('question.ilike.%' + search + '%,sender_email.ilike.%' + search + '%,sender_name.ilike.%' + search + '%');
    }
    if (!paging.paged) request = request.limit(100);
    res.json(await pagedResult(request, paging));
  } catch (error) { next(error); }
});

const protectHeadAdmin = (req, res, target) => {
  if (target.email?.toLowerCase() !== headAdminEmail || isHeadAdmin(req)) return true;
  fail(res, 403, 'Only the head administrator can change this administrator account.');
  return false;
};

async function guardProfileLifecycle(req, res, target, changes, { operation }) {
  if (['archive', 'approval'].includes(operation) && changes.status === 'DENIED' && target.id === req.profile.id) {
    fail(res, 400, 'You cannot remove your own administrator account.');
    return false;
  }
  if (!protectHeadAdmin(req, res, target)) return false;
  if (operation === 'archive' && target.status === 'DENIED') {
    fail(res, 409, 'This user has already been removed.');
    return false;
  }
  if (operation === 'restore' && target.status !== 'DENIED') {
    fail(res, 409, 'Only removed users can be restored.');
    return false;
  }
  const nextRole = changes.role ?? target.role;
  const nextStatus = changes.status ?? target.status;
  const removesActiveAdmin = target.role === 'ADMIN' && target.status === 'ACTIVE'
    && (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE');
  // Preserve archive's existing count check for pending administrators too.
  if (removesActiveAdmin || (operation === 'archive' && target.role === 'ADMIN')) {
    // This application-level count can still race with simultaneous mutations.
    // A future database-level constraint enforced transactionally is the proper fix.
    const admins = await query(db.from('profiles').select('id').eq('role', 'ADMIN').eq('status', 'ACTIVE'));
    if (admins.length <= 1) {
      fail(res, 403, 'At least one active administrator must remain.');
      return false;
    }
  }
  return true;
}

async function audit(req, action, entityType, entityId, description, record = null) {
  const event = { user_id: req.profile?.id || null, action, entity_type: entityType, entity_id: isUuid(entityId) ? entityId : null, description, details: { ...auditRequestDetails(req), ...(record ? {record: auditRecordDetails(record)} : {}) }, ip_address: req.ip, user_agent: req.get('user-agent'), request_id: req.requestId };
  await db.from('audit_logs').insert(event).then(result => recoverLegacyAuditInsert(db, result, event)).then(({ error }) => { if (error) console.error(`audit log request_id=${req.requestId}:`, error.message); });
}
// Render uses this endpoint to decide whether this instance can actually
// serve requests.  A process-only check hides broken Supabase credentials or
// a paused/unreachable database, then the UI fails later with opaque errors.
app.get('/health', async (_, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    // Check database access without counting rows. Leave headroom for Render's
    // five-second deadline, including time to send the HTTP response.
    const { error } = await db.from('profiles').select('id', { head: true }).limit(1)
      .abortSignal(AbortSignal.timeout(3500));
    if (error) throw error;
    res.json({ ok: true, service: 'ace-clock-api', database: 'connected' });
  } catch (error) {
    console.error('health check database error:', error.message);
    res.status(503).json({ ok: false, service: 'ace-clock-api', database: 'unavailable' });
  }
});

app.get('/v1/auth/config', (_, res) => res.json({ supabaseUrl: process.env.SUPABASE_URL, supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY }));

const holidayClassifications = ['regular', 'special_non_working', 'special_working', 'other_non_working'];
const holidayScopes = ['national', 'region', 'province', 'city', 'municipality'];
const holidayDay = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function holidayRecord(input) {
  const fields = ['holiday_name', 'holiday_date', 'classification', 'description', 'geographic_scope',
    'location', 'source_name', 'source_url', 'proclamation_number', 'verification_status'];
  if (!input || fields.some(field => input[field] != null && typeof input[field] !== 'string')) return null;
  const row = Object.fromEntries(fields.map(field => [field, input[field]?.trim() || '']));
  if (!row.holiday_name || !holidayDay(row.holiday_date) || !holidayClassifications.includes(row.classification)
    || !holidayScopes.includes(row.geographic_scope) || !['verified', 'pending'].includes(row.verification_status)
    || (row.geographic_scope === 'national') !== (row.location === '')
    || (row.verification_status === 'verified' && (!row.source_name || !row.source_url))) return null;
  if (row.source_url) {
    try { if (new URL(row.source_url).protocol !== 'https:') return null; }
    catch { return null; }
  }
  if (Object.values(row).some(value => value.length > 2000) || row.holiday_name.length > 160 || row.location.length > 160) return null;
  return row;
}

app.get('/v1/holidays/ph/:year', authenticate, activeOnly, async (req, res, next) => { try {
  const { year } = req.params;
  if (!/^20\d{2}$/.test(year)) return fail(res, 400, 'Invalid holiday year');
  let holidays = db.from('philippine_holidays').select('*').eq('year', Number(year));
  if (req.profile.role !== 'ADMIN') {
    holidays = holidays.is('archived_at', null).or(
      'geographic_scope.eq.national,and(geographic_scope.eq.city,location.ilike."Santa Rosa, Laguna"),and(geographic_scope.eq.province,location.ilike.Laguna)'
    );
  }
  return res.json(await query(holidays.order('holiday_date').order('holiday_name')));
} catch (error) { return next(error); } });

app.post('/v1/holidays/ph/bulk', authenticate, adminOnly, async (req, res, next) => { try {
  const { ids, action } = req.body || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(isUuid)
    || !['archive', 'restore', 'verify'].includes(action)) return fail(res, 400, 'Invalid holiday selection');
  const now = new Date().toISOString();
  const changes = action === 'verify' ? { verification_status: 'verified' } : { archived_at: action === 'archive' ? now : null };
  let update = db.from('philippine_holidays').update({ ...changes, updated_at: now }).in('id', ids);
  if (action === 'archive') update = update.is('archived_at', null);
  if (action === 'restore') update = update.not('archived_at', 'is', null);
  if (action === 'verify') update = update.is('archived_at', null).eq('verification_status', 'pending');
  const rows = await query(update.select('id'));
  return res.json({ count: rows.length });
} catch (error) {
  if (error.code === '23514') return fail(res, 400, 'Every verified holiday needs an official source name and URL');
  return next(error);
} });

app.post('/v1/holidays/ph', authenticate, adminOnly, async (req, res, next) => { try {
  const inputs = Array.isArray(req.body) ? req.body : [req.body];
  if (!inputs.length || inputs.length > 200) return fail(res, 400, 'Submit between 1 and 200 holiday records');
  const rows = inputs.map(holidayRecord);
  const invalid = rows.indexOf(null);
  if (invalid >= 0) return fail(res, 400, `Check the fields in holiday record ${invalid + 1}`);
  await query(db.from('philippine_holidays').insert(rows));
  return res.status(201).json({ count: rows.length });
} catch (error) {
  if (error.code === '23505') return fail(res, 409, 'A holiday in this submission already exists');
  return next(error);
} });

app.patch('/v1/holidays/ph/:id', authenticate, adminOnly, async (req, res, next) => { try {
  const row = holidayRecord(req.body);
  if (!row) return fail(res, 400, 'Check the holiday fields');
  const changed = await query(db.from('philippine_holidays').update({ ...row, updated_at: new Date().toISOString() })
    .eq('id', req.params.id).select('id').maybeSingle());
  return changed ? res.json(changed) : fail(res, 404, 'Holiday not found');
} catch (error) {
  if (error.code === '23505') return fail(res, 409, 'This holiday already exists');
  return next(error);
} });

app.delete('/v1/holidays/ph/:id', authenticate, adminOnly, async (req, res, next) => { try {
  const deleted = await query(db.from('philippine_holidays').delete().eq('id', req.params.id).select('id').maybeSingle());
  return deleted ? res.json(deleted) : fail(res, 404, 'Holiday not found');
} catch (error) { return next(error); } });

// The browser needs to know which navigation and safeguards to show, but it
// must never duplicate the protected account's email or make the permission
// decision itself.  Keep the source of truth in the server environment.
app.get('/v1/me', authenticate, async (req, res, next) => { try {
  // Tutorial storage is optional for startup. During a staged migration or a
  // tutorial-table outage, return the already authenticated legacy profile.
  const profile = { ...req.profile, is_head_admin: isHeadAdmin(req),
    queued_clock_reviews_enabled: req.profile.role === 'ADMIN' && process.env.ACE_QUEUED_CLOCK_ENABLED === 'true' };
  if(profile.role==='USER'){
    profile.has_manager_access=false;profile.unread_shift_updates=0;
    const metadata=await Promise.allSettled([
      (async()=>{const r=await db.from('client_project_access').select('project_id').eq('user_id',profile.id).is('revoked_at',null).limit(1);if(r.error)throw r.error;profile.has_manager_access=!!r.data?.length;})(),
      (async()=>{const r=await db.from('shift_notifications').select('id',{count:'exact',head:true}).eq('employee_id',profile.id).is('seen_at',null);if(r.error)throw r.error;profile.unread_shift_updates=r.count||0;})()
    ]);
    for(const result of metadata)if(result.status==='rejected')console.warn('[shifts] Optional navigation metadata unavailable',{code:result.reason?.code});
  }
  let progress;
  try {
    progress = await query(db.from('profile_tutorial_progress').select('tutorial_status,tutorial_step,tutorial_version,tutorial_started_at,tutorial_completed_at,tutorial_skipped_at').eq('profile_id', req.profile.id).eq('role', req.profile.role).maybeSingle());
  } catch (error) {
    console.warn('[onboarding] Tutorial progress unavailable; returning legacy profile', { code: error.code });
    return res.json({ profile });
  }
  res.json({ profile: { ...profile, ...(progress || {
    tutorial_status: 'NOT_STARTED', tutorial_step: 0, tutorial_version: 1,
    tutorial_started_at: null, tutorial_completed_at: null, tutorial_skipped_at: null
  }) } });
} catch (error) { next(error); } });

app.patch('/v1/me', authenticate, activeOnly, async (req, res, next) => { try {
  const fullName = requireText(req.body.fullName, 'Full name', 160);
  const profile = await query(db.from('profiles').update({ full_name: fullName }).eq('id', req.profile.id).select().single());
  await audit(req, 'UPDATE_PROFILE', 'PROFILE', profile.id, 'Updated profile name');
  res.json({ profile });
} catch (error) { next(error); } });

// Legacy progress endpoint retained for older cached clients; the old UI is retired.
app.patch('/v1/me/tutorial', authenticate, activeOnly, async (req, res, next) => { try {
  const statuses = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'];
  const status = req.body.status;
  const step = Number(req.body.step);
  const version = Number(req.body.version);
  if (!statuses.includes(status) || !Number.isInteger(step) || step < 0 || !Number.isInteger(version) || version < 1) {
    return fail(res, 400, 'Tutorial status, step, and version are invalid');
  }
  const now = new Date().toISOString();
  const previous = await query(db.from('profile_tutorial_progress').select('tutorial_status,tutorial_step,tutorial_version,tutorial_started_at,tutorial_completed_at,tutorial_skipped_at').eq('profile_id', req.profile.id).eq('role', req.profile.role).maybeSingle());
  const changes = {
    tutorial_started_at: previous?.tutorial_started_at || null,
    tutorial_completed_at: previous?.tutorial_completed_at || null,
    tutorial_skipped_at: previous?.tutorial_skipped_at || null,
    tutorial_status: status,
    tutorial_step: step,
    tutorial_version: version,
    ...(status === 'NOT_STARTED' ? { tutorial_started_at: null, tutorial_completed_at: null, tutorial_skipped_at: null } : {}),
    ...(status === 'IN_PROGRESS' ? { tutorial_started_at: previous?.tutorial_started_at || now } : {}),
    ...(status === 'COMPLETED' ? { tutorial_completed_at: now } : {}),
    ...(status === 'SKIPPED' ? { tutorial_skipped_at: now } : {})
  };
  const progress = await query(db.from('profile_tutorial_progress').upsert({ profile_id: req.profile.id, role: req.profile.role, ...changes }, { onConflict: 'profile_id,role' }).select('tutorial_status,tutorial_step,tutorial_version,tutorial_started_at,tutorial_completed_at,tutorial_skipped_at').single());
  // D1: the destination page must read the tutorial progress just acknowledged.
  profileCache.delete(req.profile.id);
  res.json({ profile: { ...req.profile, ...progress, is_head_admin: isHeadAdmin(req) } });
} catch (error) { next(error); } });

app.post('/v1/me/avatar-upload', authenticate, activeOnly, async (req, res, next) => { try {
  if (!cloudinaryConfigured) return fail(res, 503, 'Profile photo uploads are not configured yet');
  const contentType = String(req.body.contentType || '');
  const contentLength = Number(req.body.contentLength);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType) || !Number.isFinite(contentLength) || contentLength < 1 || contentLength > 5 * 1024 * 1024) return fail(res, 400, 'Choose a JPG, PNG, or WebP photo under 5 MB');
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `ace-profiles/${req.profile.id}/${crypto.randomUUID()}`;
  const signature = cloudinary.utils.api_sign_request({ public_id: publicId, timestamp }, process.env.CLOUDINARY_API_SECRET);
  res.json({ uploadUrl: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`, apiKey: process.env.CLOUDINARY_API_KEY, timestamp, signature, publicId });
} catch (error) { next(error); } });

app.post('/v1/me/avatar-complete', authenticate, activeOnly, async (req, res, next) => { try {
  if (!cloudinaryConfigured) return fail(res, 503, 'Profile photo uploads are not configured yet');
  const publicId = requireText(req.body.publicId, 'Upload ID', 300);
  if (!publicId.startsWith(`ace-profiles/${req.profile.id}/`)) return fail(res, 403, 'That upload does not belong to your account');
  const asset = await cloudinary.api.resource(publicId, { resource_type: 'image' });
  const profile = await query(db.from('profiles').update({ profile_picture_url: asset.secure_url, profile_picture_public_id: publicId }).eq('id', req.profile.id).select().single());
  if (req.profile.profile_picture_public_id) await cloudinary.uploader.destroy(req.profile.profile_picture_public_id, { invalidate: true, resource_type: 'image' }).catch(() => {});
  await audit(req, 'UPDATE_PROFILE_PHOTO', 'PROFILE', profile.id, 'Updated profile photo');
  res.json({ profile });
} catch (error) { next(error); } });

app.post('/v1/auth/session-start', authenticate, async (req, res, next) => { try {
  const sessionStartedAt = new Date().toISOString();
  await query(db.from('profiles').update({ last_login_at: sessionStartedAt }).eq('id', req.profile.id).select().single());
  await audit(req, 'LOGIN', 'PROFILE', req.profile.id, 'Signed in successfully');
  res.status(204).end();
} catch (error) { next(error); } });

app.post('/v1/auth/session-end', authenticate, async (req, res, next) => { try {
  if (!isUuid(req.authSessionId)) return fail(res, 401, 'Invalid or expired session');
  authUserCache.delete(req.authTokenCacheKey);
  profileCache.delete(req.profile.id);
  revokeToken(req.authTokenCacheKey);
  // Revoke the session without changing the employee's time-entry state.
  await sessionSecurity.end(req.profile.id, req.authSessionId, req.requestId);
  res.status(204).end();
} catch (error) { next(error); } });

registerOnboardingRoutes(app,{db,authenticate,activeOnly});
registerClientRoutes(app, { db, authenticate, adminOnly, fail, audit });

app.get('/v1/departments', authenticate, activeOnly, async (req, res, next) => { try { const paging = pageParams(req); const load = () => { let request = db.from('departments').select('*', paging.paged ? { count: 'exact' } : undefined).order('name'); if (req.query.q) request = request.or(`name.ilike.%${String(req.query.q).replace(/[,()]/g, ' ')}%,description.ilike.%${String(req.query.q).replace(/[,()]/g, ' ')}%`); return pagedResult(request, paging); }; res.json(!paging.paged && !req.query.q ? await cached(referenceDataCache, 'departments', referenceDataTtlMs, load) : await load()); } catch (error) { next(error); } });
app.post('/v1/departments', authenticate, adminOnly, async (req, res, next) => { try { const name = requireText(req.body.name, 'Department name'); const description = optionalText(req.body.description, 1000); if (description === undefined) return fail(res, 400, 'Description must be text up to 1000 characters'); const item = await query(db.from('departments').insert({ name, description }).select().single()); clearReferenceData('departments'); await audit(req, 'CREATE', 'DEPARTMENT', item.id, `Created department ${item.name}`, item); res.status(201).json(item); } catch (error) { next(error); } });
app.patch('/v1/departments/:id', authenticate, adminOnly, async (req, res, next) => { try { const changes = {}; if (req.body.name !== undefined) changes.name = requireText(req.body.name, 'Department name'); if (req.body.description !== undefined) { changes.description = optionalText(req.body.description, 1000); if (changes.description === undefined) return fail(res, 400, 'Description must be text up to 1000 characters'); } if (!Object.keys(changes).length) return fail(res, 400, 'No editable department fields supplied'); const item = await query(db.from('departments').update(changes).eq('id', req.params.id).select().single()); clearReferenceData('departments'); await audit(req, 'UPDATE', 'DEPARTMENT', item.id, `Updated department ${item.name}`, item); res.json(item); } catch (error) { next(error); } });
app.delete('/v1/departments/:id', authenticate, adminOnly, async (req, res, next) => { try { const item = await query(db.from('departments').delete().eq('id', req.params.id).select().single()); clearReferenceData('departments'); await audit(req, 'DELETE', 'DEPARTMENT', item.id, `Deleted department ${item.name}`, item); res.json(item); } catch (error) { next(error); } });

app.get('/v1/projects', authenticate, activeOnly, async (req,res,next)=>{try{
 const paging=pageParams(req),status=req.query.status,type=req.query.type;
 if(status&&!['ACTIVE','PAUSED','ARCHIVED'].includes(status)||type&&!['PROJECT','CAMPAIGN'].includes(type))return fail(res,400,'Choose a valid project status or type');
 const load=()=>{let request=db.from('projects').select('*',paging.paged?{count:'exact'}:undefined).order('name');if(req.query.q)request=request.or('name.ilike.%'+String(req.query.q).replace(/[,()]/g,' ')+'%,description.ilike.%'+String(req.query.q).replace(/[,()]/g,' ')+'%');if(status)request=request.eq('status',status);if(type)request=request.eq('type',type);return pagedResult(request,paging);};
 const result=!paging.paged&&!req.query.q&&!status&&!type?await cached(referenceDataCache,'projects',referenceDataTtlMs,load):await load();
 const decorate=items=>items.map(item=>({...item,is_available:projectAvailable(item)}));res.json(Array.isArray(result)?decorate(result):{...result,items:decorate(result.items)});
}catch(error){next(error);}});
app.get('/v1/projects/summary',authenticate,adminOnly,async(req,res,next)=>{try{const {data,error}=await db.rpc('project_management_summary',{p_actor:req.profile.id});if(error)throw error;res.set('Cache-Control','no-store').json(data);}catch(error){next(error);}});
app.post('/v1/projects',authenticate,adminOnly,async(req,res,next)=>{try{const {changes,error}=projectPayload(req.body,true);if(error)return fail(res,400,error);const item=await query(db.from('projects').insert(changes).select().single());clearReferenceData('projects');await audit(req,'CREATE','PROJECT',item.id,'Created '+item.type.toLowerCase()+' '+item.name,item);res.status(201).json(item);}catch(error){next(error);}});
app.patch('/v1/projects/:id',authenticate,adminOnly,async(req,res,next)=>{try{const {changes,error}=projectPayload(req.body);if(error)return fail(res,400,error);const item=await query(db.from('projects').update(changes).eq('id',req.params.id).select().single());clearReferenceData('projects');await audit(req,'UPDATE','PROJECT',item.id,'Updated '+item.name+' · '+item.status,item);res.json(item);}catch(error){next(error);}});
app.delete('/v1/projects/:id',authenticate,adminOnly,async(req,res,next)=>{try{const item=await query(db.from('projects').delete().eq('id',req.params.id).select().single());clearReferenceData('projects');await audit(req,'DELETE','PROJECT',item.id,'Deleted project '+item.name,item);res.json(item);}catch(error){next(error);}});

app.get('/v1/schedules', authenticate, adminOnly, async (req, res, next) => { try { const paging = pageParams(req); let request = db.from('work_schedules').select('*, user_schedule_assignments(user_id)', paging.paged ? { count: 'exact' } : undefined).order('name'); if (req.query.q) request = request.ilike('name', `%${String(req.query.q).replace(/[%_,()]/g, ' ')}%`); res.json(await pagedResult(request, paging)); } catch (error) { next(error); } });
app.get('/v1/my-schedule', authenticate, activeOnly, async (req, res, next) => { try { const assignment = await query(db.from('user_schedule_assignments').select('assigned_at, work_schedules(*)').eq('user_id', req.profile.id).maybeSingle()); res.json(assignment?.work_schedules || null); } catch (error) { next(error); } });
app.post('/v1/schedules', authenticate, adminOnly, async (req, res, next) => { try {
  const name = requireText(req.body.name, 'Schedule name', 80); const scheduleType = ['FIXED', 'FLEX', 'AS_NEEDED'].includes(req.body.scheduleType) ? req.body.scheduleType : null;
  const startTime = req.body.startTime || null; const endTime = req.body.endTime || null; const dailyElapsedMinutes = Number(req.body.dailyElapsedMinutes || 540);
  const requestedWorkdays = scheduleType === 'AS_NEEDED' ? [] : req.body.workdays === undefined ? [1, 2, 3, 4, 5] : req.body.workdays;
  const workdays = Array.isArray(requestedWorkdays) ? [...new Set(requestedWorkdays.map(Number))].sort((a, b) => a - b) : null;
  if (!scheduleType || !Array.isArray(workdays) || (scheduleType !== 'AS_NEEDED' && !workdays.length) || workdays.some(day => !Number.isInteger(day) || day < 0 || day > 6) || !Number.isInteger(dailyElapsedMinutes) || dailyElapsedMinutes < 60 || dailyElapsedMinutes > 1440 || (scheduleType === 'FIXED' && (!isTime(startTime) || !isTime(endTime)))) return fail(res, 400, 'Provide valid schedule details and at least one workday');
  const item = await query(db.from('work_schedules').insert({ name, schedule_type: scheduleType, start_time: scheduleType === 'FIXED' ? startTime : null, end_time: scheduleType === 'FIXED' ? endTime : null, daily_elapsed_minutes: dailyElapsedMinutes, scheduled_weekdays: workdays, created_by_user_id: req.profile.id }).select().single());
  await audit(req, 'CREATE_SCHEDULE', 'SCHEDULE', item.id, `Created ${scheduleType.toLowerCase()} schedule ${name}`); res.status(201).json(item);
} catch (error) { next(error); } });

app.delete('/v1/schedules/:id', authenticate, adminOnly, async (req, res, next) => { try {
  const { count, error } = await db.from('user_schedule_assignments').select('user_id', { count: 'exact', head: true }).eq('schedule_id', req.params.id);
  if (error) throw error;
  if (count > 0) return fail(res, 409, `This schedule is assigned to ${count} employee${count === 1 ? '' : 's'}. Unassign them first.`);
  const schedule = await query(db.from('work_schedules').delete().eq('id', req.params.id).select('id,name').single());
  await audit(req, 'DELETE_SCHEDULE', 'SCHEDULE', schedule.id, `Deleted schedule ${schedule.name}`, schedule);
  res.json(schedule);
} catch (error) { next(error); } });

app.put('/v1/users/:id/schedule', authenticate, adminOnly, async (req, res, next) => { try {
  const scheduleId = optionalUuid(req.body.scheduleId); if (scheduleId === undefined) return fail(res, 400, 'Invalid schedule');
  const employee = await query(db.from('profiles').select('id,full_name,email,role').eq('id', req.params.id).single()); if (employee.role !== 'USER') return fail(res, 400, 'Schedules can only be assigned to employees');
  if (!scheduleId) { await query(db.from('user_schedule_assignments').delete().eq('user_id', employee.id).select()); await audit(req, 'UNASSIGN_SCHEDULE', 'PROFILE', employee.id, `Removed schedule from ${employee.full_name || employee.email}`); return res.status(204).end(); }
  const schedule = await query(db.from('work_schedules').select('id,name').eq('id', scheduleId).eq('is_active', true).single());
  const assignment = await query(db.from('user_schedule_assignments').upsert({ user_id: employee.id, schedule_id: schedule.id, assigned_by_user_id: req.profile.id, assigned_at: new Date().toISOString() }).select().single());
  await audit(req, 'ASSIGN_SCHEDULE', 'PROFILE', employee.id, `Assigned ${schedule.name} to ${employee.full_name || employee.email}`); res.json(assignment);
} catch (error) { next(error); } });

registerPlanningRoutes(app,{db,authenticate,activeOnly,adminOnly,fail,audit});
registerManagerRoutes(app,{db,authenticate,adminOnly,fail});
registerMembershipRoutes(app,{db,authenticate,adminOnly,fail});

app.get('/v1/user-projects', authenticate, activeOnly, async (req, res, next) => { try { let request = db.from('user_projects').select('*'); if (req.profile.role !== 'ADMIN') request = request.eq('user_id', req.profile.id); res.json(await query(request)); } catch (error) { next(error); } });
app.put('/v1/users/:id/projects/:projectId', authenticate, adminOnly, async (req, res, next) => { try {
  const target = await query(db.from('profiles').select('id,email,full_name,role,status').eq('id', req.params.id).single());
  if (!protectHeadAdmin(req, res, target)) return;
  if (target.role !== 'USER' || target.status !== 'ACTIVE') return fail(res, 409, 'Projects can only be assigned to active employees');
  const project = await query(db.from('projects').select('id,name').eq('id', req.params.projectId).eq('is_active', true).single());
  const item = await query(db.from('user_projects')
    .upsert({ user_id: target.id, project_id: project.id }, { onConflict: 'user_id,project_id' })
    .select()
    .single());
  await audit(req, 'ASSIGN_PROJECT', 'PROFILE', target.id, `Assigned ${project.name} to ${target.full_name || target.email}`);
  res.json(item);
} catch (error) {
  // A missing composite key is a deployment/schema problem, not an opaque
  // application crash. Keep database details server-side but make remediation clear.
  if (['42P01', '42P10'].includes(error?.code)) return fail(res, 503, 'Project assignments are not configured. Apply database migration 0022 and try again.');
  next(error);
} });

app.delete('/v1/users/:id/projects/:projectId', authenticate, adminOnly, async (req, res, next) => { try { const target = await query(db.from('profiles').select('id,email').eq('id', req.params.id).single()); if (!protectHeadAdmin(req, res, target)) return; await query(db.from('user_projects').delete().eq('user_id', req.params.id).eq('project_id', req.params.projectId).select()); await audit(req, 'UNASSIGN_PROJECT', 'PROFILE', req.params.id, `Unassigned project ${req.params.projectId}`); res.status(204).end(); } catch (error) { next(error); } });

app.get('/v1/users', authenticate, adminOnly, async (req, res, next) => { try {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1); const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 25)); const paged = req.query.page !== undefined;
  let request = db.from('profiles').select('*, departments(name)', paged ? { count: 'exact' } : undefined).order('created_at', { ascending: false });
  request = req.query.removed === 'true' ? request.eq('status', 'DENIED') : request.neq('status', 'DENIED');
  request = request.is('permanently_deleted_at', null);
  if (['ADMIN', 'USER', 'CLIENT'].includes(req.query.role)) request = request.eq('role', req.query.role);
  if (req.query.departmentId) request = request.eq('department_id', req.query.departmentId);
  if (req.query.projectId) {
    const projectId = String(req.query.projectId);
    if (projectId === '__UNASSIGNED__') {
      const assignments = await query(db.from('user_projects').select('user_id'));
      const assignedUserIds = [...new Set(assignments.map(assignment => assignment.user_id))];
      request = request.eq('role', 'USER');
      if (assignedUserIds.length) request = request.not('id', 'in', `(${assignedUserIds.join(',')})`);
    } else {
      if (!isUuid(projectId)) return fail(res, 400, 'Invalid project filter');
      const assignments = await query(db.from('user_projects').select('user_id').eq('project_id', projectId));
      const assignedUserIds = [...new Set(assignments.map(assignment => assignment.user_id))];
      if (!assignedUserIds.length) return res.json(paged ? { items: [], total: 0, page, pageSize } : []);
      request = request.eq('role', 'USER').in('id', assignedUserIds);
    }
  }
  if (req.query.q) {
    const term = String(req.query.q).trim().replace(/[,()]/g, ' ');
    if (term) request = request.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
  }
  if (paged) request = request.range((page - 1) * pageSize, page * pageSize - 1);
  const profileResponse = await request;
  if (profileResponse.error) throw profileResponse.error; const profiles = profileResponse.data || []; const items = profiles.map(profile => ({
    ...profile,
    is_head_admin: profile.email?.toLowerCase() === headAdminEmail
  }));
  res.json(paged ? { items, total: profileResponse.count || 0, page, pageSize } : items);
} catch (error) { next(error); } });

app.get('/v1/admin-dashboard/active-clock-in-count', authenticate, adminOnly, async (req, res, next) => { try {
  res.json({ count: await countActiveEmployeeClockIns(db) });
} catch (error) { next(error); } });

app.patch('/v1/users/:id/approval', authenticate, adminOnly, async (req, res, next) => { try {
  if (!['ACTIVE', 'DENIED'].includes(req.body.status)) return fail(res, 400, 'Status must be ACTIVE or DENIED');
  const target = await query(db.from('profiles').select('id,email,role,status').eq('id', req.params.id).single());
  if (!await guardProfileLifecycle(req, res, target, { status: req.body.status }, { operation: 'approval' })) return;
  const profile = await query(db.rpc('change_user_status_with_audit', {
    p_target_user_id: target.id, p_actor_user_id: req.profile.id,
    p_status: req.body.status, p_request_id: req.requestId
  }));
  res.json(profile);
} catch (error) { next(error); } });

app.patch('/v1/users/:id/role', authenticate, adminOnly, async (req, res, next) => { try {
  const role = ['ADMIN', 'USER', 'CLIENT'].includes(req.body.role) ? req.body.role : null;
  if (!role) return fail(res, 400, 'Role must be ADMIN, USER or CLIENT');
  const target = await query(db.from('profiles').select('*').eq('id', req.params.id).single());
  if (!await guardProfileLifecycle(req, res, target, { role }, { operation: 'role' })) return;
  if (role === 'CLIENT' && target.role !== 'CLIENT') {
    const active = await query(db.from('time_entries').select('id').eq('user_id', target.id).is('clock_out_at', null).is('deleted_at', null).maybeSingle());
    if (active) return fail(res, 409, 'Stop this account’s active shift before changing it to Client');
  }
  const profile = await query(db.rpc('change_user_role_with_audit', {
    p_target_user_id: target.id, p_actor_user_id: req.profile.id,
    p_role: role, p_request_id: req.requestId
  }));
  profileCache.delete(target.id);
  res.json(profile);
} catch (error) { next(error); } });

app.patch('/v1/users/:id/department', authenticate, adminOnly, async (req, res, next) => { try {
  const departmentId = optionalUuid(req.body.departmentId);
  if (departmentId === undefined) return fail(res, 400, 'Invalid department ID');
  const target = await query(db.from('profiles').select('id,email').eq('id', req.params.id).single());
  if (!protectHeadAdmin(req, res, target)) return;
  const profile = await query(db.rpc('admin_update_profile_with_audit', {
    p_target_user_id: target.id, p_actor_user_id: req.profile.id, p_operation: 'ASSIGN_DEPARTMENT',
    p_role: null, p_status: null, p_department_id: departmentId, p_request_id: req.requestId
  }));
  res.json(profile);
} catch (error) { next(error); } });

app.patch('/v1/users/:id/remove', authenticate, adminOnly, async (req, res, next) => { try {
  const target = await query(db.from('profiles').select('*').eq('id', req.params.id).is('permanently_deleted_at', null).single());
  if (!await guardProfileLifecycle(req, res, target, { status: 'DENIED' }, { operation: 'archive' })) return;
  const { data: profile, error } = await db.rpc('admin_update_profile_with_audit', {
    p_target_user_id: target.id, p_actor_user_id: req.profile.id, p_operation: 'ARCHIVE_USER',
    p_role: null, p_status: null, p_department_id: null, p_request_id: req.requestId
  });
  if (error) { if (error.code === 'P0001' && error.message === 'AUTH_ACCOUNT_NOT_FOUND') return fail(res, 502, 'The account was not archived because sign-in could not be disabled.'); throw error; }
  res.json(profile);
} catch (error) { next(error); } });

app.patch('/v1/users/:id/restore', authenticate, adminOnly, async (req, res, next) => { try {
  const target = await query(db.from('profiles').select('*').eq('id', req.params.id).is('permanently_deleted_at', null).single());
  if (!await guardProfileLifecycle(req, res, target, { status: 'ACTIVE' }, { operation: 'restore' })) return;
  const { data: profile, error } = await db.rpc('admin_update_profile_with_audit', {
    p_target_user_id: target.id, p_actor_user_id: req.profile.id, p_operation: 'RESTORE_USER',
    p_role: null, p_status: null, p_department_id: null, p_request_id: req.requestId
  });
  if (error) { if (error.code === 'P0001' && error.message === 'AUTH_ACCOUNT_NOT_FOUND') return fail(res, 502, 'The account could not be restored because sign-in could not be enabled.'); throw error; }
  res.json(profile);
} catch (error) { next(error); } });

app.delete('/v1/users/:id/permanent', authenticate, adminOnly, async (req, res, next) => { try {
  if (req.params.id === req.profile.id) return fail(res, 400, 'You cannot permanently delete your own administrator account.');
  const target = await query(db.from('profiles').select('*').eq('id', req.params.id).is('permanently_deleted_at', null).single());
  if (!protectHeadAdmin(req, res, target)) return;
  if (target.status !== 'DENIED') return fail(res, 409, 'Only archived users can be permanently deleted.');
  await query(db.rpc('permanently_remove_archived_login', {
    p_target_user_id: target.id, p_actor_user_id: req.profile.id, p_request_id: req.requestId
  }));
  res.status(204).end();
} catch (error) { next(error); } });

app.post('/v1/invitations', sensitiveActionLimiter, authenticate, adminOnly, async (req, res, next) => { try {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const role = ['ADMIN', 'USER', 'CLIENT'].includes(req.body.role) ? req.body.role : 'USER';
  if (!email || email.length > 254 || !emailPattern.test(email)) return fail(res, 400, 'A valid email is required');
  if (!isAllowedCompanyEmail(email)) return fail(res, 400, 'Use an approved company email address.');
  const departmentId = optionalUuid(req.body.departmentId);
  if (departmentId === undefined) return fail(res, 400, 'Invalid department ID');
  const now = new Date().toISOString();
  const duplicate = await query(db.from('invitations').select('id').eq('email', email).eq('status', 'PENDING').gt('expires_at', now).maybeSingle());
  const existingProfile = await query(db.from('profiles').select('id,email,role,status').eq('email', email).is('permanently_deleted_at', null).maybeSingle());
  if (existingProfile && !await guardProfileLifecycle(req, res, existingProfile, { status: 'ACTIVE', role }, { operation: 'invitation' })) return;
  if (duplicate) {
    if (!existingProfile) return fail(res, 409, 'This email already has an active invitation.');
    await query(db.from('profiles').update({ status: 'ACTIVE', role, department_id: departmentId }).eq('id', existingProfile.id).select().single());
    const invitation = await query(db.from('invitations').update({ status: 'ACCEPTED', accepted_at: new Date().toISOString() }).eq('id', duplicate.id).select().single());
    await audit(req, 'PREAUTHORIZE_GOOGLE_ACCOUNT', 'INVITATION', invitation.id, `Activated existing Google profile ${email} as ${role}`);
    let emailSent = false;
    let emailIssue = null;
    try { emailSent = await sendInvitationEmail({ email, role, invitedBy: req.profile.full_name || req.profile.email }); }
    catch (mailError) { console.error('Invitation email delivery failed:', mailError.message); emailIssue = invitationMailIssue(mailError); }
    return res.json({ ...invitation, email_sent: emailSent, email_issue: emailSent ? null : (emailIssue || invitationMailIssue()) });
  }
  // Expired invitations are historical records, not an active reservation of
  // the email. Clear their PENDING state before making a replacement.
  await query(db.from('invitations').update({ status: 'EXPIRED' }).eq('email', email).eq('status', 'PENDING').lte('expires_at', now).select('id'));
  let invitation = await query(db.from('invitations').insert({ invited_by_user_id: req.profile.id, email, role, department_id: departmentId }).select().single());
  // A person may have selected Google before the admin invited them. In that
  // case the auth trigger has already made a PENDING profile, so activate that
  // exact existing profile instead of waiting for a second account creation.
  if (existingProfile) {
    await query(db.from('profiles').update({ status: 'ACTIVE', role, department_id: departmentId }).eq('id', existingProfile.id).select().single());
    invitation = await query(db.from('invitations').update({ status: 'ACCEPTED', accepted_at: new Date().toISOString() }).eq('id', invitation.id).select().single());
  }
  await audit(req, 'PREAUTHORIZE_GOOGLE_ACCOUNT', 'INVITATION', invitation.id, `Pre-authorized ${email} as ${role}`);
  let emailSent = false;
  let emailIssue = null;
  try { emailSent = await sendInvitationEmail({ email, role, invitedBy: req.profile.full_name || req.profile.email }); }
  catch (mailError) { console.error('Invitation email delivery failed:', mailError.message); emailIssue = invitationMailIssue(mailError); }
  res.status(201).json({ ...invitation, email_sent: emailSent, email_issue: emailSent ? null : (emailIssue || invitationMailIssue()) });
} catch (error) { next(error); } });

app.delete('/v1/invitations/:id', sensitiveActionLimiter, authenticate, adminOnly, async (req, res, next) => { try {
  const invitation = await query(db.from('invitations').select('*').eq('id', req.params.id).maybeSingle());
  if (!invitation) return fail(res, 404, 'Invitation not found.');
  if (invitation.status !== 'PENDING') return fail(res, 409, 'Only pending invitations can be cancelled.');
  await query(db.from('invitations').delete().eq('id', invitation.id).select().single());
  await audit(req, 'CANCEL_INVITATION', 'INVITATION', invitation.id, `Cancelled invitation for ${invitation.email}`, invitation);
  res.status(204).end();
} catch (error) { next(error); } });

app.get('/v1/invitations', authenticate, adminOnly, async (req, res, next) => { try { const paging = pageParams(req); let request = db.from('invitations').select('*, profiles!invitations_invited_by_user_id_fkey(full_name,email)', paging.paged ? { count: 'exact' } : undefined).order('invited_at', { ascending: false }); if (req.query.q) request = request.ilike('email', `%${String(req.query.q).replace(/[%_,()]/g, ' ')}%`); res.json(await pagedResult(request, paging)); } catch (error) { next(error); } });

const listTimeEntries = async (req, res, next) => { try {
  const listingKeys = ['page', 'pageSize', 'mine', 'removed', 'userId', 'projectId', 'status', 'remarks'];
  if (req.method === 'GET' && Object.keys(req.query).some(key => !listingKeys.includes(key))) {
    return fail(res, 400, 'Search now requires POST. Please refresh this page and try again.');
  }
  const filters = req.method === 'POST' ? (req.body || {}) : req.query;
  const search = req.method === 'POST' ? (req.body || {}) : {};
  const own = req.profile.role !== 'ADMIN' || filters.mine === 'true'; const page = Math.max(1, Number.parseInt(filters.page, 10) || 1); const pageSize = Math.min(100, Math.max(1, Number.parseInt(filters.pageSize, 10) || 25)); const paged = filters.page !== undefined;
  let request = db.from('time_entries').select('*, projects!time_entries_project_id_fkey(name), profiles!time_entries_user_id_fkey(full_name,email,role,profile_picture_url), stopped_by:profiles!time_entries_stopped_by_user_id_fkey(full_name,email)', paged ? { count: 'exact' } : undefined).order('clock_in_at', { ascending: false });
  request = filters.removed === 'true' && req.profile.role === 'ADMIN' ? request.not('deleted_at', 'is', null) : request.is('deleted_at', null);
  if (own) request = request.eq('user_id', req.profile.id);
  if (filters.userId) request = request.eq('user_id', filters.userId);
  if (filters.projectId) request = request.or('project_id.eq.' + filters.projectId + ',activities.cs.' + JSON.stringify([{ project_id: filters.projectId }]));
  if (filters.status === 'ACTIVE') request = request.is('clock_out_at', null);
  if (filters.status === 'COMPLETED') request = request.not('clock_out_at', 'is', null);
  const matchingIds = async (table, field, value) => {
    const term = String(value || '').trim().replace(/[,()]/g, ' '); if (!term) return null;
    const records = await query(db.from(table).select('id').ilike(field, `%${term}%`)); return records.map(record => record.id);
  };
  if (search.employee) { const ids = await matchingIds('profiles', 'full_name', search.employee); if (!ids?.length) return res.json(paged ? { items: [], total: 0, page, pageSize } : []); request = request.in('user_id', ids); }
  if (search.project) { const ids = await matchingIds('projects', 'name', search.project); if (!ids?.length) return res.json(paged ? { items: [], total: 0, page, pageSize } : []); request = request.in('project_id', ids); }
  if (filters.remarks === 'with' || filters.remarks === 'without') {
    const remarks = await query(db.from('admin_remarks').select('time_entry_id'));
    const ids = [...new Set(remarks.map(remark => remark.time_entry_id))];
    if (filters.remarks === 'with') { if (!ids.length) return res.json(paged ? { items: [], total: 0, page, pageSize } : []); request = request.in('id', ids); }
    else if (ids.length) request = request.not('id', 'in', `(${ids.join(',')})`);
  }
  if (search.q) {
    const term = String(search.q).trim().replace(/[,()]/g, ' ');
    if (term) {
      const pattern = `%${term}%`;
      const [people, projects] = await Promise.all([
        query(db.from('profiles').select('id').or(`full_name.ilike.${pattern},email.ilike.${pattern}`)),
        query(db.from('projects').select('id').ilike('name', pattern))
      ]);
      const userIds = people.map(person => person.id); const projectIds = projects.map(project => project.id);
      const matches = [`final_note.ilike.${pattern}`];
      if (userIds.length) matches.push(`user_id.in.(${userIds.join(',')})`);
      if (projectIds.length) matches.push(`project_id.in.(${projectIds.join(',')})`);
      request = request.or(matches.join(','));
    }
  }
  if (!paged) return res.json(await enrichPlannedAttendance(db,req.profile.id,await query(request)));
  const response = await request.range((page - 1) * pageSize, page * pageSize - 1); if (response.error) throw response.error;
  res.json({ items: await enrichPlannedAttendance(db,req.profile.id,response.data || []), total: response.count || 0, page, pageSize });
} catch (error) { next(error); } };
// GET serves listing controls only; private text searches are accepted in POST bodies.
app.get('/v1/time-entries', authenticate, activeOnly, listTimeEntries);
app.post('/v1/time-entries/search', authenticate, activeOnly, listTimeEntries);
app.get('/v1/time-leaderboard', authenticate, adminOnly, async (req, res, next) => { try {
  const [people, entries] = await Promise.all([
    query(db.from('profiles').select('id,full_name,profile_picture_url,role').eq('role', 'USER').eq('status', 'ACTIVE').is('permanently_deleted_at', null)),
    query(db.from('time_entries').select('user_id,duration_seconds').is('deleted_at', null).not('duration_seconds', 'is', null))
  ]);
  const totals = entries.reduce((result, entry) => {
    result[entry.user_id] = (result[entry.user_id] || 0) + Number(entry.duration_seconds || 0);
    return result;
  }, {});
  const ranked = people.map(person => ({ ...person, tracked_seconds: totals[person.id] || 0 })).sort((a, b) => b.tracked_seconds - a.tracked_seconds || (a.full_name || '').localeCompare(b.full_name || ''));
  const ownIndex = ranked.findIndex(person => person.id === req.profile.id);
  res.json({ leaders: ranked.slice(0, 10), my_rank: ownIndex === -1 ? null : ownIndex + 1, total_people: ranked.length });
} catch (error) { next(error); } });

app.get('/v1/admin-remarks', authenticate, activeOnly, async (req, res, next) => { try {
  let request = db.from('admin_remarks').select('*, profiles!admin_remarks_admin_user_id_fkey(full_name,email), time_entries!inner(user_id,deleted_at)').order('created_at', { ascending: false });
  if (req.profile.role !== 'ADMIN') request = request.eq('time_entries.user_id', req.profile.id).is('time_entries.deleted_at', null);
  if (req.query.timeEntryIds && req.profile.role === 'ADMIN') {
    const ids = String(req.query.timeEntryIds).split(',').filter(isUuid);
    if (!ids.length) return res.json([]);
    request = request.in('time_entry_id', ids);
  }
  res.json(await query(request));
} catch (error) { next(error); } });

app.post('/v1/admin-remarks/mark-read', authenticate, activeOnly, async (req, res, next) => { try {
  if (req.profile.role === 'ADMIN') return res.json({ marked: 0 });
  const entries = await query(db.from('time_entries').select('id').eq('user_id', req.profile.id));
  if (!entries.length) return res.json({ marked: 0 });
  const marked = await query(db.from('admin_remarks').update({ seen_at: new Date().toISOString() }).in('time_entry_id', entries.map(entry => entry.id)).is('seen_at', null).select('id'));
  res.json({ marked: marked.length });
} catch (error) { next(error); } });

// Enable only after the employee outbox and administrator review workflow ship.
function queuedClockEnabled(req, res, next) {
  if (process.env.ACE_QUEUED_CLOCK_ENABLED !== 'true') return fail(res, 404, 'Queued clock actions are unavailable');
  return next();
}

function queuedClockPayload(body) {
  if (!isUuid(body?.actionId) || !['clock_in', 'clock_out'].includes(body.type)) return null;
  const { actionId, type, tappedAt, anchorElapsedMs } = body;
  if (typeof tappedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(tappedAt)
      || tappedAt.startsWith('0000') || !Number.isFinite(Date.parse(tappedAt))
      || new Date(tappedAt).toISOString() !== tappedAt) return null;
  const projectId = optionalUuid(body.projectId);
  const activityProjectId = optionalUuid(body.activityProjectId);
  const entryId = optionalUuid(body.entryId);
  const clockInActionId = optionalUuid(body.clockInActionId);
  const anchorId = optionalUuid(body.anchorId);
  if ([projectId, activityProjectId, entryId, clockInActionId, anchorId].includes(undefined)) return null;
  if (anchorId ? (!Number.isInteger(anchorElapsedMs) || anchorElapsedMs < 0 || anchorElapsedMs > 900_000)
    : anchorElapsedMs != null) return null;
  const note = optionalText(body.note, 50);
  if (type === 'clock_out' && (!note || note.includes('\0') || projectId || Boolean(entryId) === Boolean(clockInActionId))) return null;
  if (type === 'clock_in' && (entryId || clockInActionId || activityProjectId || body.note != null)) return null;
  if (clockInActionId?.toLowerCase() === actionId.toLowerCase()) return null;
  return { actionId: actionId.toLowerCase(), payload: { type, tappedAt,
    ...(activityProjectId ? { activityProjectId: activityProjectId.toLowerCase() } : {}),
    projectId: projectId?.toLowerCase() ?? null, entryId: entryId?.toLowerCase() ?? null,
    clockInActionId: clockInActionId?.toLowerCase() ?? null, note,
    anchorId: anchorId?.toLowerCase() ?? null, anchorElapsedMs: anchorElapsedMs ?? null } };
}

function queuedClockPilot(req, res, next) {
  if (process.env.ACE_QUEUED_CLOCK_ALL_ACTIVE_EMPLOYEES === 'true') return next();
  const users = String(process.env.ACE_QUEUED_CLOCK_PILOT_USER_IDS || '').toLowerCase().split(',').map(value => value.trim());
  if (!users.includes(req.profile.id.toLowerCase())) return fail(res, 404, 'Queued clock actions are unavailable');
  return next();
}

app.post('/v1/time-entries/clock-sync/anchor', queuedClockEnabled, authenticate, employeeOnly, queuedClockPilot, async (req, res, next) => {
  try {
    if (process.env.ACE_QUEUED_CLOCK_PAUSED === 'true') return fail(res, 423, 'New queued taps are paused');
    if (!isUuid(req.authSessionId)) return fail(res, 401, 'Invalid or expired session');
    try {
      await sessionSecurity.authorizeVerifiedToken(req.authToken, req.profile.id);
    } catch (error) {
      if (error.status === 503) throw error;
      return fail(res, 401, 'Invalid or expired session');
    }
    const anchor = await query(db.from('clock_sync_anchors')
      .insert({ user_id: req.profile.id, session_id: req.authSessionId }).select('id,server_at').single());
    res.status(201).json({ anchorId: anchor.id, serverAt: anchor.server_at, queueLeaseSeconds: 86400 });
  } catch (error) { next(error); }
});

app.post('/v1/time-entries/clock-sync', queuedClockEnabled, authenticate, employeeOnly, queuedClockPilot, async (req, res, next) => {
  try {
    const receivedAt = new Date().toISOString();
    if (!isUuid(req.authSessionId)) return fail(res, 401, 'Invalid or expired session');
    const action = queuedClockPayload(req.body);
    if (!action) return fail(res, 400, 'Invalid queued clock action');
    const result = await query(db.rpc('sync_queued_clock_action', {
      p_user_id: req.profile.id, p_session_id: req.authSessionId, p_action_id: action.actionId,
      p_payload: action.payload, p_received_at: receivedAt, p_ip_address: req.ip,
      p_user_agent: req.get('user-agent'), p_request_id: req.requestId
    }));
    res.status(result.status).json(result.body);
  } catch (error) { next(error); }
});

app.get('/v1/time-entries/clock-sync/receipts/:id', queuedClockEnabled, authenticate, employeeOnly, queuedClockPilot, async (req, res, next) => {
  try {
    const owner = req.profile.id;
    const [receipt, reviews] = await Promise.all([
      query(db.from('queued_clock_actions').select('response,status_code,tapped_at,received_at').eq('user_id', owner).eq('action_id', req.params.id).maybeSingle()),
      query(db.from('queued_clock_reviews').select('code,decision,decision_reason,decided_at,accepted_entry,bucket').eq('user_id', owner).eq('action_id', req.params.id))
    ]);
    if (!receipt) return fail(res, 404, 'No matching clock action received');
    const mismatch = req.query.mismatch === '1';
    const review = reviews.find(item => mismatch ? item.code === 'ACTION_PAYLOAD_MISMATCH' : item.code !== 'ACTION_PAYLOAD_MISMATCH');
    if (mismatch && !review) return fail(res, 404, 'No matching clock review received');
    const original = mismatch
      ? { state: 'needs_review', code: review.code, bucket: review.bucket }
      : receipt.response;
    const outcome = !review?.decision ? original : {
      state: review.decision === 'accepted' ? 'confirmed' : 'rejected',
      code: review.code, reason: review.decision_reason, decidedAt: review.decided_at,
      entry: review.accepted_entry,
      acceptedLate: Date.parse(receipt.received_at) - Date.parse(receipt.tapped_at) > 600000
    };
    res.json({ outcome });
  } catch (error) { next(error); }
});

const queuedReviewSelect = '*, employee:profiles!queued_clock_reviews_user_id_fkey(full_name,email), reviewer:profiles!queued_clock_reviews_decided_by_fkey(full_name,email)';
const queuedReceiptFields = 'user_id,action_id,payload,tapped_at,received_at,clock_error_ms,device_category,status_code,response';

app.get('/v1/queued-clock-reviews', queuedClockEnabled, authenticate, adminOnly, async (req, res, next) => {
  try {
    const paging = { ...pageParams(req), paged: true };
    const bucket = req.query.bucket || 'timing';
    if (!['timing', 'integrity', 'missing'].includes(bucket)) return fail(res, 400, 'Unknown review bucket');
    let request = db.from('queued_clock_reviews').select(queuedReviewSelect, { count: 'exact' }).eq('bucket', bucket)
      .order('opened_at', { ascending: false }).order('id');
    request = req.query.resolved === 'true' ? request.not('decision', 'is', null) : request.is('decision', null);
    res.json(await pagedResult(request, paging));
  } catch (error) { next(error); }
});

app.get('/v1/queued-clock-reviews/metrics', queuedClockEnabled, authenticate, adminOnly, async (_req, res, next) => {
  try { res.json(await query(db.rpc('queued_clock_weekly_metrics'))); }
  catch (error) { next(error); }
});

app.get('/v1/queued-clock-reviews/:id', queuedClockEnabled, authenticate, adminOnly, async (req, res, next) => {
  try {
    const review = await query(db.from('queued_clock_reviews').select(queuedReviewSelect).eq('id', req.params.id).maybeSingle());
    if (!review) return fail(res, 404, 'Review was not found');
    const getReceipt = id => query(db.from('queued_clock_actions').select(queuedReceiptFields)
      .eq('user_id', review.user_id).eq('action_id', id).maybeSingle());
    const receipt = review.action_id ? await getReceipt(review.action_id) : null;
    const payload = receipt?.payload;
    let entryId = review.accepted_entry?.id || payload?.entryId || receipt?.response?.entry?.id;
    if (!entryId && payload?.clockInActionId) {
      const [dependency, accepted] = await Promise.all([
        getReceipt(payload.clockInActionId),
        query(db.from('queued_clock_reviews').select('accepted_entry').eq('user_id', review.user_id)
          .eq('action_id', payload.clockInActionId).eq('decision', 'accepted').maybeSingle())
      ]);
      entryId = dependency?.response?.entry?.id || accepted?.accepted_entry?.id;
    }
    let shift = null;
    const shifts = () => db.from('time_entries').select('id,clock_in_at,clock_out_at,deleted_at,final_note,stopped_by_at').eq('user_id', review.user_id);
    if (entryId) shift = await query(shifts().eq('id', entryId).maybeSingle());
    else if (payload?.type === 'clock_in') {
      shift = await query(shifts().is('deleted_at', null).or(`clock_out_at.is.null,clock_out_at.gt.${receipt.tapped_at}`)
        .order('clock_in_at', { ascending: false }).limit(1).maybeSingle());
    }
    let matchingReceipt = null;
    if (review.bucket === 'missing') {
      const { reportedAt, reportedActionId, type } = review.evidence;
      const request = db.from('queued_clock_actions').select('action_id,tapped_at,received_at').eq('user_id', review.user_id);
      if (reportedActionId) matchingReceipt = await query(request.eq('action_id', reportedActionId).maybeSingle());
      else {
        const reported = Date.parse(reportedAt);
        matchingReceipt = await query(request.eq('payload->>type', type)
          .gte('tapped_at', new Date(reported - 900000).toISOString()).lte('tapped_at', new Date(reported + 900000).toISOString())
          .order('received_at').limit(1).maybeSingle());
      }
    }
    res.json({ review, receipt, shift, matchingReceipt });
  } catch (error) { next(error); }
});

app.post('/v1/queued-clock-reviews/missing', queuedClockEnabled, authenticate, adminOnly, async (req, res, next) => {
  try {
    const { userId, type, reportedAt } = req.body;
    const actionId = optionalUuid(req.body.actionId);
    const detail = requireText(req.body.detail, 'Report details', 1000);
    if (!isUuid(userId) || actionId === undefined || !['clock_in', 'clock_out'].includes(type) ||
        !isTimestamp(reportedAt) || !/(Z|[+-]\d\d:\d\d)$/.test(reportedAt)) return fail(res, 400, 'Supply an employee, action and report time');
    const result = await query(db.rpc('open_missing_clock_review', {
      p_actor: req.profile.id, p_user: userId, p_type: type, p_reported_at: reportedAt,
      p_detail: detail, p_action_id: actionId, p_request_id: req.requestId
    }));
    if (result.error) return fail(res, result.status, result.error);
    res.status(result.status).json(result.review);
  } catch (error) { next(error); }
});

app.post('/v1/queued-clock-reviews/:id/decision', queuedClockEnabled, authenticate, adminOnly, async (req, res, next) => {
  try {
    const { decision } = req.body;
    const reason = requireText(req.body.reason, 'Decision reason', 1000);
    if (!['accepted', 'rejected'].includes(decision)) return fail(res, 400, 'Choose Accept or Reject');
    const result = await query(db.rpc('resolve_queued_clock_review', {
      p_actor: req.profile.id, p_id: req.params.id, p_decision: decision, p_reason: reason, p_request_id: req.requestId
    }));
    if (result.error) return fail(res, result.status, result.error);
    res.status(result.status).json(result.review);
  } catch (error) { next(error); }
});

app.post('/v1/time-entries/manual', authenticate, adminOnly, async (req, res, next) => { try {
  const { userId, actionId, clockInAt, clockOutAt } = req.body;
  const projectId = optionalUuid(req.body.projectId);
  const reason = requireText(req.body.reason, 'A correction reason', 500);
  if (!isUuid(userId) || !isUuid(actionId) || projectId === undefined ||
      !isTimestamp(clockInAt) || !isTimestamp(clockOutAt) ||
      !/(Z|[+-]\d\d:\d\d)$/.test(clockInAt) || !/(Z|[+-]\d\d:\d\d)$/.test(clockOutAt)) return fail(res, 400, 'Choose an employee and valid clock-in and clock-out times');
  const start = new Date(clockInAt), end = new Date(clockOutAt);
  if (end <= start || end > new Date()) return fail(res, 400, 'Clock-out must be after clock-in and cannot be in the future');
  const { data, error } = await db.rpc('admin_add_time_entry', {
    p_actor: req.profile.id, p_employee: userId, p_entry: actionId,
    p_clock_in: start.toISOString(), p_clock_out: end.toISOString(), p_project: projectId,
    p_reason: reason, p_ip: req.ip, p_agent: req.get('user-agent'), p_request: req.requestId
  });
  if (error) {
    if (error.message.includes('ADMIN_REQUIRED')) return fail(res, 403, 'Administrator access required');
    if (error.message.includes('EMPLOYEE_NOT_FOUND')) return fail(res, 404, 'Employee is unavailable');
    if (error.message.includes('PROJECT_UNAVAILABLE')) return fail(res, 400, 'Choose an active project');
    if (/TIME_ENTRY_OVERLAP|MANUAL_ENTRY_CONFLICT/.test(error.message)) return fail(res, 409, 'This time overlaps an existing entry. Review the employee history before saving');
    if (error.message.includes('INVALID_MANUAL_ENTRY')) return fail(res, 400, 'Check the times and correction reason');
    throw error;
  }
  res.status(201).json(data);
} catch (error) { next(error); } });

app.post('/v1/time-entries/clock-in', authenticate, activeOnly, async (req, res, next) => { try {
  const projectId = optionalUuid(req.body.projectId);
  if (projectId === undefined) return fail(res, 400, 'Invalid project ID');
  if (projectId) {
    const assignment = await query(db.from('user_projects').select('project_id')
      .eq('user_id', req.profile.id).eq('project_id', projectId).maybeSingle());
    if (!assignment) return fail(res, 403, 'You can only clock in to a project assigned to you');
  }
  const open = await query(db.from('time_entries').select('id').eq('user_id', req.profile.id).is('clock_out_at', null).maybeSingle());
  if (open) return fail(res, 409, 'You already have an active time entry');
  const assignment = await query(db.from('user_schedule_assignments').select('work_schedules(id,schedule_type,start_time,end_time,daily_elapsed_minutes,scheduled_weekdays)').eq('user_id', req.profile.id).maybeSingle());
  const schedule = assignment?.work_schedules;
  // Schedule time values are Asia/Manila wall-clock values by policy; copy
  // them as-is so later schedule edits cannot change this entry's snapshot.
  const scheduleSnapshot = schedule ? {
    schedule_id: schedule.id,
    schedule_type: schedule.schedule_type,
    scheduled_start_time: schedule.start_time,
    scheduled_end_time: schedule.end_time,
    target_seconds: schedule.daily_elapsed_minutes * 60,
    scheduled_weekdays: schedule.scheduled_weekdays
  } : {
    schedule_id: null,
    schedule_type: null,
    scheduled_start_time: null,
    scheduled_end_time: null,
    target_seconds: null,
    scheduled_weekdays: null
  };
  const { data: entry, error } = await db.rpc('clock_in_entry_with_audit', {
    p_actor_user_id: req.profile.id, p_project_id: projectId,
    p_schedule_id: scheduleSnapshot.schedule_id, p_schedule_type: scheduleSnapshot.schedule_type,
    p_scheduled_start_time: scheduleSnapshot.scheduled_start_time, p_scheduled_end_time: scheduleSnapshot.scheduled_end_time,
    p_target_seconds: scheduleSnapshot.target_seconds, p_scheduled_weekdays: scheduleSnapshot.scheduled_weekdays,
    p_ip_address: req.ip, p_user_agent: req.get('user-agent'), p_request_id: req.requestId
  });
  if (error) throw error;
  res.status(201).json(entry);
} catch (error) { next(error); } });

app.post('/v1/time-entries/:id/activities', authenticate, activeOnly, async (req, res, next) => {
  try {
    const { actionId } = req.body;
    const note = optionalText(req.body.note, 1000);
    const expectedActivityId = optionalUuid(req.body.expectedActivityId);
    const description = requireText(req.body.description, 'Activity description', 50);
    if (!isUuid(req.params.id) || note === undefined || expectedActivityId === undefined || !isUuid(actionId)) return fail(res, 400, 'Supply valid activity and project IDs');
    const { data, error } = await db.rpc('change_project_activity', {
      p_actor: req.profile.id, p_entry: req.params.id,
      p_description: description, p_note: note, p_action: actionId, p_expected_activity: expectedActivityId
    });
    if (error) {
      if (error.message.includes('ENTRY_NOT_FOUND')) return fail(res, 404, 'Time entry unavailable');
      if (error.message.includes('PROJECT_NOT_ASSIGNED')) return fail(res, 403, 'Choose an assigned active project');
      if (/ENTRY_ALREADY_CLOSED|ACTIVITY_TIME_CONFLICT|ACTIVITY_PAYLOAD_MISMATCH|ACTIVITY_CHANGED/.test(error.message)) return fail(res, 409, 'Refresh your shift before recording this activity');
      throw error;
    }
    res.status(201).json(data);
  } catch (error) { next(error); }
});

app.post('/v1/time-entries/:id/clock-out', authenticate, activeOnly, async (req, res, next) => { try {
  const note = requireText(req.body.note, 'A clock-out note', 50);
  const activityProjectId = optionalUuid(req.body.activityProjectId);
  if (activityProjectId === undefined) return fail(res, 400, 'Invalid activity project');
  if (activityProjectId) {
    const { data, error } = await db.rpc('clock_out_project_entry', {
      p_actor: req.profile.id, p_entry: req.params.id, p_role: req.profile.role,
      p_project: activityProjectId, p_note: note, p_now: new Date().toISOString(),
      p_ip: req.ip, p_agent: req.get('user-agent')
    });
    if (error) {
      if (error.message.includes('PROJECT_NOT_ASSIGNED')) return fail(res, 403, 'Choose an assigned active project');
      if (/ENTRY_ALREADY_CLOSED|ACTIVITY_TIME_CONFLICT/.test(error.message)) return fail(res, 409, 'Refresh your shift before clocking out');
      if (error.message.includes('NOT_FOUND_OR_FORBIDDEN')) return fail(res, 404, 'Time entry unavailable');
      throw error;
    }
    return res.json(data);
  }
  const { data: entry, error } = await db.rpc('clock_out_entry', {
    p_actor_user_id: req.profile.id, p_entry_id: req.params.id, p_actor_role: req.profile.role,
    p_final_note: note, p_now: new Date().toISOString(), p_ip_address: req.ip, p_user_agent: req.get('user-agent')
  });
  if (error) {
    if (error.code === 'P0001' && error.message === 'ENTRY_ALREADY_CLOSED') return fail(res, 409, 'ENTRY_ALREADY_CLOSED');
    if (error.code === 'P0001' && error.message === 'NOT_FOUND_OR_FORBIDDEN') return fail(res, 404, 'ENTRY_NOT_FOUND');
    throw error;
  }
  res.json(entry);
} catch (error) { next(error); } });

app.post('/v1/time-entries/:id/admin-stop', authenticate, adminOnly, async (req, res, next) => { try {
  const { data: entry, error } = await db.rpc('admin_stop_entry', { p_entry_id: req.params.id, p_actor_user_id: req.profile.id });
  if (error) {
    if (error.code === 'P0001' && error.message === 'ENTRY_ALREADY_CLOSED') return fail(res, 409, 'This shift is already stopped');
    if (error.code === 'P0001' && error.message === 'ENTRY_NOT_FOUND') return fail(res, 404, 'Time entry is unavailable');
    if (error.code === 'P0001' && error.message === 'NOT_EMPLOYEE_ENTRY') return fail(res, 403, 'Only employee shifts can be stopped by an administrator');
    throw error;
  }
  res.json(entry);
} catch (error) { next(error); } });

app.patch('/v1/time-entries/:id/admin-time', authenticate, adminOnly, async (req, res, next) => { try {
  const { clockInAt, clockOutAt } = req.body;
  if (!isTimestamp(clockInAt) || !isTimestamp(clockOutAt)) return fail(res, 400, 'A valid clock-in and clock-out date and time are required');
  const clockIn = new Date(clockInAt);
  const clockOut = new Date(clockOutAt);
  if (clockOut < clockIn) return fail(res, 400, 'Clock-out cannot be earlier than clock-in');
  const { data: entry, error } = await db.rpc('admin_correct_entry', {
    p_entry_id: req.params.id, p_actor_user_id: req.profile.id,
    p_clock_in: clockIn.toISOString(), p_clock_out: clockOut.toISOString()
  });
  if (error) {
    if (error.code === 'P0001' && error.message === 'ENTRY_NOT_FOUND') return fail(res, 404, 'Time entry is unavailable');
    if (error.code === 'P0001' && error.message === 'NOT_EMPLOYEE_ENTRY') return fail(res, 403, 'Only employee time entries can be corrected by an administrator');
    throw error;
  }
  res.json(entry);
} catch (error) { next(error); } });

app.post('/v1/time-entries/:id/overtime/approve', authenticate, adminOnly, async (req, res, next) => { try {
  const { data, error } = await db.rpc('approve_entry_overtime', { p_entry_id: req.params.id, p_admin_id: req.profile.id });
  if (error) { if (error.code === 'P0001') return fail(res, 400, error.message); throw error; }
  res.json(data);
} catch (error) { next(error); } });

app.get('/v1/time-entry-review', authenticate, adminOnly, async (req, res, next) => { try {
  const overdueBefore = new Date(Date.now() - 16 * 60 * 60 * 1000).toISOString();
  const [openEntries, correctedEntries] = await Promise.all([
    query(db.from('time_entries').select('id,clock_in_at,profiles!time_entries_user_id_fkey(full_name,email)').is('deleted_at', null).is('clock_out_at', null).lt('clock_in_at', overdueBefore).order('clock_in_at')),
    query(db.from('time_entries').select('id,clock_in_at,clock_out_at,stopped_by_at,profiles!time_entries_user_id_fkey(full_name,email)').is('deleted_at', null).not('stopped_by_at', 'is', null).order('stopped_by_at', { ascending: false }).limit(25))
  ]);
  const items = [
    ...openEntries.map(entry => ({ id: entry.id, type: 'MISSED_CLOCK_OUT', label: 'Possible missed clock-out', detail: `${entry.profiles?.full_name || entry.profiles?.email || 'Employee'} has been clocked in for over 16 hours.`, occurredAt: entry.clock_in_at })),
    ...correctedEntries.map(entry => ({ id: entry.id, type: 'ADMIN_STOP', label: 'Administrator-stopped shift', detail: `${entry.profiles?.full_name || entry.profiles?.email || 'Employee'} had a shift stopped by an administrator.`, occurredAt: entry.stopped_by_at }))
  ].sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
  res.json({ items, total: items.length });
} catch (error) { next(error); } });

app.post('/v1/time-entries/:id/remarks', authenticate, adminOnly, async (req, res, next) => { try {
  const remarkText = requireText(req.body.remark, 'Remark', 2000);
  const entry = await query(db.from('time_entries').select('user_id').eq('id', req.params.id).is('deleted_at', null).maybeSingle());
  if (!entry) return fail(res, 404, 'Time entry is unavailable');
  const remark = await query(db.from('admin_remarks').insert({ time_entry_id: req.params.id, admin_user_id: req.profile.id, remark: remarkText }).select().single());
  await audit(req, 'ADD_REMARK', 'TIME_ENTRY', req.params.id, 'Added administrator remark');
  res.status(201).json(remark);
} catch (error) { next(error); } });

app.delete('/v1/time-entries/:id', authenticate, adminOnly, async (req, res, next) => { try {
  const { data: entry, error } = await db.rpc('archive_time_entry_with_audit', {
    p_entry_id: req.params.id, p_actor_user_id: req.profile.id, p_operation: 'DELETE', p_request_id: req.requestId
  });
  if (error) {
    if (error.code === 'P0001' && error.message === 'ENTRY_OPEN') return fail(res, 409, 'Cannot delete an open shift. Clock the employee out first.');
    if (error.code === 'P0001' && error.message === 'ENTRY_NOT_FOUND') return fail(res, 404, 'Time entry is unavailable');
    throw error;
  }
  res.json(entry);
} catch (error) { next(error); } });

app.patch('/v1/time-entries/:id/restore', authenticate, adminOnly, async (req, res, next) => { try {
  const { data: entry, error } = await db.rpc('archive_time_entry_with_audit', {
    p_entry_id: req.params.id, p_actor_user_id: req.profile.id, p_operation: 'RESTORE', p_request_id: req.requestId
  });
  if (error) { if (error.code === 'P0001' && error.message === 'ENTRY_NOT_FOUND') return fail(res, 404, 'Time entry is unavailable'); throw error; }
  res.json(entry);
} catch (error) { next(error); } });

app.delete('/v1/time-entries/:id/permanent', authenticate, adminOnly, async (req, res, next) => { try {
  const { data: entry, error } = await db.rpc('archive_time_entry_with_audit', {
    p_entry_id: req.params.id, p_actor_user_id: req.profile.id, p_operation: 'PERMANENT_DELETE', p_request_id: req.requestId
  });
  if (error) { if (error.code === 'P0001' && error.message === 'ENTRY_NOT_FOUND') return fail(res, 404, 'Time entry is unavailable'); throw error; }
  res.json(entry);
} catch (error) { next(error); } });

app.post('/v1/reports', authenticate, adminOnly, async (req, res, next) => { try {
  const { reportType = 'TEAM_PERFORMANCE', dateFrom, dateTo, filters = {} } = req.body;
  const allowedReportTypes = ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM', 'TEAM_PERFORMANCE'];
  if (!allowedReportTypes.includes(reportType) || !isDate(dateFrom) || !isDate(dateTo) || dateFrom > dateTo) return fail(res, 400, 'A valid report type and date range are required');
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return fail(res, 400, 'Report filters must be an object');
  if (filters.exportMode !== undefined && !['ACTIVITY', 'DEFAULT'].includes(filters.exportMode)) return fail(res, 400, 'Invalid export content option');
  if (filters.exportTimeZone !== undefined && !['Asia/Manila','Asia/Jerusalem'].includes(filters.exportTimeZone)) return fail(res,400,'Choose Philippine or Israel time');
  const projectId = optionalUuid(filters.projectId);
  const userId = optionalUuid(filters.userId);
  const departmentId = optionalUuid(filters.departmentId);
  if ([projectId, userId, departmentId].includes(undefined)) return fail(res, 400, 'Invalid report filter ID');
  const safeFilters = { ...(filters.exportTimeZone ? { exportTimeZone:filters.exportTimeZone } : {}), ...(filters.exportMode ? { exportMode: filters.exportMode } : {}), ...(projectId ? { projectId } : {}), ...(userId ? { userId } : {}), ...(departmentId ? { departmentId } : {}) };
  let entries = db.from('time_entries').select(
    departmentId ? 'id, profiles!time_entries_user_id_fkey!inner(department_id)' : 'id',
    { count: 'exact', head: true }
  ).is('deleted_at', null).gte('clock_in_at', `${dateFrom}T00:00:00+08:00`).lt('clock_in_at', new Date(new Date(`${dateTo}T00:00:00+08:00`).getTime() + 86400000).toISOString());
  if (projectId) entries = entries.or('project_id.eq.' + projectId + ',activities.cs.' + JSON.stringify([{ project_id: projectId }]));
  if (userId) entries = entries.eq('user_id', userId);
  if (departmentId) entries = entries.eq('profiles.department_id', departmentId);
  const { count, error } = await entries;
  if (error) throw error;
  const report = await query(db.from('reports').insert({ created_by_user_id: req.profile.id, report_type: reportType, date_from: dateFrom, date_to: dateTo, filters: safeFilters, total_records: count || 0 }).select().single());
  await audit(req, 'GENERATE_REPORT', 'REPORT', report.id, `Generated ${reportType} report`);
  res.status(201).json(report);
} catch (error) { next(error); } });

app.get('/v1/reports', authenticate, adminOnly, async (req, res, next) => { try { const paging = pageParams(req); const request = db.from('reports').select('*, profiles!reports_created_by_user_id_fkey(full_name), report_exports(*)', paging.paged ? { count: 'exact' } : undefined).order('generated_at', { ascending: false }); res.json(await pagedResult(request, paging)); } catch (error) { next(error); } });
app.post('/v1/reports/:id/exports', authenticate, adminOnly, async (req, res, next) => { try { const fileName = requireText(req.body.fileName, 'File name', 255); const fileType = req.body.fileType || 'PDF'; const fileUrl = optionalText(req.body.fileUrl, 2048); if (!['CSV', 'XLSX', 'PDF'].includes(fileType) || fileUrl === undefined) return fail(res, 400, 'Invalid export details'); const item = await query(db.from('report_exports').insert({ report_id: req.params.id, exported_by_user_id: req.profile.id, file_name: fileName, file_type: fileType, file_url: fileUrl }).select().single()); await audit(req, 'EXPORT_REPORT', 'REPORT', req.params.id, `Exported ${fileType} report`); res.status(201).json(item); } catch (error) { next(error); } });
app.post('/v1/time-entry-exports', authenticate, adminOnly, async (req, res, next) => { try {
  const format = ['PDF', 'XLSX', 'CSV'].includes(req.body.format) ? req.body.format : null;
  const { dateFrom, dateTo, filters = {} } = req.body;
  if (!format || !isDate(dateFrom) || !isDate(dateTo) || dateFrom > dateTo || !filters || typeof filters !== 'object' || Array.isArray(filters)) return fail(res, 400, 'Provide valid export details');
  if (filters.exportMode !== undefined && !['ACTIVITY', 'DEFAULT'].includes(filters.exportMode)) return fail(res, 400, 'Invalid export content option');
  if (filters.exportTimeZone !== undefined && !['Asia/Manila','Asia/Jerusalem'].includes(filters.exportTimeZone)) return fail(res,400,'Choose Philippine or Israel time');
  const projectId = optionalUuid(filters.projectId); const userId = optionalUuid(filters.userId);
  const status = filters.status || null;
  if ([projectId, userId].includes(undefined) || ![null, 'ACTIVE', 'COMPLETED'].includes(status)) return fail(res, 400, 'Invalid export filters');
  let entries = db.from('time_entries').select('id', { count: 'exact', head: true }).is('deleted_at', null)
    .gte('clock_in_at', `${dateFrom}T00:00:00+08:00`)
    .lt('clock_in_at', new Date(new Date(`${dateTo}T00:00:00+08:00`).getTime() + 86400000).toISOString());
  if (projectId) entries = entries.or('project_id.eq.' + projectId + ',activities.cs.' + JSON.stringify([{ project_id: projectId }]));
  if (userId) entries = entries.eq('user_id', userId);
  if (status === 'ACTIVE') entries = entries.is('clock_out_at', null);
  if (status === 'COMPLETED') entries = entries.not('clock_out_at', 'is', null);
  const { count, error } = await entries;
  if (error) throw error;
  const safeFilters = { ...(filters.exportTimeZone ? { exportTimeZone:filters.exportTimeZone } : {}), ...(filters.exportMode ? { exportMode: filters.exportMode } : {}), ...(projectId ? { projectId } : {}), ...(userId ? { userId } : {}), ...(status ? { status } : {}) };
  const report = await query(db.from('reports').insert({ created_by_user_id: req.profile.id, report_type: 'CUSTOM', date_from: dateFrom, date_to: dateTo, filters: safeFilters, total_records: count || 0 }).select().single());
  await query(db.from('report_exports').insert({ report_id: report.id, exported_by_user_id: req.profile.id, file_name: `time-entries-${dateFrom}-to-${dateTo}.${format.toLowerCase()}`, file_type: format, file_url: null }));
  const exportAudit = { user_id: req.profile.id, action: 'EXPORT_TIME_ENTRIES', entity_type: 'REPORT', entity_id: report.id, description: `Exported ${count || 0} time entries as ${format} for ${dateFrom} to ${dateTo}`, details: auditRequestDetails(req), ip_address: req.ip, user_agent: req.get('user-agent'), request_id: req.requestId };
  await query(db.from('audit_logs').insert(exportAudit).then(result => recoverLegacyAuditInsert(db, result, exportAudit)));
  res.status(201).json(report);
} catch (error) { next(error); } });

app.delete('/v1/reports/:id', authenticate, adminOnly, async (req, res, next) => { try {
  const report = await query(db.from('reports').delete().eq('id', req.params.id).select().single());
  await audit(req, 'DELETE_REPORT', 'REPORT', report.id, `Deleted generated ${report.report_type} report`, report);
  res.json(report);
} catch (error) { next(error); } });

app.get('/v1/audit-logs', authenticate, adminOnly, async (req, res, next) => { try {
  const paging = pageParams(req);
  const search = String(req.query.q || '').slice(0,200).replace(/[,()]/g,' ');
  const matchingIds = await auditNameSearch(db,search);
  const build = rich => {
    let request = db.from('audit_logs').select('*, profiles(full_name,email)', paging.paged ? {count:'exact'} : undefined).order('created_at',{ascending:false});
    if(search)request=request.or(['action','description',...(rich?['details->>inputs','details->>changes','details->>record','details->>actor']:[])].map(field=>field+'.ilike.%'+search+'%').concat(matchingIds.map(id=>'description.ilike.%'+id+'%')).join(','));
    return paging.paged?request:request.limit(250);
  };
  try { res.json(await resolveAuditLabels(db, await pagedResult(build(true),paging))); }
  catch(error) {
    if(!['PGRST204','42703'].includes(error.code)||!/\bdetails\b/i.test(error.message||''))throw error;
    res.json(await resolveAuditLabels(db, await pagedResult(build(false),paging)));
  }
} catch(error){next(error);} });

app.use((error, _, res, __) => {
  // Keep diagnostics server-side. Never return database/provider details,
  // paths, or request data to a browser.
  console.error(error?.message || error);
  if (error?.message === 'Origin is not allowed') return fail(res, 403, 'Origin is not allowed');
  if (error?.type === 'entity.parse.failed') return fail(res, 400, 'Request body must contain valid JSON');
  if (error?.type === 'entity.too.large') return fail(res, 413, 'Request body is too large');
  if (error?.status && error.expose) return fail(res, error.status, error.message);
  if (error?.message === 'PROJECT_HISTORY_EXISTS') return fail(res,409,'This project has attendance history. Archive it instead of deleting it.');
  if (error?.message === 'PROJECT_NOT_AVAILABLE') return fail(res,400,'This project is paused, archived or outside its start/end dates. Refresh and choose an available project.');
  if (error?.code === '23514' && error?.constraint?.startsWith('projects_')) return fail(res,400,'Check the project type, status, name, color and date range.');
  if (error?.code === '23505' && error?.constraint === 'projects_active_name_unique') return fail(res,409,'An active project or campaign already uses this name.');
  if (error?.code === '23505') return fail(res, 409, 'A record with that value already exists');
  if (error?.code === 'P0001' && error?.message === 'TIME_ENTRY_OVERLAP') return fail(res, 409, 'This time overlaps an administrator-added entry. Review the employee history');
  if (error?.code === '23503') return fail(res, 409, 'This record is connected to company history and must remain archived');
  fail(res, 500, 'Unexpected server error');
});

app.listen(process.env.PORT || 3000);
