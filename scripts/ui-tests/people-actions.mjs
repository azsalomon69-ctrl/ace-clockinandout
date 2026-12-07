import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { learningBrowser } from '../../backend/tests/helpers/learning-browser.mjs';
const { browser, context, states } = await learningBrowser();
states.ADMIN = {version:1,welcome:'skipped',tutorials:{},checklist:{},goals:[],preferred:[],appearance:{},dismissed:true};
await context.addInitScript(() => {
  const request = window.ACEAuth.request;
  window.ACEAuth.request = async (url, options) => {
    if (url === '/v1/me') await new Promise(resolve => setTimeout(resolve, 900));
    return request(url, options);
  };
});
// Exercise production minification as well as source files without real auth writes.
if (process.env.FRONTEND_BUILD === '1') {
  const omitted = new Set(fs.readdirSync('dist/assets/js').filter(name => {
    const code = fs.readFileSync(path.join('dist/assets/js', name), 'utf8');
    return code.includes('window.ACE_API_URL=') || code.includes('createClient') && code.includes('supabase');
  }).map(name => '/assets/js/' + name));
  const securityHeaders=Object.fromEntries(JSON.parse(fs.readFileSync('dist/render-headers.json','utf8')).map(r=>[r.name,r.value]));
  await context.route('https://preview.test/**', async route => {
    const url = new URL(route.request().url());
    const file = path.join(process.cwd(), 'dist', url.pathname);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fallback();
    let body = fs.readFileSync(file);
    if (file.endsWith('.html')) body = body.toString().replace(/<script[^>]+src="([^"]+)"[^>]*><\/script>/g, (tag, src) => omitted.has(new URL(src, 'http://preview.test').pathname) ? '' : tag);
    return route.fulfill({body,headers:securityHeaders,contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':file.endsWith('.png')?'image/png':'image/svg+xml'});
  });
}
try {
  const page = await context.newPage();
  await page.setViewportSize({width:Number(process.env.VIEWPORT_WIDTH)||1440,height:900});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto((process.env.FRONTEND_BUILD === '1'?'https':'http')+'://preview.test/departments.html', {waitUntil:'domcontentloaded'});
  await page.locator('#peopleSearch').focus();
  await page.waitForFunction(() => AppState.isAuthenticated);
  await page.waitForTimeout(500);
  await page.locator('#sectionAction').click();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#adminActionModal.active').count(), 1, 'Add department opens after delayed sign-in with search focused');
  // Failed saves remain actionable; repeated clicks cannot submit twice.
  await page.evaluate(() => {
    const request = ACEAuth.request;
    window.departmentWrites = [];
    window.departmentFail = true;
    ACEAuth.request = async (url, options = {}) => {
      if (url === '/v1/departments' && options.method === 'POST') {
        departmentWrites.push(JSON.parse(options.body));
        await new Promise(resolve => setTimeout(resolve, 150));
        if (departmentFail) throw Error('Test save unavailable');
        return { id: '00000000-0000-4000-8000-000000000099', name: JSON.parse(options.body).name };
      }
      return request(url, options);
    };
  });
  await page.locator('#adminField0').fill('Quality assurance');
  await page.locator('#adminActionForm').evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.waitForFunction(() => document.querySelector('#toastContainer').textContent.includes('Test save unavailable'));
  assert.equal(await page.evaluate(() => departmentWrites.length), 1);
  assert.equal(await page.locator('#adminActionForm button[type=submit]').isEnabled(), true);
  await page.evaluate(() => { departmentFail = false; });
  await page.locator('#adminActionForm button[type=submit]').click();
  await page.waitForFunction(() => !document.querySelector('#adminActionModal').classList.contains('active'));
  assert.equal(await page.evaluate(() => departmentWrites.length), 2);
  // Related create buttons and return navigation retain working handlers.
  for (const route of ['/users.html', '/projects.html', '/departments.html']) {
    await page.evaluate(route => ACEDashboardNavigate(route), route);
    await page.locator('#sectionAction').click();
    await page.waitForFunction(() => Boolean(document.querySelector('.modal.active')));
    await page.locator('.modal.active .modal-close').click();
  }
  await page.locator('#peopleEditDepartment').click();
  await page.waitForFunction(() => Boolean(document.querySelector('#adminActionModal.active')));
  assert.match(await page.locator('#adminActionModalTitle').innerText(), /Edit/);
  await page.locator('#adminActionModal .modal-close').click();
  assert.deepEqual(errors, []);
  console.log('Department startup action passed');
} finally { await browser.close(); }
