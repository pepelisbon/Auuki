// src/models/backend-mode.js
// No-backend mode is the default (true). Cloud sync disabled.
export function isBackendDisabled() {
    try {
        const v = localStorage.getItem('auuki.backend.disabled');
        return v === null ? true : v === 'true';
    } catch {
        return true;
    }
}

export function setBackendDisabled(disabled) {
    try { localStorage.setItem('auuki.backend.disabled', disabled ? 'true' : 'false'); } catch {}
    if (typeof window !== 'undefined' && window.xf && typeof window.xf.dispatch === 'function') {
        window.xf.dispatch('config:backend-disabled', !!disabled);
    }
}
