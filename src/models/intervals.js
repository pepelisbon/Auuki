import { isBackendDisabled } from './backend-mode.js';
import { xf, once, print, exists, } from '../functions.js';
import { isoDate, } from '../utils.js';
import { OAuthService, DialogMsg, stateParam, } from './enums.js';
import config from './config.js';
import { LocalStorageItem } from '../storage/local-storage.js';

const intervals_base_uri = 'https://intervals.icu/api/v1';

function Intervals(args = {}) {
    const serviceName = OAuthService.intervals;
    const api_uri = config.get().API_URI;
    const pwa_uri = config.get().PWA_URI;
    let intervals_client_id = config.get().INTERVALS_CLIENT_ID;

    const update = function() {
        intervals_client_id = config.get().INTERVALS_CLIENT_ID;
    };

    // Developer API key stored in localStorage under: intervals.dev.key
    const devKeyStorage = LocalStorageItem({ key: 'intervals.dev.key', fallback: '' });

    function getDevKey() {
        try {
            return (devKeyStorage.get() || '').trim();
        } catch {
            return '';
        }
    }

    function setDevKey(key) {
        try {
            if (key) devKeyStorage.set(String(key).trim());
            else devKeyStorage.remove();
        } catch {}
    }

    function isDevMode() {        try { return isBackendDisabled() || !!((typeof devKeyStorage !== 'undefined' && devKeyStorage.get) ? (devKeyStorage.get() || '') : '').trim(); }        catch (e) { return isBackendDisabled(); }    }

    // Basic auth header: username is "API_KEY", password is the dev key
    function buildDevKeyAuthHeader(devKey) {
        let authHeader = '';
        try {
            const token = `API_KEY:${devKey}`;
            authHeader = 'Basic ' + (typeof btoa === 'function'
                ? btoa(token)
                : Buffer.from(token).toString('base64'));
        } catch (e) {
            console.warn('Unable to create Basic auth header for intervals dev key', e);
        }
        return authHeader;
    }

    function devAthleteUrl(path = '') {
        const p = path.startsWith('/') ? path : (path ? '/' + path : '');
        return `${intervals_base_uri}/athlete/0${p}`;
    }

    async function devFetch(path, opts = {}) {
        const devKey = getDevKey();
        if (!devKey) throw new Error('No Intervals.icu developer API key configured');
        const headers = {
            'Authorization': buildDevKeyAuthHeader(devKey),
            'Accept': 'application/json',
            ...(opts.headers || {}),
        };
        return fetch(devAthleteUrl(path), { ...opts, headers });
    }

    async function connect() {
        // In dev mode we do not redirect to OAuth; just verify key and mark connected
        if (isDevMode()) {
            const ok = await status();
            return ok;
        }

        const scope = 'ACTIVITY:WRITE,CALENDAR:READ,SETTINGS:READ';
        const state = stateParam.encode(serviceName);
        stateParam.store(state);

        const url =
              'https://intervals.icu/oauth/authorize' +
              '?' +
              new URLSearchParams({
                  client_id: intervals_client_id,
                  redirect_uri: pwa_uri,
                  scope,
                  state,
              }).toString();

        window.location.replace(url);
    }

    async function status() {
        const devKey = getDevKey();
        if (!devKey && !isDevMode()) {
            return false;
        }
        if (!devKey) {
            xf.dispatch('services', { intervals: false });
            return false;
        }
        try {
            const res = await devFetch('');
            if (res.ok) {
                xf.dispatch('services', { intervals: true });
                console.log(':intervals :dev-key :connected');
                return true;
            }
            xf.dispatch('services', { intervals: false });
            console.warn(':intervals :dev-key :status', res.status);
            return false;
        } catch (e) {
            xf.dispatch('services', { intervals: false });
            console.warn(':intervals :dev-key :status error', e.message);
            return false;
        }
    }

    async function disconnect() {
        if (isDevMode()) {
            setDevKey('');
            xf.dispatch(`services`, { intervals: false });
            return;
        }

        try {
            const apiResponse = await fetch(
                api_uri + `/api/intervals/deauthorize`,
                { method: 'POST', credentials: 'include', },
            );

            if (apiResponse.ok) {
                xf.dispatch(`services`, { intervals: false });
            } else {
                console.log(`:intervals :deauthorize :error `, apiResponse.status);
            }
        } catch (e) {
            console.log(`:intervals :deauthorize :error `, e);
        }
    }

    async function paramsHandler(args = {}) {
        const state = args.state ?? '';
        const code = args.code ?? '';
        const scope = args.scope ?? '';

        const url = `${api_uri}/api/intervals/oauth/code` +
              '?' +
              new URLSearchParams({
                  state: state,
                  code: code,
                  scope: scope,
              }).toString();

        try {
            const response = await fetch(url, {
                method: 'POST',
                credentials: 'include',
            });

            const result = await response.text();
            console.log(`:oauth :intervals :connnect`);
            xf.dispatch(`services`, { intervals: true });
            clearParams();
        } catch (e) {
            console.log(``, e);
        }
    }

    function clearParams() {
        window.history.pushState({}, document.title, window.location.pathname);
    }

    function extractRecordBlob(record) {
        if (!record) return null;
        if (record instanceof Blob) return record;
        if (record.blob instanceof Blob) return record.blob;
        if (record.file instanceof Blob) return record.file;
        if (record.fit instanceof Blob) return record.fit;
        if (record.fit instanceof ArrayBuffer) return new Blob([record.fit]);
        if (record.fit instanceof Uint8Array) return new Blob([record.fit]);
        if (record.data instanceof Blob) return record.data;
        if (record.data instanceof ArrayBuffer) return new Blob([record.data]);
        if (record.raw instanceof Blob) return record.raw;
        return null;
    }

    async function uploadWorkout(record) {
        const blob = extractRecordBlob(record);
        const workoutName = record?.summary?.name ?? record?.name ?? 'Powered by Auuki workout';

        // ── Developer API Key upload (direct to Intervals.icu) ──
        if (isDevMode()) {
            const devKey = getDevKey();
            if (!devKey) {
                console.warn(':intervals :upload skipped (no API key)');
                return ':fail';
            }
            if (!blob) {
                console.warn(':intervals :upload failed (no FIT/activity blob on record)');
                return ':fail';
            }
            try {
                const filename = record?.summary?.name?.toLowerCase().endsWith('.fit')
                    ? record.summary.name
                    : (workoutName.toLowerCase().endsWith('.fit') ? workoutName : `${workoutName}.fit`);

                const formData = new FormData();
                formData.append('file', blob, filename);

                const res = await fetch(devAthleteUrl('/activities'), {
                    method: 'POST',
                    headers: {
                        'Authorization': buildDevKeyAuthHeader(devKey),
                    },
                    body: formData,
                });

                if (res.ok) {
                    console.log(':intervals :activity :uploaded');
                    return ':success';
                }

                const body = await res.text().catch(() => '');
                console.warn(`:intervals :upload failed ${res.status} ${body}`.trim());
                if (res.status === 403) {
                    xf.dispatch('ui:modal:error:open', DialogMsg.noAuth);
                }
                return ':fail';
            } catch (error) {
                console.warn(':intervals :upload error', error);
                return ':fail';
            }
        }

        // ── Legacy backend OAuth upload ──
        const url = `${api_uri}/api/intervals/upload`;

        const formData = new FormData();
        formData.append('file', blob);
        formData.append('name', workoutName);

        try {
            const response = await fetch(url, {
                method: 'POST',
                credentials: 'include',
                body: formData,
            });

            if (response.ok) {
                return ':success';
            } else {
                if (response.status === 403) {
                    console.log(`:api :no-auth`);
                    xf.dispatch('action:auth', ':password:login');
                    xf.dispatch('ui:modal:error:open', DialogMsg.noAuth);
                }
                return ':fail';
            }
        } catch (error) {
            console.log(error);
            return ':fail';
        }
    }

    async function wod(oldest = isoDate(), newest = isoDate()) {
        // ── Developer API Key fetch ──
        if (isDevMode()) {
            const devKey = getDevKey();
            if (!devKey) {
                xf.dispatch('action:planned', ':intervals:wod:fail');
                return [];
            }
            try {
                const params = new URLSearchParams({ oldest, newest });
                const res = await devFetch(`/events?${params.toString()}`, { method: 'GET' });
                if (!res.ok) {
                    xf.dispatch('action:planned', ':intervals:wod:fail');
                    if (res.status === 403) {
                        xf.dispatch('ui:modal:error:open', DialogMsg.noAuth);
                    }
                    return [];
                }
                const raw = await res.json();
                const list = Array.isArray(raw) ? raw : (raw?.events || raw?.data || []);
                xf.dispatch('action:planned', ':intervals:wod:success');
                console.log(':intervals :wod :dev', list);
                return list.filter((item) => exists(item.workout_file_base64));
            } catch (error) {
                xf.dispatch('action:planned', ':intervals:wod:fail');
                console.warn(':intervals :wod :dev error', error);
                return [];
            }
        }

        // ── Legacy backend OAuth fetch ──
        const url = `${api_uri}/api/intervals/events` +
              '?' +
              new URLSearchParams({
                  oldest,
                  newest,
              }).toString();

        try {
            const response = await fetch(url, {
                method: 'POST',
                credentials: 'include',
            });

            if (response.ok) {
                const data = await response.json();
                xf.dispatch('action:planned', ':intervals:wod:success');
                console.log(data);
                return data.filter((item) => exists(item.workout_file_base64));
            } else {
                xf.dispatch('action:planned', ':intervals:wod:fail');
                if (response.status === 403) {
                    console.log(`:api :no-auth`);
                    xf.dispatch('action:auth', ':password:login');
                    xf.dispatch('ui:modal:error:open', DialogMsg.noAuth);
                }
                return [];
            }
        } catch (error) {
            xf.dispatch('action:planned', ':intervals:wod:fail');
            console.log(error);
            return [];
        }
    }

    async function wodMock(oldest = isoDate(), newest = isoDate()) {
        const body = [{
            id: 47549572,
            start_date_local: `2026-03-03T00:00:00`,
            category: "WORKOUT",
            name: "Intervals.icu Threshold",
            indoor: true,
            workout_filename: "Intervals_icu_Threshold.zwo",
            workout_file_base64: "PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8d29ya291dF9maWxlPgogICAgPGF1dGhvcj5EaW1pdGFyIE1hcmlub3Y8L2F1dGhvcj4KICAgIDxuYW1lPkludGVydmFscy5pY3UgVGhyZXNob2xkPC9uYW1lPgogICAgPGRlc2NyaXB0aW9uPjwvZGVzY3JpcHRpb24+CiAgICA8c3BvcnRUeXBlPmJpa2U8L3Nwb3J0VHlwZT4KICAgIDx0YWdzLz4KICAgIDx3b3Jrb3V0PgogICAgICAgIDxXYXJtdXAgUG93ZXJIaWdoPSIwLjYyNyIgUG93ZXJMb3c9IjAuMzg5IiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMC42MjciIER1cmF0aW9uPSI2MCIvPgogICAgICAgIDxTdGVhZHlTdGF0ZSBzaG93X2F2Zz0iMSIgUG93ZXI9IjAuOTc4IiBEdXJhdGlvbj0iMzAiLz4KICAgICAgICA8U3RlYWR5U3RhdGUgc2hvd19hdmc9IjEiIFBvd2VyPSIwLjUiIER1cmF0aW9uPSIzMCIvPgogICAgICAgIDxTdGVhZHlTdGF0ZSBzaG93X2F2Zz0iMSIgUG93ZXI9IjAuOTc4IiBEdXJhdGlvbj0iMzAiLz4KICAgICAgICA8U3RlYWR5U3RhdGUgc2hvd19hdmc9IjEiIFBvd2VyPSIwLjUiIER1cmF0aW9uPSIzMCIvPgogICAgICAgIDxTdGVhZHlTdGF0ZSBzaG93X2F2Zz0iMSIgUG93ZXI9IjAuNTU5IiBEdXJhdGlvbj0iMTIwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMS4wIiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMC41IiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMS4wIiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMC41IiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMS4wIiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMC41IiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMS4wIiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMC41IiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMS4wIiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPFN0ZWFkeVN0YXRlIHNob3dfYXZnPSIxIiBQb3dlcj0iMC41IiBEdXJhdGlvbj0iMzAwIi8+CiAgICAgICAgPENvb2xkb3duIFBvd2VySGlnaD0iMC4zODkiIFBvd2VyTG93PSIwLjUiIER1cmF0aW9uPSIzMDAiLz4KICAgIDwvd29ya291dD4KPC93b3Jrb3V0X2ZpbGU+Cg=="
        }];

        return body;
    }

    function athleteToSettings(athlete = {}, defaults = {weight: 0, ftp: 0}) {
        const sportSettings = athlete?.sportSettings ?? [];
        const weight = athlete?.weight ?? athlete?.icu_weight ?? defaults.weight;
        let ftp = defaults.ftp;

        let rideSetting;
        let virtualRideSetting;

        for(let sportSetting of sportSettings) {
            const types = sportSetting?.types ?? [];
            for(let type of types) {
                if(type === "VirtualRide") {
                    virtualRideSetting = sportSetting;
                }
                if(type === "Ride") {
                    rideSetting = sportSetting;
                }
            }
        }

        if(virtualRideSetting) {
            ftp = virtualRideSetting.indoor_ftp ?? virtualRideSetting.ftp ?? defaults.ftp;
            return {weight, ftp};
        }
        if(rideSetting) {
            ftp = rideSetting.indoor_ftp ?? rideSetting.ftp ?? 0;
            return {weight, ftp};
        }

        return {weight, ftp};
    }

    async function getAthlete() {
        if (isDevMode()) {
            return await getAthleteDev();
        }

        const url = `${api_uri}/api/intervals/athlete`;

        try {
            const response = await fetch(url, {
                method: 'POST',
                credentials: 'include',
            });

            if(response.ok) {
                const data = await response.json();
                xf.dispatch('action:athlete', ':intervals:athlete:success');
                console.log(data);
                return athleteToSettings(data);
            } else {
                xf.dispatch('action:athlete', ':intervals:athlete:fail');
                if(response.status === 403) {
                    console.log(`:api :no-auth`);
                    xf.dispatch('action:auth', ':password:login');
                    xf.dispatch('ui:modal:error:open', DialogMsg.noAuth);
                }
                return athleteToSettings();
            }
        } catch(error) {
            xf.dispatch('action:athlete', ':intervals:athlete:fail');
            console.log(error);
            return athleteToSettings();
        }
    }

    async function getAthleteDev() {
        const devKey = getDevKey();
        if(!devKey) {
            console.warn('intervals.getAthleteDev: no developer key found in localStorage');
            xf.dispatch('action:athlete', ':intervals:athlete:fail');
            return athleteToSettings();
        }

        try {
            const response = await devFetch('', { method: 'GET' });

            if(response.ok) {
                const data = await response.json();
                xf.dispatch('action:athlete', ':intervals:athlete:success');
                console.log(':intervals:getAthlete:dev', data);
                return athleteToSettings(data);
            } else {
                xf.dispatch('action:athlete', ':intervals:athlete:fail');
                if(response.status === 403) {
                    console.log(`:api :no-auth`);
                    xf.dispatch('ui:modal:error:open', DialogMsg.noAuth);
                }
                return athleteToSettings();
            }
        } catch (error) {
            xf.dispatch('action:athlete', ':intervals:athlete:fail');
            console.log(error);
            return athleteToSettings();
        }
    }

    return Object.freeze({
        connect,
        disconnect,
        status,
        paramsHandler,
        uploadWorkout,
        update,
        wod,
        getAthlete,
        athleteToSettings,
        getDevKey,
        setDevKey,
        wodMock,
    });
}

const intervals = Intervals();

export { Intervals };
export default intervals;