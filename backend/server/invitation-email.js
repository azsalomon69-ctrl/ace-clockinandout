// Table-based invitation email. Keep essential content readable when images, fonts or styles are blocked.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  '\'': '&#39;'
}[char]));

const roles = {
  ADMIN: {
    name: 'Administrator',
    heading: 'Your team’s workspace is ready.',
    intro: 'Bring your people, schedules and recorded time together.',
    capabilities: [ 'Manage people, departments and projects.', 'Prepare schedules and review recorded work.', 'Find reports and review administrative activity.' ],
    next: 'Open your admin dashboard',
    nextCopy: 'Start with your overview, then explore people, projects and time entries.'
  },
  USER: {
    name: 'Employee',
    heading: 'Make room for your working day.',
    intro: 'Your shifts, your recorded hours and your work—all in one place.',
    capabilities: [ 'Check your shifts and current clock status.', 'Clock in and out when you are ready to work.', 'Review your time entries, activities and feedback.' ],
    next: 'Get to know your shift view',
    nextCopy: 'Check your schedule and clock status before you start work.'
  },
  CLIENT: {
    name: 'Client',
    heading: 'Stay close to your team’s work.',
    intro: 'A clear view of attendance and recorded work for the projects shared with you.',
    capabilities: [ 'View attendance, hours and activities for shared projects.', 'Filter records and export PDF, CSV or Excel reports available to your account.', 'Plan shifts only when your administrator grants planning access.' ],
    next: 'Explore your shared workspace',
    nextCopy: 'Check today’s attendance, history or employees. Missing a project? Ask your administrator to check your access.'
  }
};

export function buildInvitationEmail({email: email, role: role, invitedBy: invitedBy, applicationUrl: applicationUrl}) {
  const origin = new URL(applicationUrl);
  if (![ 'https:', 'http:' ].includes(origin.protocol)) throw Error('Invitation application URL must use HTTP or HTTPS');
  const details = Object.hasOwn(roles, role) ? roles[role] : roles.USER, recipient = escape(email), inviterName = String(invitedBy || 'Your ACE administrator').replace(/\s+/g, ' ').trim();
  const loginUrl = new URL('/login', origin).href, logoUrl = new URL('/assets/images/ace-email-mark.png', origin).href, fontUrl = new URL('/assets/fonts/geist/Geist-Sans-Variable.woff2', origin).href;
  const preheader = inviterName + ' invited you to ACE Clock with ' + details.name.toLowerCase() + ' access.';
  const steps = [ [ 'Sign in with Google', 'Choose the invited Google account above. No new password needed.' ], [ 'Make ACE your own', 'Choose your look and goals in the optional welcome setup. Return anytime: account menu → Learning Center → Welcome & setup.' ], [ details.next, details.nextCopy ] ];
  const font = '\'Geist Sans\',Arial,Helvetica,sans-serif';
  const text = [ details.heading, '', preheader, '', 'Your Google account: ' + email, 'Use this exact account when signing in with Google.', '', 'Sign in to ACE: ' + loginUrl, '', 'Your ' + details.name.toLowerCase() + ' access:', ...details.capabilities.map(item => '• ' + item), '', 'Your first few steps:', ...steps.map((step, i) => i + 1 + '. ' + step[0] + ' — ' + step[1]), '', 'Your administrator controls your role and project access. Your choices in welcome setup do not change those permissions.', '', 'Need a hand? Contact your administrator or HR representative. If you weren’t expecting this invitation, you can ignore it.', '', 'ACE Clock · ACE Outsource Solutions' ].join('\n');
  const stepRows = steps.map(([title, copy], index) => '<tr><td width="36" valign="top" style="width:36px;padding:0 12px 22px 0"><span class="email-step" style="display:block;width:28px;height:28px;border:1px solid #d4d4d4;border-radius:50%;font-size:12px;line-height:28px;text-align:center;color:#525252">' + (index + 1) + '</span></td><td valign="top" style="padding:0 0 22px"><p class="email-title" style="margin:0 0 5px;font-weight:600;font-size:15px;line-height:22px;color:#171717">' + escape(title) + '</p><p class="email-copy" style="margin:0;font-size:14px;line-height:23px;color:#525252">' + escape(copy) + '</p></td></tr>').join('');
  const tokens = {
    FONT_URL: escape(fontUrl),
    FONT_FAMILY: font,
    PREHEADER: escape(preheader),
    LOGO_URL: escape(logoUrl),
    ROLE_LOWER: escape(details.name.toLowerCase()),
    ROLE: escape(details.name),
    HEADING: escape(details.heading),
    INVITER: escape(inviterName),
    INTRO: escape(details.intro),
    RECIPIENT: recipient,
    CAPABILITIES: details.capabilities.map(item => '<li>' + escape(item) + '</li>').join(''),
    STEPS: stepRows,
    LOGIN_TEXT: escape(loginUrl),
    LOGIN_URL: escape(loginUrl)
  };
  return {
    subject: 'Your ACE Clock invitation - ' + details.name,
    text: text,
    html: `<!doctype html>\n<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Your ACE Clock invitation</title>\n<style>\n@font-face{font-family:'Geist Sans';src:url('{{FONT_URL}}') format('woff2');font-style:normal;font-weight:100 900;font-display:swap}\n:root{color-scheme:light dark;supported-color-schemes:light dark}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}\n@media(max-width:600px){.email-shell{padding:20px 12px!important}.email-pad{padding-left:22px!important;padding-right:22px!important}.email-heading{font-size:28px!important;line-height:34px!important}.email-content{padding-top:26px!important}.email-button-table{width:100%!important}}\n@media(prefers-color-scheme:dark){.email-bg{background-color:#0a0a0a!important}.email-card{background-color:#171717!important;border-color:#404040!important}.email-title{color:#fafafa!important}.email-copy{color:#d4d4d4!important}.email-muted{color:#a3a3a3!important}.email-account,.email-footer{background-color:#202020!important;border-color:#404040!important}.email-pill,.email-step{background-color:#262626!important;border-color:#525252!important;color:#e5e5e5!important}.email-rule{border-color:#404040!important}.email-button{background-color:#fafafa!important;border-color:#fafafa!important;color:#171717!important}.email-link{color:#e5e5e5!important}}\n</style>\x3c!--[if mso]><style>body,table,td,a,p,h1,h2,span,strong{font-family:Arial,Helvetica,sans-serif!important}</style><![endif]--\x3e</head>\n<body class="email-bg" style="margin:0;padding:0;background-color:#f5f5f5;color:#171717;font-family:{{FONT_FAMILY}};font-size:14px;line-height:23px;-webkit-text-size-adjust:100%">\n<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">{{PREHEADER}}</div>\n<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="email-bg" bgcolor="#f5f5f5"><tr><td class="email-shell" align="center" style="padding:36px 16px">\n\x3c!--[if mso]><table role="presentation" align="center" width="600"><tr><td><![endif]--\x3e\n<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;table-layout:fixed;font-family:{{FONT_FAMILY}}">\n<tr><td style="padding:0 4px 20px"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td width="48" style="width:48px"><img src="{{LOGO_URL}}" alt="ACE Clock" width="48" height="48" style="display:block;width:48px;height:48px;border:0;border-radius:8px"></td><td style="padding-left:12px"><p class="email-title" style="margin:0;color:#171717;font-size:19px;line-height:25px;font-weight:600;letter-spacing:-.5px">ACE Clock</p><p class="email-muted" style="margin:2px 0 0;color:#737373;font-size:12px;line-height:18px">ACE Outsource Solutions</p></td></tr></table></td></tr>\n<tr><td class="email-card" bgcolor="#ffffff" style="border:1px solid #e5e5e5;border-radius:12px;background-color:#ffffff"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">\n<tr><td class="email-pad email-content" style="padding:32px 32px 22px"><span class="email-pill" style="display:inline-block;background-color:#f5f5f5;border:1px solid #e5e5e5;border-radius:6px;padding:4px 9px;font-size:12px;line-height:20px;color:#525252">{{ROLE}} invitation</span><h1 class="email-title email-heading" style="margin:20px 0 14px;font-size:32px;line-height:39px;font-weight:600;letter-spacing:-1px;color:#171717">{{HEADING}}</h1><p class="email-copy" style="margin:0 0 12px;color:#525252;font-size:15px;line-height:25px;overflow-wrap:anywhere;word-break:break-word"><strong class="email-title" style="color:#171717;font-weight:600">{{INVITER}}</strong> invited you to ACE Clock with {{ROLE_LOWER}} access.</p><p class="email-copy" style="margin:0;color:#525252;font-size:14px;line-height:24px">{{INTRO}}</p></td></tr>\n<tr><td class="email-pad" style="padding:0 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-account" bgcolor="#f5f5f5" style="padding:16px;border:1px solid #e5e5e5;border-radius:8px;background-color:#f5f5f5"><p class="email-muted" style="margin:0 0 5px;color:#737373;font-size:12px;line-height:18px">Your Google account</p><p class="email-title" style="margin:0 0 5px;color:#171717;font-size:16px;font-weight:600;line-height:24px;word-break:break-word;overflow-wrap:anywhere">{{RECIPIENT}}</p><p class="email-copy" style="margin:0;color:#525252;font-size:13px;line-height:21px">Use this exact account when signing in with Google.</p></td></tr></table></td></tr>\n<tr><td class="email-pad" style="padding:24px 32px 28px">\n\x3c!--[if mso]><v:roundrect href="{{LOGIN_URL}}" style="height:48px;v-text-anchor:middle;width:240px" arcsize="14%" strokecolor="#171717" fillcolor="#171717"><w:anchorlock/><center style="font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff">Sign in to ACE</center></v:roundrect><![endif]--\x3e\n\x3c!--[if !mso]>\x3c!--\x3e<table class="email-button-table" role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="width:100%;max-width:240px"><tr><td class="email-button" bgcolor="#171717" style="border-radius:7px;background-color:#171717"><a class="email-button" href="{{LOGIN_URL}}" target="_blank" style="display:block;padding:13px 20px;border:1px solid #171717;border-radius:7px;background-color:#171717;color:#ffffff;font-size:15px;line-height:22px;font-weight:500;text-decoration:none;text-align:center">Sign in to ACE</a></td></tr></table>\x3c!--<![endif]--\x3e<p class="email-muted" style="margin:10px 0 0;color:#737373;font-size:12px;line-height:20px">Continue with Google. No new password needed.</p></td></tr>\n<tr><td class="email-pad" style="padding:0 32px 24px"><h2 class="email-title" style="margin:0 0 12px;color:#171717;font-size:16px;line-height:23px;font-weight:600">Your {{ROLE_LOWER}} access</h2><ul class="email-copy" style="margin:0;padding-left:19px;color:#525252;font-size:14px;line-height:25px">{{CAPABILITIES}}</ul><p class="email-muted" style="margin:12px 0 0;font-size:12px;line-height:21px;color:#737373">Your administrator controls your role and project access. Welcome setup does not change those permissions.</p></td></tr>\n<tr><td class="email-pad" style="padding:0 32px 8px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td class="email-rule" style="padding-top:24px;border-top:1px solid #e5e5e5"><h2 class="email-title" style="margin:0 0 20px;color:#171717;font-size:18px;line-height:25px;font-weight:600">A simple way to get started</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">{{STEPS}}</table></td></tr></table></td></tr>\n<tr><td class="email-pad email-footer email-rule" bgcolor="#f5f5f5" style="padding:18px 32px;background-color:#f5f5f5;border-top:1px solid #e5e5e5;border-radius:0 0 12px 12px"><p class="email-copy" style="margin:0;color:#525252;font-size:13px;line-height:22px"><strong class="email-title" style="color:#171717;font-weight:600">Need a hand?</strong> Contact your administrator or HR representative. If you weren’t expecting this invitation, you can ignore it.</p></td></tr>\n</table></td></tr><tr><td style="padding:20px 4px 0"><p class="email-muted" style="margin:0;color:#737373;font-size:12px;line-height:21px">Button not working? Open <a class="email-link" href="{{LOGIN_URL}}" style="color:#525252;text-decoration:underline;word-break:break-all">{{LOGIN_TEXT}}</a> and choose Continue with Google.</p><p class="email-muted" style="margin:12px 0 0;color:#737373;font-size:12px;line-height:18px">ACE Clock · ACE Outsource Solutions</p></td></tr></table>\n\x3c!--[if mso]></td></tr></table><![endif]--\x3e\n</td></tr></table></body></html>`.replace(/\{\{([A-Z_]+)\}\}/g, (_match, key) => tokens[key])
  };
}
