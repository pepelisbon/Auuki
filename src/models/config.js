import { isBackendDisabled } from './backend-mode.js';

class Config {
    #defaultIntervalsClientId = 0;
    #defaultTrainingPeaksClientId = 0;

    constructor() {
        this.env = {
            // PWA_URI: "https://localhost:1234", // dev
            // API_URI: "https://localhost:8080", // dev
            // TURNSTILE_SITE_KEY: '1x00000000000000000000AA', // dev
            PWA_URI: window.location.origin ?? "https://auuki.com", // live
            API_URI: "https://api.auuki.com", // live
            TURNSTILE_SITE_KEY: '0x4AAAAAAA2IUz1CU0EU3E-O', // live
            INTERVALS_CLIENT_ID: this.defaultIntervalsClientId,
            TRAINING_PEAKS_CLIENT_ID: this.defaultTrainingPeaksClientId,
        };
    }
    setServices(args = {}) {
        this.env.INTERVALS_CLIENT_ID = args.intervals ?? this.defaultIntervalsClientId;
        this.env.TRAINING_PEAKS_CLIENT_ID = args.trainingPeaks ?? this.defaultTrainingPeaksClientId;
    }
    get() {
        return this.env;
    }
}

const config = new Config();


// Dynamic BACKEND_DISABLED override
const __backendProxy = new Proxy(config, {
    get(target, prop, receiver) {
        if (prop === 'get') {
            return function(...args) {
                const c = target.get ? target.get(...args) : {};
                return { ...(c || {}), BACKEND_DISABLED: isBackendDisabled() };
            };
        }
        const v = Reflect.get(target, prop, receiver);
        return typeof v === 'function' ? v.bind(target) : v;
    }
});

export default __backendProxy;
