import assert from 'node:assert/strict';

import test from 'node:test';

import vm from 'node:vm';

import { readFileSync } from 'node:fs';

import { initialLearning, learningPatch, registerOnboardingRoutes, TUTORIALS } from '../server/onboarding.js';

const file = name => readFileSync(new URL('../../frontend/js/' + name, import.meta.url), 'utf8');

test('new accounts receive welcome; existing or previously onboarded accounts stay quiet', () => {
  assert.equal(initialLearning({
    created_at: '2026-12-08',
    tutorial_status: 'NOT_STARTED'
  }).welcome, 'new');
  for (const p of [ {
    created_at: '2026-11-01'
  }, {
    created_at: '2026-12-08',
    tutorial_status: 'COMPLETED'
  }, {
    created_at: '2026-12-08',
    tutorial_status: 'SKIPPED'
  }, {
    created_at: '2026-12-08',
    tutorial_status: 'IN_PROGRESS'
  }, {} ]) assert.equal(initialLearning(p).welcome, 'deferred');
  assert.equal(initialLearning({}, {
    welcome: 'skipped'
  }).welcome, 'skipped');
});

test('learning input validates every field and never accepts permission or identity changes', () => {
  for (const body of [ {
    role: 'ADMIN'
  }, {
    userId: 'other'
  }, {
    appearance: {
      theme: 'purple'
    }
  }, {
    appearance: {
      compact: 1
    }
  }, {
    tutorials: {
      overview: {
        step: -1,
        status: 'completed'
      }
    }
  }, {
    checklist: {
      overview: false
    }
  }, {
    preferred: [ 'people' ]
  }, {
    goals: [ 'unknown' ]
  }, {
    dismissed: 'false'
  }, [] ]) assert.throws(() => learningPatch(body, 'USER'));
  assert.deepEqual(learningPatch({
    appearance: {
      theme: 'system',
      compact: true
    },
    goals: [ 'history', 'history' ],
    checklist: {
      history: true
    }
  }, 'USER').goals, [ 'history' ]);
});

function backend({planning: planning = false, invitation = null} = {}) {
  const handlers = {}, users = new Map([ [ 'a', {
    app_metadata: {
      role: 'protected',
      other: {
        preserve: true
      }
    }
  } ], [ 'b', {
    app_metadata: {}
  } ] ]);
  let current = {
    id: 'a',
    role: 'ADMIN',
    created_at: '2026-12-08'
  };
  const db = {
    async rpc(name, args) {
      assert.equal(name, 'client_projects');
      assert.ok(args.p_actor);
      return {
        data: planning ? [ {
          access_level: 'VIEW_PLAN'
        } ] : []
      };
    },
    auth: {
      admin: {
        async getUserById(id) {
          return {
            data: {
              user: structuredClone(users.get(id))
            }
          };
        },
        async updateUserById(id, patch) {
          users.set(id, {
            ...users.get(id),
            ...structuredClone(patch)
          });
          return {};
        }
      }
    },
    from(table) {
      return {
        gte(){return this;}, order(){return this;}, limit(){return this;}, async maybeSingle(){return {data:table === 'invitations' ? invitation : null};},
        select() {
          return this;
        },
        eq() {
          return this;
        },
        async is() {
          return {
            data: []
          };
        }
      };
    }
  };
  const app = {
    get(path, ...h) {
      handlers['GET ' + path] = h.at(-1);
    },
    patch(path, ...h) {
      handlers['PATCH ' + path] = h.at(-1);
    }
  };
  registerOnboardingRoutes(app, {
    db: db,
    authenticate() {},
    activeOnly() {}
  });
  return {
    users: users,
    set(profile) {
      current = profile;
    },
    async request(method, body) {
      let status = 200, result;
      const res = {
        status(n) {
          status = n;
          return this;
        },
        json(v) {
          result = v;
          return this;
        }
      };
      let failure;
      await handlers[method + ' /v1/me/onboarding']({
        profile: current,
        body: body
      }, res, e => failure = e);
      if (failure) throw failure;
      return {
        status: status,
        ...result
      };
    }
  };
}

test('server progress synchronizes fresh reads, isolates accounts/roles and preserves unrelated auth metadata', async () => {
  const b = backend();
  await Promise.all([ b.request('PATCH', {
    goals: [ 'people' ]
  }), b.request('PATCH', {
    tutorials: {
      overview: {
        status: 'in_progress',
        step: 1
      }
    }
  }) ]);
  let result = await b.request('GET');
  assert.deepEqual(result.state.goals, [ 'people' ]);
  assert.equal(result.state.tutorials.overview.step, 1);
  assert.equal(b.users.get('a').app_metadata.role, 'protected');
  assert.deepEqual(b.users.get('a').app_metadata.other, {
    preserve: true
  });
  b.set({
    id: 'a',
    role: 'USER'
  });
  assert.deepEqual((await b.request('GET')).state.goals, []);
  await b.request('PATCH', {
    appearance: {
      theme: 'dark'
    },
    welcome: 'skipped'
  });
  b.set({
    id: 'a',
    role: 'ADMIN'
  });
  result = await b.request('GET');
  assert.equal(result.state.appearance.theme, 'dark');
  assert.deepEqual(result.state.goals, [ 'people' ]);
  b.set({
    id: 'b',
    role: 'CLIENT'
  });
  assert.deepEqual((await b.request('GET')).state.tutorials, {});
  assert.equal((await b.request('GET')).permissions.planning, false);
  assert.equal((await b.request('PATCH', {
    goals: [ 'people' ]
  })).status, 400);
});

test('catalog is outcome-based, role-aware, and gates planning by verified permissions', () => {
  const ctx = {
    window: {}
  };
  vm.runInNewContext(file('onboarding-config.js'), ctx);
  const c = ctx.window.ACELearningCatalog;
  for (const role of Object.keys(TUTORIALS)) {
    const items = c.forAccount(role, {});
    assert.ok(items.length >= 4);
    assert.ok(!items.some(t => t.id === 'planning'));
    assert.ok(c.forAccount(role, {
      planning: true
    }).some(t => t.id === 'planning'));
    for (const t of items) {
      assert.ok(t.outcome.length > 10);
      assert.ok(t.steps.length <= 3);
      assert.ok(TUTORIALS[role].includes(t.id));
    }
  }
  assert.ok(!c.forAccount('CLIENT', {}).some(t => t.id === 'people' || t.id === 'audit'));
});

test('store serializes writes, retains offline progress and retries only for the correct account and role', async () => {
  const storage = new Map, writes = [];
  let fail = false, server = {
    welcome: 'new',
    tutorials: {},
    checklist: {},
    appearance: {}
  };
  const context = {
    window: {
      ACEAuth: {
        async request(url, options) {
          if (!options) return {
            state: structuredClone(server),
            permissions: {}
          };
          const patch = JSON.parse(options.body);
          writes.push(patch);
          if (fail) throw Error('offline');
          server = {
            ...server,
            ...patch,
            tutorials: {
              ...server.tutorials,
              ...patch.tutorials
            },
            checklist: {
              ...server.checklist,
              ...patch.checklist
            }
          };
          return {
            state: structuredClone(server)
          };
        }
      }
    },
    localStorage: {
      getItem: k => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, v)
    },
    console: console
  };
  vm.runInNewContext(file('onboarding-state.js'), context);
  const store = context.window.ACELearningStore.create({
    UserId: 'a',
    Role: 'USER'
  });
  await store.load();
  await Promise.all([ store.save({
    goals: [ 'history' ]
  }), store.save({
    tutorials: {
      history: {
        status: 'in_progress',
        step: 1
      }
    }
  }) ]);
  assert.equal(store.state.tutorials.history.step, 1);
  fail = true;
  await store.save({
    welcome: 'skipped'
  });
  assert.equal(store.error, true);
  assert.ok(storage.get('ace_learning_pending:a:USER').includes('skipped'));
  fail = false;
  await store.retry();
  assert.equal(store.error, false);
  assert.equal(server.welcome, 'skipped');
  assert.equal(storage.get('ace_learning_pending:a:ADMIN'), undefined);
});

test('planning lessons use the same project permission RPC as the real planner', async () => {
  const b = backend({
    planning: true
  });
  b.set({
    id: 'b',
    role: 'CLIENT'
  });
  assert.equal((await b.request('GET')).permissions.planning, true);
});

test('accepted invitations welcome pre-existing accounts without replaying a handled invitation',()=>{const p={created_at:'2026-11-01',tutorial_status:'COMPLETED',tutorial_version:13};const invite={id:'new-invite',invited_at:'2026-12-07T12:00:00Z'};assert.equal(initialLearning(p,{}, {},invite).welcome,'new');assert.equal(initialLearning(p,{welcome:'deferred'}, {},invite).welcome,'new');assert.equal(initialLearning(p,{welcome:'complete',invitationId:invite.id,welcomeDecidedAt:'2026-12-07T13:00:00Z'}, {},invite).welcome,'complete');assert.equal(initialLearning(p,{welcome:'skipped',invitationId:invite.id}, {},invite).welcome,'skipped');assert.equal(initialLearning(p,{welcome:'complete',invitationId:'older',welcomeDecidedAt:'2026-12-07T10:00:00Z'}, {},invite).welcome,'new');assert.equal(initialLearning(p,{welcome:'complete',invitationId:'older',welcomeDecidedAt:'2026-12-07T13:00:00Z'}, {},invite).welcome,'complete');});

test('invited old employee welcomes once and records the handled invitation on completion',async()=>{const b=backend({invitation:{id:'invitation-1',invited_at:'2026-12-07T12:00:00Z',accepted_at:'2026-12-07T12:01:00Z'}});b.set({id:'b',email:'employee@example.test',role:'USER',created_at:'2026-11-01',tutorial_status:'COMPLETED',tutorial_version:13});assert.equal((await b.request('GET')).state.welcome,'new');await b.request('PATCH',{welcome:'complete'});const result=await b.request('GET');assert.equal(result.state.welcome,'complete');assert.equal(result.state.invitationId,'invitation-1');assert.ok(result.state.welcomeDecidedAt);});
