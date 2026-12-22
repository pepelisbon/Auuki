import { isBackendDisabled } from '../models/backend-mode.js';
import { equals, xf, empty, } from '../functions.js';
import { models } from '../models/models.js';

// Fork runs without the Auuki cloud backend (direct Intervals.icu API key / dev mode)
// TODO: This needs refactoring to something more general with
// declarative configuration. Something that will work for all tabs and switches.
class AuthForms extends HTMLElement {
    constructor() {
        super();
    }
    connectedCallback() {
        const self = this;
        this.abortController = new AbortController();
        this.signal = { signal: self.abortController.signal };

        // If backend is disabled, hide auth forms and show dev settings instead
        if(isBackendDisabled()) {
            this.showDevMode();
            return;
        }

        this.el = {
            password: {
                $register: self.querySelector('#register--form'),
                $login: self.querySelector('#login--form'),
                $forgot: self.querySelector('#forgot--form'),
                $reset: self.querySelector('#reset--form'),
                $profile: document.querySelector('#profile'),
            },
            $logout: document.querySelector('#account--logout--button'),
            $deleteAccount: document.querySelector('#account--delete--button'),
            $deleteDialog: document.querySelector('#dialog--delete-account'),
            $deleteForm: document.querySelector('#account--delete--form'),
            $deletePassword: document.querySelector('#account--delete--password'),
            $deleteMsg: document.querySelector('#account--delete--msg'),
            $deleteCancel: document.querySelector('#account--delete--cancel'),
            $error: document.querySelector('#auth-error--section'),
            $pwds: document.querySelectorAll('input[type="password"]'),
        };

        this.subForm('password', '$login', 'login');
        this.subForm('password', '$register', 'register');
        this.subForm('password', '$forgot', 'forgot');
        this.subForm('password', '$reset', 'reset');

        if(this.el.$logout) {
            this.el.$logout.addEventListener('pointerup', (e) => {
                models.api.auth.logout();
            }, this.signal);
        }

        if(this.el.$deleteAccount) {
            this.el.$deleteAccount.addEventListener('pointerup', () => {
                this.openDeleteDialog();
            }, this.signal);
        }
        if(this.el.$deleteForm) {
            this.el.$deleteForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const password = this.el.$deletePassword.value;
                if(equals(password, '')) {
                    this.el.$deleteMsg.textContent = 'Enter your current password.';
                    return;
                }
                this.el.$deleteMsg.textContent = '';
                models.api.auth.deleteAccount(password);
            }, this.signal);
        }
        if(this.el.$deleteCancel) {
            this.el.$deleteCancel.addEventListener('pointerup', () => {
                this.closeDeleteDialog();
            }, this.signal);
        }
        if(this.el.$deleteDialog) {
            this.el.$deleteDialog.addEventListener('close', () => {
                this.clearDeleteSecret();
            }, this.signal);
        }

        this.$forgotMsg = document.querySelector('#forgot--msg');
        this.$registerMsg = document.querySelector('#register--msg');
        this.$loginMsg = document.querySelector('#login--msg');

        xf.sub('action:auth', self.onAction.bind(this), this.signal);
    }
    disconnectedCallback() {
        this.abortController?.abort();
    }
    subForm(group, form, method) {
        const $form = this.el[group][form];
        if(!$form) return;

        $form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData($form);
            const cfTurnstileResponse = window.turnstile?.getResponse();
            if(cfTurnstileResponse === undefined) { return; }
            formData.append('cf-turnstile-response', cfTurnstileResponse);
            const data = Object.fromEntries(formData);

            await models.api.auth[method]({data,});
            $form.reset();

            if(method === 'register' ||
               method === 'forgot' ||
               method === 'reset') {
                models.api.auth.resetTurnstile();
            }

        }, this.signal);
    }
    onAction(action) {
        const self = this;
        console.log(action);

        if(!this.el) return;

        if(action === ':password') {
            if(this.el.tab) this.switch('$password', this.el.tab);
            if(this.el.switch) this.switch('$password', this.el.switch);
            return;
        }
        if(action === ':password:login') {
            this.switch('$login', this.el.password);
            return;
        }
        if(action === ':password:register') {
            this.switch('$register', this.el.password);
            return;
        }
        if(action === ':password:forgot') {
            this.switch('$forgot', this.el.password);
            return;
        }
        if(action === ':password:reset') {
            this.switch('$reset', this.el.password);
            return;
        }
        if(equals(action, ':password:profile')) {
            this.switch('$profile', this.el.password);
            this.clearLoginNotice();
            return;
        }
        if(equals(action, ':password:logout')) {
            this.switch('$login', this.el.password);
            this.clearLoginNotice();
            return;
        }
        if(action === ':forgot:loading') {
            console.log(`:view :action:auth :forgot:loading`);
            if(this.$forgotMsg) {
                this.$forgotMsg.textContent = "Sending reset request ...";
                this.$forgotMsg.classList.remove('success');
                this.$forgotMsg.classList.remove('error');
                this.$forgotMsg.classList.add('loading');
            }
        }
        if(action === ':forgot:success') {
            console.log(`:view :action:auth :forgot:success`);
            if(this.$forgotMsg) {
                this.$forgotMsg.textContent = "An email with a password reset link has been sent to your email!";
                this.$forgotMsg.classList.remove('loading');
                this.$forgotMsg.classList.remove('error');
                this.$forgotMsg.classList.add('success');
            }
        }
        if(action === ':forgot:fail') {
            console.log(`:view :action:auth :forgot:fail`);
            if(this.$forgotMsg) {
                this.$forgotMsg.textContent = "Something went wrong while sending a password reset email!";
                this.$forgotMsg.classList.remove('loading');
                this.$forgotMsg.classList.remove('success');
                this.$forgotMsg.classList.add('error');
            }
        }
        if(equals(action, ':password:verify-sent')) {
            if(this.el.$error) this.el.$error.classList.remove('active');
            if(this.$registerMsg) {
                this.$registerMsg.textContent = 'Check your inbox and open the link promptly, then log in.';
                this.$registerMsg.classList.remove('fail');
                this.$registerMsg.classList.add('success');
            }
            return;
        }
        if(equals(action, ':password:login-unverified')) {
            this.switch('$login', this.el.password);
            if(this.$loginMsg) {
                this.$loginMsg.textContent = 'Confirm your email, then log in.';
                this.$loginMsg.classList.remove('success');
                this.$loginMsg.classList.add('fail');
            }
            return;
        }
        if(equals(action, ':password:verify-ok')) {
            this.switch('$login', this.el.password);
            if(this.$loginMsg) {
                this.$loginMsg.textContent = 'Email confirmed. You can log in now.';
                this.$loginMsg.classList.remove('fail');
                this.$loginMsg.classList.add('success');
            }
            return;
        }
        if(equals(action, ':password:verify-fail')) {
            this.switch('$login', this.el.password);
            if(this.$loginMsg) {
                this.$loginMsg.textContent = 'This confirmation link is invalid, expired, or already used.';
                this.$loginMsg.classList.remove('success');
                this.$loginMsg.classList.add('fail');
            }
            return;
        }
        if(equals(action, ':password:policy')) {
            this.showActiveFormNote('Use 8 to 64 characters.');
            return;
        }
        if(equals(action, ':email:invalid')) {
            this.showActiveFormNote('Enter a valid email address.');
            return;
        }
        if(equals(action, ':too-many-attempts')) {
            this.showActiveFormNote('Too many attempts. Wait a few minutes and try again.');
            return;
        }
        if(equals(action, ':password:delete-mismatch')) {
            this.clearDeletePassword();
            if(this.el.$deleteMsg) this.el.$deleteMsg.textContent = 'That password does not match.';
            return;
        }
        if(equals(action, ':password:delete-limited')) {
            this.clearDeletePassword();
            if(this.el.$deleteMsg) this.el.$deleteMsg.textContent = 'Too many attempts. Wait a few minutes and try again.';
            return;
        }
        if(equals(action, ':password:deleted')) {
            this.closeDeleteDialog();
            return;
        }
        if(action === ':error') {
            this.closeDeleteDialog();
            if(this.$loginMsg) this.$loginMsg.textContent = '';
            if(this.$registerMsg) this.$registerMsg.textContent = '';
            this.error('Wrong credentials or Authentication error');
            return;
        }
        if(action === ':no-api') {
            if(this.el.tab) this.switch('', this.el.tab);
            this.switch('', this.el.password);
            if(this.el.passkey) this.switch('', this.el.passkey);
            this.error('No internet connection or the API service is currently offline.');
            return;
        }
    }
    switch(target, elements) {
        if(!elements) return;
        if(this.el?.$error) this.el.$error.classList.remove('active');

        for(let prop in elements) {
            if(!(target === prop) && elements[prop]) {
                elements[prop].classList.remove('active');
            }
        }
        if(target && elements[target]) {
            elements[target].classList.add('active');
        }
    }
    showActiveFormNote(text) {
        const forms = this.el.password;
        if(forms.$register?.classList.contains('active')) {
            this.$registerMsg.textContent = text;
            this.$registerMsg.classList.remove('success');
            this.$registerMsg.classList.add('fail');
            return;
        }
        if(forms.$forgot?.classList.contains('active')) {
            this.$forgotMsg.textContent = text;
            this.$forgotMsg.classList.remove('success');
            this.$forgotMsg.classList.remove('loading');
            this.$forgotMsg.classList.add('error');
            return;
        }
        if(forms.$login?.classList.contains('active')) {
            this.$loginMsg.textContent = text;
            this.$loginMsg.classList.remove('success');
            this.$loginMsg.classList.add('fail');
            return;
        }
        this.error(text);
    }
    clearLoginNotice() {
        if(!this.$loginMsg) return;
        this.$loginMsg.textContent = '';
        this.$loginMsg.classList.remove('success');
        this.$loginMsg.classList.remove('fail');
    }
    openDeleteDialog() {
        this.clearDeleteSecret();
        const dialog = this.el.$deleteDialog;
        if(dialog && !dialog.open) {
            dialog.showModal();
        }
    }
    closeDeleteDialog() {
        this.clearDeleteSecret();
        const dialog = this.el.$deleteDialog;
        if(dialog && dialog.open && typeof dialog.close === 'function') {
            dialog.close();
        }
    }
    clearDeletePassword() {
        if(this.el?.$deletePassword) this.el.$deletePassword.value = '';
    }
    clearDeleteSecret() {
        this.clearDeletePassword();
        if(this.el?.$deleteMsg) this.el.$deleteMsg.textContent = '';
    }
    error(msg = '') {
        if(!this.el?.$error) return;
        if(msg !== '') {
            this.el.$error.textContent = msg;
        }
        this.el.$error.classList.add('active');
        this.el.$pwds?.forEach(($el) => $el.value = '');
    }
    showDevMode() {
        // Hide password forms and error sections
        const passwordForms = this.querySelector('#password--forms');
        const errorSection = this.querySelector('#auth-error--section');
        const turnstileContainer = this.querySelector('#cf-turnstile-container');
        
        if (passwordForms) passwordForms.style.display = 'none';
        if (errorSection) errorSection.style.display = 'none';
        if (turnstileContainer) turnstileContainer.style.display = 'none';

        // Find or create dev mode forms container
        let devModeForms = this.querySelector('#dev-mode--forms');
        if (!devModeForms) {
            devModeForms = document.createElement('div');
            devModeForms.id = 'dev-mode--forms';
            devModeForms.innerHTML = `
                <div style="padding:12px;border:1px solid #30363d;border-radius:8px;margin-top:8px;">
                    <h4 style="margin:0 0 8px;">Developer Mode · Intervals.icu</h4>
                    <p style="font-size:12px;color:#8b949e;margin:0 0 10px;">Paste your Intervals.icu API Key (Settings → Developer Settings).</p>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                        <input id="auth-intervals-dev-key" type="password" placeholder="Intervals.icu API Key" style="flex:1;min-width:200px;padding:6px;border-radius:6px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;" />
                        <button id="auth-intervals-save-btn" type="button" style="padding:6px 12px;">Save Settings</button>
                        <button id="auth-intervals-clear-btn" type="button" style="padding:6px 12px;">Clear</button>
                    </div>
                    <div id="auth-intervals-dev-msg" style="margin-top:8px;font-size:12px;color:#8b949e;"></div>
                </div>
            `;
            this.appendChild(devModeForms);
        } else {
            devModeForms.style.display = 'block';
        }

        const devKeyInput = this.querySelector('#auth-intervals-dev-key');
        const saveBtn = this.querySelector('#auth-intervals-save-btn');
        const clearBtn = this.querySelector('#auth-intervals-clear-btn');
        const msgEl = this.querySelector('#auth-intervals-dev-msg');

        const STORAGE_KEY = 'intervals.dev.key';
        const readKey = () => { try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; } };
        const writeKey = (v) => {
            try {
                if (v) localStorage.setItem(STORAGE_KEY, v.trim());
                else localStorage.removeItem(STORAGE_KEY);
            } catch {}
        };

        if (devKeyInput) devKeyInput.value = readKey();

        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                const key = (devKeyInput?.value || '').trim();
                writeKey(key);
                console.log(':settings :intervals :saved (dev mode auth area)', { key });
                saveBtn.textContent = 'Saved!';
                if (msgEl) msgEl.textContent = key ? 'API key saved.' : 'API key cleared.';
                setTimeout(() => saveBtn.textContent = 'Save Settings', 1200);

                try {
                    if (typeof models !== 'undefined' && models?.api?.intervals?.status) {
                        models.api.intervals.status();
                    }
                } catch {}
            }, this.signal);
        }

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                writeKey('');
                if (devKeyInput) devKeyInput.value = '';
                if (msgEl) msgEl.textContent = 'API key cleared.';
                console.log(':settings :intervals :cleared (dev mode auth area)');
            }, this.signal);
        }
    }
}

customElements.define('auth-forms', AuthForms);