import { print, } from '../functions.js';
import ReactiveConnectable from './reactive-connectable.js';
import { webBle, } from './web-ble.js';
import { Device, } from './enums.js';

const controllable = ReactiveConnectable({
    deviceType: Device.controllable,
    filter: webBle.filters.controllable(),
});

const speedCadenceSensor = ReactiveConnectable({
    deviceType: Device.speedCadenceSensor,
    filter: webBle.filters.speedCadenceSensor(),
});

const heartRateMonitor = ReactiveConnectable({
    deviceType: Device.heartRateMonitor,
    filter: webBle.filters.heartRateMonitor(),
});

const powerMeter = ReactiveConnectable({
    deviceType: Device.powerMeter,
    filter: webBle.filters.powerMeter(),
});

// Primary SmO2 connectable (channel ''):
// filter matches both Moxy and Humon UUIDs so the existing SMO2 SENSOR button works for either.
const moxy = ReactiveConnectable({
    deviceType: Device.smo2,
    filter: webBle.filters.smo2(),
    identifier: 'ble:smo2',
});

// Secondary SmO2 connectable (channel 'B'):
// filter matches Humon only; dispatches to smo2B / thbB when used.
const humon = ReactiveConnectable({
    deviceType: Device.smo2,
    filter: webBle.filters.humon(),
    identifier: 'ble:smo2-humon',
    channel: 'B',
});

const coreTemp = ReactiveConnectable({
    deviceType: Device.coreTemp,
    filter: webBle.filters.coreTemp(),
});

const openBikeControl = ReactiveConnectable({
    deviceType: Device.openBikeControl,
    filter: webBle.filters.openBikeControl(),
});

export {
    controllable,
    speedCadenceSensor,
    heartRateMonitor,
    powerMeter,
    moxy,
    humon,
    coreTemp,
    openBikeControl,
};