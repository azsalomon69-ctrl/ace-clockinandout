// Test-only authentication and sample records; actual application HTML/CSS/JS run unchanged.
import fs from 'node:fs';

import path from 'node:path';

import { createRequire } from 'node:module';

export async function learningBrowser() {
  const {chromium: chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const b = await chromium.launch({
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    headless: true
  });
  const c = await b.newContext({
    timezoneId: 'Asia/Manila',
    reducedMotion: 'reduce'
  });
  const states = {};
  let syncing = true;
  await c.exposeFunction('learningRequest', (role, options) => {
    if (!syncing) throw Error('Offline');
    const old = states[role] || (states[role] = {
      version: 1,
      welcome: 'new',
      goals: [],
      preferred: [],
      tutorials: {},
      checklist: {},
      appearance: {},
      minimized: true,
      dismissed: false
    });
    if (options?.method === 'PATCH') {
      const p = JSON.parse(options.body);
      states[role] = {
        ...old,
        ...p,
        tutorials: {
          ...old.tutorials,
          ...p.tutorials
        },
        checklist: {
          ...old.checklist,
          ...p.checklist
        },
        appearance: {
          ...old.appearance,
          ...p.appearance
        }
      };
    }
    return {
      state: structuredClone(states[role]),
      permissions: {
        planning: role === 'ADMIN'
      }
    };
  });
  await c.addInitScript(() => {
    const RealDate = Date, now = RealDate.parse('2026-12-05T06:24:00Z');
    window.Date = class extends RealDate {
      constructor(...a) {
        super(...a.length ? a : [ now ]);
      }
      static now() {
        return now;
      }
    };
    localStorage.setItem('ace_appearance_preferences', JSON.stringify({
      theme: 'dark',
      fontSize: 'medium'
    }));
    localStorage.setItem('ace_sidebar_collapsed', '0');
    const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
    const department = {
      id: id(20),
      name: 'Operations',
      description: 'Team operations',
      is_active: true
    };
    const users = [ {
      id: id(1),
      full_name: 'Jordan Blake',
      email: 'jordan@example.test',
      role: 'ADMIN'
    }, {
      id: id(2),
      full_name: 'Alex Morgan',
      email: 'alex@example.test',
      role: 'USER'
    }, {
      id: id(3),
      full_name: 'Jamie Chen',
      email: 'jamie@example.test',
      role: 'USER'
    }, {
      id: id(4),
      full_name: 'Taylor Reed',
      email: 'taylor@example.test',
      role: 'USER'
    } ].map(u => ({
      ...u,
      status: 'ACTIVE',
      department_id: department.id,
      tutorial_status: 'COMPLETED',
      tutorial_version: 99,
      created_at: '2026-10-01T00:00:00Z',
      is_head_admin: u.role === 'ADMIN',
      has_manager_access: false
    }));
    const projects = [ {
      id: id(10),
      name: 'Customer Support',
      description: 'Customer requests and day-to-day support',
      color: '#377fba',
      is_active: true,
      is_available: true,
      status: 'ACTIVE',
      type: 'PROJECT',
      start_date: '2026-10-01'
    }, {
      id: id(11),
      name: 'Operations',
      description: 'Keep the team moving',
      color: '#00bcd4',
      is_active: true,
      is_available: true,
      status: 'ACTIVE',
      type: 'PROJECT',
      start_date: '2026-10-01'
    } ];
    const entries = [ {
      id: id(30),
      user_id: id(2),
      project_id: id(10),
      clock_in_at: '2026-12-05T01:00:00Z',
      clock_out_at: null,
      duration_seconds: 19440,
      user_note: 'Customer support',
      activities: []
    }, ...[ 2, 3, 4 ].map((n, i) => ({
      id: id(31 + i),
      user_id: id(n),
      project_id: projects[i % 2].id,
      clock_in_at: '2026-12-04T01:00:00Z',
      clock_out_at: '2026-12-04T09:00:00Z',
      duration_seconds: 28800,
      user_note: 'Daily operations',
      final_note: 'Shift completed',
      activities: [ {
        id: id(40 + i),
        project_id: projects[i % 2].id,
        project_name: projects[i % 2].name,
        description: 'Daily project work',
        started_at: '2026-12-04T01:00:00Z',
        ended_at: '2026-12-04T09:00:00Z',
        duration_seconds: 28800
      } ]
    })) ].map(e => ({
      ...e,
      deleted_at: null,
      profiles: users.find(u => u.id === e.user_id),
      projects: projects.find(p => p.id === e.project_id)
    }));
    window.previewRequests = [];
    window.ACEAuth = {
      session: async () => ({
        user: {
          id: id(1)
        }
      }),
      checkService: async () => ({}),
      request: async (url, options = {}) => {
        previewRequests.push(url);
        const p = new URL(url, 'http://preview.test'), role = new URLSearchParams(location.search).get('role') || localStorage.getItem('fixture_role') || 'ADMIN', me = role === 'USER' ? users[1] : role === 'CLIENT' ? {
          ...users[2],
          role: 'CLIENT'
        } : users[0];
        localStorage.setItem('fixture_role', role);
        if (p.pathname === '/v1/me/onboarding') return window.learningRequest(role, options);
        if (p.pathname === '/v1/client/projects') return projects.map(x => ({
          ...x,
          access_level: 'VIEW'
        }));
        if (p.pathname === '/v1/client/attendance/search') return {
          items: [],
          total: 0,
          employee_options: [],
          attendance_counts: {},
          as_of: '2026-12-07T00:00:00Z'
        };
        if (p.pathname === '/v1/me') return {
          profile: me
        };
        if (p.pathname === '/v1/departments') return p.search ? {
          items: [ department ],
          total: 1,
          page: 1,
          pageSize: 25
        } : [ department ];
        if (p.pathname === '/v1/projects') return p.search ? {
          items: projects,
          total: 2,
          page: 1,
          pageSize: 25
        } : projects;
        if (p.pathname === '/v1/users') return p.search ? {
          items: users,
          total: 4,
          page: 1,
          pageSize: 25
        } : users;
        if (p.pathname === '/v1/user-projects') return users.slice(1).map((u, i) => ({
          user_id: u.id,
          project_id: projects[i % 2].id,
          assigned_at: '2026-10-01T00:00:00Z'
        }));
        if (p.pathname === '/v1/my-schedule') return null;
        if (p.pathname === '/v1/time-entries' || p.pathname === '/v1/time-entries/search') {
          let rows = entries.filter(e => !p.searchParams.has('mine') || e.user_id === me.id);
          if (p.searchParams.get('status') === 'ACTIVE') rows = rows.filter(e => !e.clock_out_at);
          if (p.searchParams.get('status') === 'COMPLETED') rows = rows.filter(e => e.clock_out_at);
          return {
            items: rows,
            total: rows.length,
            page: 1,
            pageSize: 100
          };
        }
        if (p.pathname === '/v1/admin-dashboard/active-clock-in-count') return {
          count: 1
        };
        if (p.pathname === '/v1/time-leaderboard') return {
          leaders: users.slice(1).map((u, i) => ({
            ...u,
            tracked_seconds: 28800 * (3 - i)
          })),
          my_rank: 1,
          total_people: 3
        };
        if (p.pathname.includes('time-entry-review')) return {
          items: [],
          alerts: [],
          total: 0
        };
        if (p.pathname.includes('unread')) return {
          count: 0,
          items: []
        };
        if (p.pathname.includes('admin-remarks') || p.pathname.includes('invitations') || p.pathname.includes('reports') || p.pathname.includes('audit') || p.pathname.includes('notifications')) return [];
        return {
          items: [],
          total: 0
        };
      }
    };
  });
  await c.route('https://**', r => r.abort());
  await c.route('http://preview.test/**', async r => {
    const u = new URL(r.request().url()), f = path.join(process.cwd(), 'frontend', u.pathname.replace(/\/$/, '') + (!path.extname(u.pathname) ? '.html' : ''));
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({
      status: 404,
      body: ''
    });
    let body = fs.readFileSync(f);
    if (f.endsWith('.html')) body = body.toString().replace(/<script[^>]+src="\/?js\/(?:api-config|supabase|supabase-auth|employee-clock-queue)\.js(?:\?[^\"]*)?"[^>]*><\/script>/g, '');
    await r.fulfill({
      body: body,
      contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.woff2') ? 'font/woff2' : f.endsWith('.png') ? 'image/png' : 'image/svg+xml'
    });
  });
  return {
    browser: b,
    context: c,
    states: states,
    setOnline: value => syncing = value
  };
}
