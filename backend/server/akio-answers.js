// Editable, predefined ACE help answers. No provider calls or record mutations.
const answers = [
  ['clock_out', /\b(clock out|end (my |a |the )?shift|finish (my |a |the )?shift)\b/, 'On your employee Dashboard, click Clock Out, enter the required note and confirm. Wait for confirmation, then check My time entries. Akio cannot clock you out.'],
  ['clock_in', /\b(clock in|start (my |a |the )?shift)\b/, 'On your employee Dashboard, click Clock In, choose a project if prompted and confirm. Wait for confirmation before starting work. Akio cannot clock you in.'],
  ['history', /\b(time entr\w*|attendance|history|worked hours)\b/, 'Employees: open My time entries. Administrators: open Time entries. Clients: open History and choose an assigned project and date range. I cannot read or change attendance from chat.'],
  ['exports', /\b(export\w*|csv|excel|pdf|download)\b/, 'On a time-entry page where you have export permission, click Export entries. Check the dates, employee, project, timezone and export mode, then choose Save CSV, Save Excel or Save as PDF.'],
  ['profile', /\b(profile|photo|picture|avatar)\b/, 'Open your account menu, choose Profile & settings, select your profile photo and save. Refresh to confirm the change.'],
  ['access', /\b(access|log in|login|sign in|invite\w*|banned|permission\w*)\b/, 'Sign in with your invited Google account. If access is denied, ask your administrator to check your account status and role. Never share passwords, API keys or sign-in tokens in chat.'],
  ['schedules', /\b(schedule\w*|plan\w*|shift\w*)\b/, 'Administrators can open Schedules. Clients with planning permission can open Plan shifts for assigned projects. Choose the project and date before preparing shifts; employees see published shifts.'],
  ['departments', /\b(department\w*)\b/, 'Administrators can open Departments and click Add Department. Enter the details and save. Akio cannot create or change departments.'],
  ['projects', /\b(project\w*|campaign\w*)\b/, 'Administrators manage projects in Projects & Campaign. Employees and clients only see projects granted to them. Ask an administrator if an expected project is missing.'],
  ['tutorial', /\b(tutorial|onboarding|guide)\b/, 'Open your account menu and choose Restart tutorial if available. This restarts the walkthrough without deleting your work records.'],
  ['greeting', /^(hi|hello|hey|help|hello akio|hi akio)[!.? ]*$/, 'Hi! I’m Akio, ACE’s help chatbot. I use predefined answers about clock-in/out, time entries, exports, profiles, schedules and account access. Choose a suggested question or type your question.']
];

export function predefinedAnswer(content) {
  const text=String(content).normalize('NFKC').toLowerCase().replace(/[–—_-]/g,' ').replace(/\s+/g,' ').trim();
  const match=answers.find(([,pattern])=>pattern.test(text));
  return match ? {intent:match[0],text:match[2]} : {
    intent:'unsupported',
    text:'I only have predefined ACE help answers. Try asking about clock-in/out, time entries, exports, profile photos, schedules or account access. For anything else, contact your administrator.'
  };
}
