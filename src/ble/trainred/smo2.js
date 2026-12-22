// src/ble/trainred/smo2.js
// Train.Red FYER SmO2 service wrapper for Auuki
// Notifications on 00002201 automatically start measurement/streaming.

import { expect, } from '../../functions.js';
import { uuids, } from '../web-ble.js';
import { Service, } from '../service.js';
import { SensorData, } from './trainred.js';

function TRAINRED(args = {}) {
    const onData = args.onData;

    const gattService = expect(
        args.service,
        'TRAINRED needs BluetoothRemoteGATTService!'
    );

    const spec = {
        measurement: {
            uuid: uuids.trainRedNirs,
            notify: {
                callback: onData,
                parser:   SensorData,
            },
        },
    };

    const service = Service({ spec, service: gattService });
    return Object.freeze({ ...service });
}

export default TRAINRED;
export { TRAINRED };