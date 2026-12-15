// Akio <3: Project source maintained by Akio Zaki Salomon.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the actual guard and route handlers without credentials or live writes.
const source = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
// The Help routes live between identity and lifecycle guards in the server.
const identityGuards = source.slice(source.indexOf('const headAdminEmail ='), source.indexOf("app.get('/v1/help-requests'"));
const lifecycleGuards = source.slice(source.indexOf('const protectHeadAdmin ='), source.indexOf('async function audit('));
const helpers = identityGuards + lifecycleGuards;
const headEmail = 'azsalomon69@gmail.com';
const messages = {
  head: 'Only the head administrator can change this administrator account.',
  last: 'At least one active administrator must remain.',
  self: 'You cannot remove your own administrator account.'
};
const profile = (id, changes = {}) => ({ id, email: `${id}@example.com`, role: 'ADMIN', status: 'ACTIVE', permanently_deleted_at: null, ...changes });
const routeCases = [
  { name: 'new invitation', method: 'post', path: '/v1/invitations', body: { role: 'USER' } },
  { name: 'pending invitation', method: 'post', path: '/v1/invitations', body: { role: 'USER' }, duplicate: true },
  { name: 'user approval', method: 'patch', path: '/v1/users/:id/approval', body: { status: 'ACTIVE' } },
  { name: 'user denial', method: 'patch', path: '/v1/users/:id/approval', body: { status: 'DENIED' } },
  { name: 'role change', method: 'patch', path: '/v1/users/:id/role', body: { role: 'USER' } },
  { name: 'archive', method: 'patch', path: '/v1/users/:id/remove', body: {} },
  { name: 'restore', method: 'patch', path: '/v1/users/:id/restore', body: {}, status: 'DENIED' }
];

function harness(route, { actor = profile('actor'), target = profile('target', { status: route.status || 'ACTIVE' }), profiles, failCount = false, inviteError = null, mailFails = false } = {}) {
  const state = {
    profiles: structuredClone(profiles || [actor, ...(target && target.id !== actor.id ? [target] : [])]),
    authUsers: target ? [{ id: target.id, banned_until: target.status === 'DENIED' ? '2999-01-01T00:00:00Z' : null }] : [],
    invitations: [{ id: 'invitation', email: target?.email || 'new@example.com', status: 'PENDING', expires_at: route.duplicate ? '2999-01-01T00:00:00Z' : '2000-01-01T00:00:00Z' }]
  };
  const effects = [];
  const initial = structuredClone(state);
  const db = {
    from(table) {
      return {
        table, filters: [], mode: 'read', fields: '*',
        select(fields = '*') { this.fields = fields; return this; },
        update(patch) { this.mode = 'update'; this.patch = patch; return this; },
        insert(patch) { this.mode = 'insert'; this.patch = patch; return this; },
        eq(key, value) { this.filters.push([key, value, row => row[key] === value]); return this; },
        is(key, value) { return this.eq(key, value); },
        gt(key, value) { this.filters.push([key, value, row => row[key] > value]); return this; },
        lte(key, value) { this.filters.push([key, value, row => row[key] <= value]); return this; },
        single() { this.cardinality = 'single'; return this; },
        maybeSingle() { this.cardinality = 'maybe'; return this; }
      };
    },
    auth: { admin: { async updateUserById(id, changes) { effects.push({ kind: 'auth', id, changes }); return { error: null }; } } },
    async rpc(name, args) {
      if (name === 'ace_invite_with_audit') {
        if (inviteError) return { data: null, error: inviteError };
        const target = state.profiles.find(row => row.email.toLowerCase() === args.p_email && !row.permanently_deleted_at);
        let invite = state.invitations.find(row => row.email === args.p_email && row.status === 'PENDING' && row.expires_at > new Date().toISOString());
        if (invite && !target) return {error:{code:'P0001',message:'INVITATION_EXISTS'}};
        if (!invite) {
          state.invitations.filter(row => row.email === args.p_email && row.status === 'PENDING').forEach(row => {row.status = 'EXPIRED';});
          invite = {id:'created-invitation', email:args.p_email, status:'PENDING', role:args.p_role, department_id:args.p_department_id};
          state.invitations.push(invite);
          effects.push({kind:'insert',table:'invitations'});
        }
        if (target) {
          state.authUsers.find(row => row.id === target.id).banned_until = null;
          Object.assign(target,{status:'ACTIVE',role:args.p_role,department_id:args.p_department_id});
          Object.assign(invite,{status:'ACCEPTED',role:args.p_role,department_id:args.p_department_id,accepted_at:new Date().toISOString()});
          effects.push({kind:'update',table:'profiles'});
        }
        effects.push({kind:'audit',action:'PREAUTHORIZE_GOOGLE_ACCOUNT'});
        return {data:{...invite},error:null};
      }
      if (name === 'change_user_role_with_audit') {
        const targetProfile = state.profiles.find(row => row.id === args.p_target_user_id);
        if (!targetProfile) return { data: null, error: { code: 'P0001', message: 'PROFILE_NOT_FOUND' } };
        if (targetProfile.role === args.p_role) return { data: { ...targetProfile }, error: null };
        effects.push({ kind: 'update', table: 'profiles' });
        Object.assign(targetProfile, { role: args.p_role });
        effects.push({ kind: 'audit', action: 'CHANGE_ROLE' });
        return { data: { ...targetProfile }, error: null };
      }
      if (name === 'change_user_status_with_audit') {
        const targetProfile = state.profiles.find(row => row.id === args.p_target_user_id);
        if (!targetProfile) return { data: null, error: { code: 'P0001', message: 'PROFILE_NOT_FOUND' } };
        if (targetProfile.status === args.p_status) return { data: { ...targetProfile }, error: null };
        effects.push({ kind: 'update', table: 'profiles' });
        Object.assign(targetProfile, { status: args.p_status });
        effects.push({ kind: 'audit', action: args.p_status === 'ACTIVE' ? 'APPROVE' : 'DENY' });
        return { data: { ...targetProfile }, error: null };
      }
      if (name === 'admin_update_profile_with_audit') {
        const targetProfile = state.profiles.find(row => row.id === args.p_target_user_id);
        if (!targetProfile) return { data: null, error: { code: 'P0001', message: 'PROFILE_NOT_FOUND' } };
        const patch = args.p_operation === 'APPROVAL' ? { status: args.p_status }
          : args.p_operation === 'CHANGE_ROLE' ? { role: args.p_role }
          : args.p_operation === 'ASSIGN_DEPARTMENT' ? { department_id: args.p_department_id }
          : args.p_operation === 'ARCHIVE_USER' ? { status: 'DENIED' }
          : args.p_operation === 'RESTORE_USER' ? { status: 'ACTIVE' } : null;
        assert.ok(patch, 'lifecycle RPC receives a fixed operation');
        effects.push({ kind: 'update', table: 'profiles' });
        Object.assign(targetProfile, patch);
        effects.push({ kind: 'audit', action: args.p_operation });
        return { data: { ...targetProfile }, error: null };
      }
      throw new Error(`Unexpected RPC ${name}`);
    }
  };
  async function query(builder) {
    if (builder?.then) {
      const result = await builder;
      if (result.error) throw result.error;
      return result.data;
    }
    if (failCount && builder.table === 'profiles' && builder.filters.some(([key]) => key === 'role')) throw new Error('Count unavailable');
    let rows = state[builder.table].filter(row => builder.filters.every(([, , predicate]) => predicate(row)));
    if (builder.mode !== 'read') {
      effects.push({ kind: builder.mode, table: builder.table });
      if (builder.mode === 'update') rows.forEach(row => Object.assign(row, builder.patch));
      else {
        const row = { id: 'new-invitation', status: 'PENDING', ...builder.patch };
        state[builder.table].push(row);
        rows = [row];
      }
    }
    rows = rows.map(row => builder.fields === '*' ? { ...row } : Object.fromEntries(builder.fields.split(',').map(key => [key, row[key]])));
    if (builder.cardinality === 'single') assert.equal(rows.length, 1);
    return builder.cardinality ? rows[0] || null : rows;
  }
  let handler;
  const context = vm.createContext({
    profileCache: { delete() {} },
    process: { env: { HEAD_ADMIN_EMAIL: headEmail } },
    app: { [route.method]: (_path, ...handlers) => { handler = handlers.at(-1); } },
    authenticate() {}, adminOnly() {}, sensitiveActionLimiter() {}, db, query,
    fail: (res, status, error) => res.status(status).json({ error }),
    optionalUuid: value => value ?? null,
    emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    isAllowedCompanyEmail: () => true,
    audit: async (...args) => { effects.push({ kind: 'audit', action: args[1] }); },
    sendInvitationEmail: async () => { effects.push({ kind: 'email' }); if(mailFails)throw Error('Mail unavailable'); return true; },
    invitationMailIssue: () => null
  });
  const start = source.indexOf(`app.${route.method}('${route.path}',`);
  assert.notEqual(start, -1);
  const followingRoute = source.slice(start + 1).search(/^app\./m);
  assert.notEqual(followingRoute, -1);
  vm.runInContext(helpers + '\n' + source.slice(start, start + 1 + followingRoute), context);
  const req = { profile: actor, params: { id: target?.id }, body: { email: target?.email || 'new@example.com', ...route.body } };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  return { state, initial, effects, res, run: () => handler(req, res, error => { throw error; }) };
}

function assertBlocked(h, code, message) {
  assert.equal(h.res.statusCode, code);
  assert.deepEqual(JSON.parse(JSON.stringify(h.res.body)), { error: message });
  assert.deepEqual(h.effects, [], 'Blocked operation must have no writes, Auth calls, emails, or audits');
  assert.deepEqual(h.state, h.initial);
}

for (const route of routeCases) {
  test(`${route.name}: another administrator cannot change the head account`, async () => {
    const h = harness(route, { target: profile('head', { email: headEmail, status: route.status || 'ACTIVE' }) });
    await h.run();
    assertBlocked(h, 403, messages.head);
  });

  test(`${route.name}: ordinary permitted mutation still succeeds`, async () => {
    const h = harness(route, route.name === 'user approval' ? { target: profile('target', { status: 'PENDING' }) } : {});
    await h.run();
    assert.ok([200, 201].includes(h.res.statusCode));
    const target = h.state.profiles.find(row => row.id === 'target');
    const expectedStatus = route.name === 'archive' ? 'DENIED' : route.body.status || 'ACTIVE';
    assert.equal(target.status, expectedStatus);
    assert.equal(target.role, route.body.role || 'ADMIN');
    assert.equal(h.effects.filter(effect => effect.kind === 'audit').length, 1);
    assert.equal(h.effects.filter(effect => effect.kind === 'email').length, route.method === 'post' ? 1 : 0);
    assert.equal(h.effects.filter(effect => effect.kind === 'auth').length, 0, 'archive/restore Auth state is handled inside the transactional RPC');
  });
}

for (const route of routeCases.filter(item => item.body.role === 'USER' || ['user denial', 'archive'].includes(item.name))) {
  test(`${route.name}: last active administrator is protected`, async () => {
    // An actor verified earlier may no longer be active when this count runs.
    const h = harness(route, { profiles: [profile('actor', { status: 'DENIED' }), profile('target')] });
    await h.run();
    assertBlocked(h, 403, messages.last);
  });

  test(`${route.name}: failure to count administrators fails before side effects`, async () => {
    const h = harness(route, { failCount: true });
    await assert.rejects(h.run(), /Count unavailable/);
    assert.deepEqual(h.effects, []);
    assert.deepEqual(h.state, h.initial);
  });
}

for (const name of ['user denial', 'archive']) {
  for (const head of [false, true]) {
    test(`${name}: self-disable is blocked (${head ? 'head' : 'regular'} administrator)`, async () => {
      const actor = profile('actor', head ? { email: headEmail } : {});
      const h = harness(routeCases.find(route => route.name === name), { actor, target: actor, profiles: [actor, profile('other')] });
      await h.run();
      assertBlocked(h, 400, messages.self);
    });
  }
}

for (const route of routeCases.filter(item => item.body.role === 'USER')) {
  for (const otherAdmin of [false, true]) {
    test(`${route.name}: head self-demotion ${otherAdmin ? 'allowed with another admin' : 'blocked as sole admin'}`, async () => {
      const actor = profile('head', { email: headEmail });
      const h = harness(route, { actor, target: actor, profiles: [actor, ...(otherAdmin ? [profile('other')] : [])] });
      await h.run();
      if (!otherAdmin) assertBlocked(h, 403, messages.last);
      else { assert.ok([200, 201].includes(h.res.statusCode)); assert.equal(h.state.profiles[0].role, 'USER'); }
    });
  }
}

test('user status retry is idempotent and does not create a second audit event', async () => {
  const route = routeCases.find(item => item.name === 'user approval');
  const target = profile('target', { role: 'USER', status: 'ACTIVE' });
  const h = harness(route, { target, profiles: [profile('actor'), target] });
  await h.run();
  assert.equal(h.res.statusCode, 200);
  assert.equal(h.effects.filter(effect => effect.kind === 'update' && effect.table === 'profiles').length, 0);
  assert.equal(h.effects.filter(effect => effect.kind === 'audit').length, 0);
});

test('user role retry is idempotent and does not create a second audit event', async () => {
  const route = routeCases.find(item => item.name === 'role change');
  const target = profile('target', { role: 'USER' });
  const h = harness(route, { target, profiles: [profile('actor'), target] });
  await h.run();
  assert.equal(h.res.statusCode, 200);
  assert.equal(h.effects.filter(effect => effect.kind === 'update' && effect.table === 'profiles').length, 0);
  assert.equal(h.effects.filter(effect => effect.kind === 'audit').length, 0);
});

for (const name of ['new invitation', 'pending invitation']) {
  test(`${name}: account without a profile retains existing behavior`, async () => {
    const route = routeCases.find(item => item.name === name);
    const h = harness(route, { target: null });
    await h.run();
    if (route.duplicate) assertBlocked(h, 409, 'This email already has an active invitation.');
    else { assert.equal(h.res.statusCode, 201); assert.equal(h.state.profiles.length, 1); assert.equal(h.effects.filter(effect => effect.kind === 'email').length, 1); }
  });
}

for (const [name, status, error] of [['archive', 'DENIED', 'This user has already been removed.'], ['restore', 'ACTIVE', 'Only removed users can be restored.']]) {
  test(`${name}: existing invalid-state response is preserved`, async () => {
    const h = harness(routeCases.find(item => item.name === name), { target: profile('target', { status }) });
    await h.run();
    assertBlocked(h, 409, error);
  });
}

test('archive retains its count guard for pending administrators', async () => {
  const h = harness(routeCases.find(item => item.name === 'archive'), { target: profile('target', { status: 'PENDING' }) });
  await h.run();
  assertBlocked(h, 403, messages.last);
});

test('role change still permits demoting a pending administrator', async () => {
  const h = harness(routeCases.find(item => item.name === 'role change'), { target: profile('target', { status: 'PENDING' }) });
  await h.run();
  assert.equal(h.res.statusCode, 200);
  assert.equal(h.state.profiles[1].role, 'USER');
  assert.equal(h.state.profiles[1].status, 'PENDING');
});

for (const name of ['new invitation', 'pending invitation', 'user approval']) {
  test(`${name}: a pending employee can be activated`, async () => {
    const h = harness(routeCases.find(item => item.name === name), { target: profile('target', { role: 'USER', status: 'PENDING' }) });
    await h.run();
    assert.ok([200, 201].includes(h.res.statusCode));
    assert.equal(h.state.profiles[1].status, 'ACTIVE');
    assert.equal(h.state.profiles[1].role, 'USER');
  });
}

for (const name of ['new invitation', 'pending invitation', 'user approval', 'role change']) {
  test(`${name}: the sole head administrator can retain their own active-admin state`, async () => {
    const route = { ...routeCases.find(item => item.name === name) };
    route.body = { ...route.body, role: 'ADMIN' };
    const actor = profile('head', { email: headEmail });
    const h = harness(route, { actor, target: actor, profiles: [actor], failCount: true });
    await h.run();
    assert.ok([200, 201].includes(h.res.statusCode));
    assert.equal(h.state.profiles[0].status, 'ACTIVE');
    assert.equal(h.state.profiles[0].role, 'ADMIN');
  });
}

for (const name of ['user denial', 'archive', 'restore']) {
  test(`${name}: ordinary employee status changes do not require another administrator`, async () => {
    const route = routeCases.find(item => item.name === name);
    const h = harness(route, { target: profile('target', { role: 'USER', status: route.status || 'ACTIVE' }), failCount: true });
    await h.run();
    assert.equal(h.res.statusCode, 200);
    assert.equal(h.state.profiles[1].status, name === 'restore' ? 'ACTIVE' : 'DENIED');
  });
}

test('archiving a pending administrator remains allowed when two active administrators exist', async () => {
  const target = profile('target', { status: 'PENDING' });
  const h = harness(routeCases.find(item => item.name === 'archive'), { target, profiles: [profile('actor'), profile('other'), target] });
  await h.run();
  assert.equal(h.res.statusCode, 200);
  assert.equal(h.state.profiles[2].status, 'DENIED');
});

test('adding a new Client invitation automatically sends onboarding without creating attendance',async()=>{
 const route={...routeCases.find(item=>item.name==='new invitation'),body:{role:'CLIENT'}};
 const h=harness(route,{target:null});await h.run();
 assert.equal(h.res.statusCode,201);assert.equal(h.res.body.role,'CLIENT');
 assert.equal(h.res.body.email_sent,true);assert.equal(h.effects.filter(effect=>effect.kind==='email').length,1);
 assert.ok(!h.effects.some(effect=>effect.table==='time_entries'));
});

for (const name of ['new invitation', 'pending invitation']) {
  for (const role of ['USER','CLIENT','ADMIN']) test(name + ': archived account can sign in again as ' + role, async () => {
    const route = {...routeCases.find(item => item.name === name), body:{role}};
    const target = profile('target',{role:'USER',status:'DENIED'});
    const h = harness(route,{target});
    await h.run();
    assert.ok([200,201].includes(h.res.statusCode));
    assert.equal(h.state.authUsers[0].banned_until,null);
    assert.equal(h.state.profiles[1].status,'ACTIVE');
    assert.equal(h.state.profiles[1].role,role);
    assert.equal(h.res.body.role,role);
    assert.equal(h.res.body.status,'ACCEPTED');
    assert.equal(h.effects.filter(x=>x.kind==='audit').length,1);
    assert.equal(h.effects.filter(x=>x.kind==='email').length,1);
  });
}
for (const [message,status] of [['AUTH_ACCOUNT_NOT_FOUND',502],['HEAD_ADMIN_PROTECTED',403],['LAST_ACTIVE_ADMIN',403],['ACTIVE_ADMIN_REQUIRED',403],['INVITATION_EXISTS',409]]) {
  test('invitation transaction fails closed: '+message,async()=>{
    const h=harness(routeCases[0],{target:profile('target',{role:'USER',status:'DENIED'}),inviteError:{code:'P0001',message}});
    await h.run();assert.equal(h.res.statusCode,status);assert.deepEqual(h.state,h.initial);assert.deepEqual(h.effects,[]);
  });
}
test('missing invitation database function fails safely without partial writes',async()=>{
  const h=harness(routeCases[0],{inviteError:{code:'PGRST202',message:'Missing function'}});
  await h.run();assert.equal(h.res.statusCode,503);assert.deepEqual(h.state,h.initial);assert.deepEqual(h.effects,[]);
});
test('email failure does not undo restored account access',async()=>{
  const h=harness(routeCases[0],{target:profile('target',{role:'USER',status:'DENIED'}),mailFails:true});
  await h.run();assert.equal(h.res.statusCode,201);assert.equal(h.res.body.email_sent,false);
  assert.equal(h.state.authUsers[0].banned_until,null);assert.equal(h.state.profiles[1].status,'ACTIVE');
});
