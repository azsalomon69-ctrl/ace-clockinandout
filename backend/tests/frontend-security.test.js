import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { apiOrigin, renderSecurityHeaders, renderHeaderRules } from '../../scripts/frontend-security.mjs';
const template=readFileSync(new URL('../../frontend/_headers',import.meta.url),'utf8');
for(const [name,url] of [['staging','https://aceclock-staging-api.onrender.com'],['production','https://ace-clockinandout.onrender.com'],['local','http://localhost:3000']]) {
 test('frontend security policy matches '+name+' API',()=>{
  const output=renderSecurityHeaders(template,url+'/v1');
  const rules=renderHeaderRules(output),headers=Object.fromEntries(rules.map(r=>[r.name,r.value]));
  const csp=headers['Content-Security-Policy'];
  assert.ok(csp.split(';').find(s=>s.trim().startsWith('connect-src ')).split(' ').includes(url));
  assert.ok(!output.includes('{{'));
  assert.equal(headers['X-Frame-Options'],'DENY');
  assert.equal(headers['X-Content-Type-Options'],'nosniff');
  assert.match(csp,/frame-ancestors 'none'/);
  assert.match(csp,/script-src 'self';/);
  assert.doesNotMatch(csp,/unsafe-eval|script-src[^;]*unsafe-inline/);
  assert.ok(rules.every(r=>r.path==='/*'));
  if(name==='staging')assert.ok(!csp.includes('https://ace-clockinandout.onrender.com'));
 });
}
test('API origin cannot inject a header or credentials',()=>{
 assert.equal(apiOrigin('https://api.example.test/path?q=anything#hash'),'https://api.example.test');
 for(const url of ['data:text/plain,test','https://user:pass@example.test','not a url'])assert.throws(()=>apiOrigin(url));
 assert.throws(()=>renderSecurityHeaders('/*\n  X-Test: missing','https://example.test'));
 assert.throws(()=>renderSecurityHeaders('{{ACE_API_ORIGIN}} {{UNKNOWN}}','https://example.test'));
});
test('Render header output preserves policy and values without host-specific syntax',()=>{
 const rules=renderHeaderRules(renderSecurityHeaders(template,'https://api.example.test'));
 assert.equal(rules.length,7);
 assert.ok(rules.some(r=>r.name==='Referrer-Policy'&&r.value==='strict-origin-when-cross-origin'));
 assert.throws(()=>renderHeaderRules('  Missing-path: value'));
});
