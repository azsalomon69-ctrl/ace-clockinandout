import { URL } from 'node:url';

export function apiOrigin(apiUrl) {
  const parsed = new URL(apiUrl);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Frontend API URL must use HTTP(S) without credentials.');
  }
  return parsed.origin;
}

// One policy template feeds both _headers-compatible hosts and Render settings.
export function renderSecurityHeaders(template, apiUrl) {
  if (!template.includes('{{ACE_API_ORIGIN}}')) throw new Error('Missing API origin in frontend header template.');
  const output = template.replaceAll('{{ACE_API_ORIGIN}}', apiOrigin(apiUrl));
  if (/\{\{[^}]+\}\}/.test(output)) throw new Error('Unresolved frontend header placeholder.');
  return output;
}

export function renderHeaderRules(headers) {
  let path;
  const rules = [];
  for (const line of headers.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) { path = line.trim(); continue; }
    const match = line.match(/^\s+([^:]+):\s*(.+)$/);
    if (!path || !match) throw new Error('Invalid frontend header rule.');
    rules.push({path, name:match[1], value:match[2].trim()});
  }
  return rules;
}
