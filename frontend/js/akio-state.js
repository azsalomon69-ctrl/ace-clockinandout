/* Frontend-only state. No recording, playback, networking or persistence. */
(() => {
    if (window.ACEAkioState) return;
    const states = Object.freeze(['idle','connecting','ready','listening','transcribing','thinking','speaking','muted','ended','error']);
    window.ACEAkioState = Object.freeze({
        states,
        create() {
            let snapshot = Object.freeze({ state: 'idle', open: false, preview: false });
            const listeners = new Set();
            const update = changes => {
                snapshot = Object.freeze({ ...snapshot, ...changes });
                listeners.forEach(listener => listener(snapshot));
                return snapshot;
            };
            return {
                get: () => snapshot,
                set(state) { if (!states.includes(state)) throw Error('Unknown Akio state'); return update({state,preview:false}); },
                subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
                open() { return update({ open: true, state: 'ready', preview: false }); },
                close() { return update({ open: false, state: 'ended', preview: false }); },
                preview(state) {
                    if (!states.includes(state)) throw new Error('Unknown Akio visual state');
                    return update({ state, preview: true });
                },
                dispose() { listeners.clear(); snapshot = Object.freeze({ state: 'idle', open: false, preview: false }); }
            };
        }
    });
})();
