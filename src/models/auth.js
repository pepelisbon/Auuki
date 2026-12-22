import { xf } from '../functions.js';

function Auth() {
    function loadTurnstile() {}
    function renderTurnstile() {}
    function resetTurnstile() {}
    function isTurnstileExpired() {
        return true;
    }
    function removeTurnstile() {}

    async function register() {
        xf.dispatch('action:auth', ':no-api');
    }

    async function login() {
        xf.dispatch('action:auth', ':no-api');
    }

    function holdResetToken() {}

    async function deleteAccount() {
        xf.dispatch('action:auth', ':no-api');
    }

    async function logout() {
        xf.dispatch('account', { identifier: '' });
        xf.dispatch('action:auth', ':no-api');
    }

    async function verifyEmail() {
        xf.dispatch('action:auth', ':no-api');
    }

    async function forgot() {
        xf.dispatch('action:auth', ':no-api');
    }

    async function reset() {
        xf.dispatch('action:auth', ':no-api');
    }

    async function status() {
        console.log(':api :no-api');
        xf.dispatch('db:services', { intervals: false });
        xf.dispatch('action:auth', ':no-api');
        return { intervals: false };
    }

    function readAuthSecrets(href) {
        const url = new URL(href);
        return {
            token: '',
            verify: '',
            clear: false,
            pathname: url.pathname,
        };
    }

    return Object.freeze({
        register,
        login,
        verifyEmail,
        holdResetToken,
        logout,
        deleteAccount,
        forgot,
        reset,
        status,

        loadTurnstile,
        renderTurnstile,
        resetTurnstile,
        isTurnstileExpired,
        removeTurnstile,

        readAuthSecrets,
    });
}

const auth = Auth();

export default auth;