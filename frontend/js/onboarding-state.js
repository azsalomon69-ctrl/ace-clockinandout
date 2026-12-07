/* Server-backed, account/role-scoped progress with a recoverable pending-write journal. */
window.ACELearningStore = (() => {
  const copy = x => JSON.parse(JSON.stringify(x));
  function merge(a, b) {
    return {
      ...a,
      ...b,
      tutorials: {
        ...a.tutorials,
        ...b.tutorials
      },
      checklist: {
        ...a.checklist,
        ...b.checklist
      },
      appearance: {
        ...a.appearance,
        ...b.appearance
      }
    };
  }
  function create(account, onChange = () => {}) {
    const key = 'ace_learning_pending:' + account.UserId + ':' + account.Role;
    let state = {}, pending = {}, queue = Promise.resolve(), error = false, permissions = {};
    const notify = () => onChange(copy(state), error);
    const local = () => {
      try {
        localStorage.setItem(key, JSON.stringify(pending));
      } catch {}
    };
    async function flush() {
      const payload = copy(pending);
      if (!Object.keys(payload).length) return true;
      try {
        const result = await window.ACEAuth.request('/v1/me/onboarding', {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        for (const k of Object.keys(payload)) if (JSON.stringify(pending[k]) === JSON.stringify(payload[k])) delete pending[k];
        state = merge(result.state, pending);
        error = false;
        local();
        notify();
        return true;
      } catch {
        error = true;
        notify();
        return false;
      }
    }
    return {
      get state() {
        return copy(state);
      },
      get permissions() {
        return permissions;
      },
      get error() {
        return error;
      },
      get saving() {
        return Object.keys(pending).length > 0;
      },
      async load() {
        const result = await window.ACEAuth.request('/v1/me/onboarding');
        state = result.state;
        permissions = result.permissions || {};
        try {
          const saved = JSON.parse(localStorage.getItem(key) || '{}');
          pending = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
        } catch {
          pending = {};
        }
        state = merge(state, pending);
        if (Object.keys(pending).length) await flush();
        notify();
        return copy(state);
      },
      save(patch) {
        state = merge(state, patch);
        pending = merge(pending, patch);
        for (const k of [ 'tutorials', 'checklist', 'appearance' ]) if (!Object.keys(pending[k] || {}).length) delete pending[k];
        local();
        notify();
        queue = queue.catch(() => {}).then(flush);
        return queue;
      },
      retry() {
        queue = queue.catch(() => {}).then(flush);
        return queue;
      }
    };
  }
  return {
    create: create,
    merge: merge
  };
})();
