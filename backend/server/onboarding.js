// Learning preferences live in protected auth app_metadata; no business/profile fields are changed.
export const LEARNING_RELEASE = '2026-12-07T00:00:00Z';

export const TUTORIALS = {
  ADMIN: [ 'overview', 'people', 'projects', 'attendance', 'reports', 'audit', 'preferences', 'planning' ],
  USER: [ 'overview', 'history', 'remarks', 'preferences', 'planning' ],
  CLIENT: [ 'overview', 'history', 'employees', 'preferences', 'planning' ]
};

export function initialLearning(profile, stored = {}, appearance = {}, invitation = null) {
  const legacyFinished = [ 'COMPLETED', 'SKIPPED', 'IN_PROGRESS' ].includes(profile.tutorial_status);
  const createdAt = Date.parse(profile.created_at);
  const existing = !Number.isFinite(createdAt) || createdAt < Date.parse(LEARNING_RELEASE) || legacyFinished || Number(profile.tutorial_version) > 1;
  const invitedAt = Date.parse(invitation?.invited_at);
  const decidedAt = Date.parse(stored.welcomeDecidedAt);
  const newInvitation = invitation && invitation.id !== stored.invitationId && Number.isFinite(invitedAt) && invitedAt >= Date.parse(LEARNING_RELEASE);
  const showInvitedWelcome = newInvitation && (!['complete','skipped'].includes(stored.welcome) || Number.isFinite(decidedAt) && invitedAt > decidedAt);
  return {
    version: 1,
    welcome: existing ? 'deferred' : 'new',
    goals: [],
    preferred: [],
    tutorials: {},
    checklist: {},
    minimized: true,
    dismissed: false,
    ...stored,
    ...(invitation ? {invitationId: invitation.id} : {}),
    ...(showInvitedWelcome ? {welcome: 'new'} : {}),
    appearance: appearance
  };
}

export function learningPatch(body, role) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Invalid learning preferences');
  const allowed = new Set([ 'welcome', 'goals', 'preferred', 'appearance', 'tutorials', 'checklist', 'minimized', 'dismissed' ]);
  if (Object.keys(body).some(k => !allowed.has(k))) throw Error('Unknown learning preference');
  const patch = {};
  if (body.welcome !== undefined) {
    if (![ 'new', 'complete', 'skipped', 'deferred' ].includes(body.welcome)) throw Error('Invalid welcome state');
    patch.welcome = body.welcome;
  }
  for (const key of [ 'goals', 'preferred' ]) if (body[key] !== undefined) {
    if (!Array.isArray(body[key]) || body[key].length > 12 || body[key].some(x => !TUTORIALS[role]?.includes(x))) throw Error('Invalid learning selection');
    patch[key] = [ ...new Set(body[key]) ];
  }
  for (const key of [ 'minimized', 'dismissed' ]) if (body[key] !== undefined) {
    if (typeof body[key] !== 'boolean') throw Error('Invalid checklist preference');
    patch[key] = body[key];
  }
  if (body.appearance !== undefined) {
    const a = body.appearance;
    if (!a || typeof a !== 'object' || Array.isArray(a) || Object.keys(a).some(k => ![ 'theme', 'fontSize', 'compact' ].includes(k))) throw Error('Invalid appearance');
    if (a.theme !== undefined && ![ 'light', 'dark', 'system' ].includes(a.theme) || a.fontSize !== undefined && ![ 'small', 'medium', 'large' ].includes(a.fontSize) || a.compact !== undefined && typeof a.compact !== 'boolean') throw Error('Invalid appearance');
    patch.appearance = {
      ...a
    };
  }
  for (const key of [ 'tutorials', 'checklist' ]) if (body[key] !== undefined) {
    const values = body[key];
    if (!values || typeof values !== 'object' || Array.isArray(values) || Object.keys(values).length > 12) throw Error('Invalid progress');
    patch[key] = {};
    for (const [id, value] of Object.entries(values)) {
      if (!TUTORIALS[role]?.includes(id)) throw Error('Invalid tutorial');
      if (key === 'checklist') {
        if (value !== true) throw Error('Invalid checklist task');
        patch[key][id] = true;
      } else {
        if (!value || ![ 'in_progress', 'completed', 'skipped' ].includes(value.status) || !Number.isInteger(value.step) || value.step < 0 || value.step > 12) throw Error('Invalid tutorial progress');
        patch[key][id] = {
          status: value.status,
          step: value.step
        };
      }
    }
  }
  return patch;
}

export function registerOnboardingRoutes(app, {db: db, authenticate: authenticate, activeOnly: activeOnly}) {
  const queues = new Map;
  const read = async id => {
    const {data: data, error: error} = await db.auth.admin.getUserById(id);
    if (error) throw error;
    return data.user;
  };
  const legacyProfile = async profile => {
    if (profile.role === 'CLIENT') return profile;
    try {
      const {data: data} = await db.from('profile_tutorial_progress').select('tutorial_status,tutorial_version').eq('profile_id', profile.id).eq('role', profile.role).maybeSingle();
      return {
        ...profile,
        ...data
      };
    } catch {
      return profile;
    }
  };
  const invitationFor = async profile => {
    try {
      const {data,error} = await db.from('invitations').select('id,invited_at,accepted_at').eq('email',String(profile.email||'').trim().toLowerCase()).eq('role',profile.role).eq('status','ACCEPTED').gte('invited_at',LEARNING_RELEASE).order('accepted_at',{ascending:false}).limit(1).maybeSingle();
      return error ? null : data;
    } catch { return null; }
  };
  const permissions = async profile => {
    if (profile.role === 'ADMIN') return {
      planning: true
    };
    try {
      const {data: data, error: error} = await db.rpc('client_projects', {
        p_actor: profile.id
      });
      return {
        planning: !error && data?.some(p => p.access_level === 'VIEW_PLAN') || false
      };
    } catch {
      return {
        planning: false
      };
    }
  };
  app.get('/v1/me/onboarding', authenticate, activeOnly, async (req, res, next) => {
    try {
      const user = await read(req.profile.id), meta = user.app_metadata?.ace_learning || {};
      res.json({
        state: initialLearning(await legacyProfile(req.profile), meta.roles?.[req.profile.role], meta.appearance, await invitationFor(req.profile)),
        permissions: await permissions(req.profile)
      });
    } catch (e) {
      next(e);
    }
  });
  app.patch('/v1/me/onboarding', authenticate, activeOnly, async (req, res, next) => {
    let patch;
    try {
      patch = learningPatch(req.body, req.profile.role);
    } catch (e) {
      return res.status(400).json({
        error: e.message
      });
    }
    const id = req.profile.id, previous = queues.get(id) || Promise.resolve();
    const work = previous.catch(() => {}).then(async () => {
      const user = await read(id), meta = user.app_metadata?.ace_learning || {}, role = req.profile.role, old = initialLearning(await legacyProfile(req.profile), meta.roles?.[role], meta.appearance, await invitationFor(req.profile)), {appearance: appearance, ...fields} = patch;
      const state = {
        ...old,
        ...fields,
        tutorials: {
          ...old.tutorials,
          ...patch.tutorials
        },
        checklist: {
          ...old.checklist,
          ...patch.checklist
        }
      };
      delete state.appearance;
      if (['complete','skipped'].includes(patch.welcome)) state.welcomeDecidedAt = new Date().toISOString();
      const next = {
        roles: {
          ...meta.roles,
          [role]: state
        },
        appearance: {
          ...meta.appearance,
          ...appearance
        }
      };
      const {error: error} = await db.auth.admin.updateUserById(id, {
        app_metadata: {
          ...user.app_metadata,
          ace_learning: next
        }
      });
      if (error) throw error;
      return {
        state: {
          ...state,
          appearance: next.appearance
        }
      };
    });
    queues.set(id, work);
    try {
      res.json(await work);
    } catch (e) {
      next(e);
    } finally {
      if (queues.get(id) === work) queues.delete(id);
    }
  });
}
