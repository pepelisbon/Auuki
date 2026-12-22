// src/ble/humon/smo2.js
// Humon Hex SmO2 service wrapper for Auuki
// Auto-initializes on connect:
//   0x01 STATE query -> 0x6F START_ENDURANCE (from IDLE/COMPLETE)
//   -> poll 0x01 until ACTIVE (3) -> read calibration slots 0x10 / 0x12

import { expect, } from '../../functions.js';
import { uuids, } from '../web-ble.js';
import { Service, } from '../service.js';
import { SensorData, } from './humon.js';

const CMD = {
    STATE:           0x01,
    CAL_A:           0x10,
    CAL_B:           0x12,
    START_ENDURANCE: 0x6F,
    START_INTERVAL:  0x7A,
    STOP:            0x7B,
};

const STATES = {
    0: { id: 'IDLE',      label: 'idle',      active: false },
    1: { id: 'DARK_CAL',  label: 'dark_cal',  active: false },
    2: { id: 'POWER_CAL', label: 'power_cal', active: false },
    3: { id: 'ACTIVE',    label: 'active',    active: true  },
    4: { id: 'COMPLETE',  label: 'complete',  active: false },
    5: { id: 'OFF',       label: 'off',       active: false },
};

function HUMON(args = {}) {
    const onData    = args.onData;
    const onState   = args.onState   ?? (() => {});
    const onControl = args.onControl ?? (() => {});

    const gattService = expect(
        args.service,
        'HUMON needs BluetoothRemoteGATTService!'
    );

    const q = [];
    let rawCmdChar = null;
    let statePollTimer = null;
    let calibrated = false;
    let currentState = null;
    let activeHandled = false;

    function settle(err, val) {
        const p = q.shift();
        if (!p) return;
        err ? p.reject(err) : p.resolve(val);
    }

    async function writeOp(op) {
        if (!rawCmdChar) throw new Error('abcd characteristic missing');
        const bytes = new Uint8Array([op]);
        if (typeof rawCmdChar.writeValueWithResponse === 'function') {
            await rawCmdChar.writeValueWithResponse(bytes);
        } else {
            await rawCmdChar.writeValue(bytes);
        }
    }

    const pump = () => {
        if (!q.length) return;
        writeOp(q[0].op).catch(err => {
            settle(err, null);
            pump();
        });
    };

    function request(op) {
        return new Promise((resolve, reject) => {
            const idle = !q.length;
            q.push({ op, resolve, reject });
            if (idle) pump();
            setTimeout(() => {
                const i = q.findIndex(p => p.resolve === resolve);
                if (i === 0) {
                    settle(new Error('timeout'), null);
                    pump();
                }
            }, 2500);
        });
    }

    function send(op) {
        return writeOp(op);
    }

    async function requestState() {
        try {
            const v = await request(CMD.STATE);
            if (!v || v.byteLength < 2) return null;
            return STATES[v.getUint8(1)] || null;
        } catch {
            return null;
        }
    }

    async function fetchCalibration() {
        if (calibrated) return true;
        try {
            const a = await request(CMD.CAL_A);
            const b = await request(CMD.CAL_B);
            const ok = a && b && a.byteLength >= 20 && b.byteLength >= 20;
            if (ok) calibrated = true;
            return ok;
        } catch {
            return false;
        }
    }

    async function handleActive(info) {
        if (activeHandled) return;
        activeHandled = true;
        clearInterval(statePollTimer);
        statePollTimer = null;
        if (info) onState(info);
        await fetchCalibration();
    }

    function startStatePolling() {
        clearInterval(statePollTimer);
        statePollTimer = setInterval(async () => {
            const info = await requestState();
            if (!info) return;
            currentState = info;
            onState(info);
            if (info.active) {
                await handleActive(info);
                return;
            }
            if (info.id === 'IDLE' || info.id === 'COMPLETE') {
                try { await send(CMD.START_ENDURANCE); } catch {}
            }
        }, 1000);
    }

    const spec = {
        measurement: {
            uuid: uuids.humonCalculated,
            notify: {
                callback: onData,
                parser:   SensorData,
            },
        },
        raw: {
            uuid: uuids.humonRaw,
            notify: {
                callback: () => {},
                parser: { decode: (dv) => dv },
            },
        },
        state: {
            uuid: uuids.humonState,
            notify: {
                callback: (st) => {
                    const info = STATES[st] || null;
                    currentState = info;
                    if (info) onState(info);
                    if (info && info.active) handleActive(info);
                },
                parser: {
                    decode: (dv) => (dv && dv.byteLength >= 1 ? dv.getUint8(0) : -1),
                },
            },
        },
        control: {
            uuid: uuids.humonCommand,
            notify: {
                callback: (dv) => {
                    onControl(dv);
                    if (q.length) settle(null, dv);
                },
                parser: { decode: (dv) => dv },
            },
        },
    };

    async function protocol() {
        activeHandled = false;

        try {
            rawCmdChar = await gattService.getCharacteristic(uuids.humonCommand);
        } catch (e) {
            return true;
        }

        const info = await requestState();
        if (info) {
            currentState = info;
            onState(info);
            if (info.active) {
                await handleActive(info);
                return true;
            }
            if (info.id === 'IDLE' || info.id === 'COMPLETE') {
                try { await send(CMD.START_ENDURANCE); } catch {}
            }
            startStatePolling();
        } else {
            try { await send(CMD.START_ENDURANCE); } catch {}
            startStatePolling();
        }
        return true;
    }

    const service = Service({ spec, service: gattService, protocol });

    function stop() {
        clearInterval(statePollTimer);
        statePollTimer = null;
        try {
            if (rawCmdChar) {
                writeOp(CMD.STOP).catch(() => {});
            }
        } catch (e) {
            // ignore
        }
        return service.stop();
    }

    return Object.freeze({
        ...service,
        stop,
    });
}

export default HUMON;
export { HUMON };