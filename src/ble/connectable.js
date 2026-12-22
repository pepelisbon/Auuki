import { equals, exists, first, expect, compose2, time, print, } from '../functions.js';
import { Characteristic } from './characteristic.js';
import { Service, serviceToString, gattListToObject, } from './service.js';
import FTMS from './ftms/ftms.js';
import FEC from './fec/fec.js';
import WCPS from './wcps/wcps.js';
import CPS from './cps/cps.js';
import CSCS from './cscs/cscs.js';
import HRS from './hrs/hrs.js';
import BAS from './bas/bas.js';
import RCS from './rcs/rcs.js';
import SMO2 from './moxy/smo2.js';
import HUMON from './humon/smo2.js';
import TRAINRED from './trainred/smo2.js';
import CoreTemp from './ct/ct.js';
import OBC from './obc/obc.js';
import { webBle, uuids } from './web-ble.js';
import { Device, Status, } from './enums.js';

function Connectable(args = {}) {
    const defaults = {
        name: 'Unknown',
        filter: webBle.filters.all(),
    };

    const filter        = args.filter ?? defaults.filter;
    const setup         = args.setup ?? defaultSetup;

    const onConnecting  = compose2(
        args.onConnecting ?? ((x) => x),
        defaultOnConnecting
    );
    const onConnected   = compose2(
        args.onConnected ?? ((x) => x),
        defaultOnConnected
    );
    const onConnectFail = compose2(
        args.onConnectFail ?? ((x) => x),
        defaultOnConnectFail
    );
    const onDisconnect  = compose2(
        args.onDisconnect ?? ((x) => x),
        defaultOnDisconnect
    );

    const onData        = args.onData ?? defaultOnData;
    const onControl     = args.onControl ?? defaultOnControl;

    function defaultOnConnecting() {
        print.log(`ble: connecting: to: ${getName()} ...`);
    }

    function defaultOnConnected() {
        print.log(`ble: connected: to: ${getName()} ${getDeviceType()}`);
    }

    function defaultOnConnectFail() {
        print.log(`ble: connection-fail: from: ${getName()}`);
    }

    function defaultOnDisconnect() {
        print.log(`ble: disconnected: from: ${getName()}`);
    }

    function defaultOnData(msg) {
        print.log(`ble: rx: from: ${getName()} `, msg);
    }

    function defaultOnControl(msg) {
        print.log(`ble: rx: from: ${getName()} `, msg);
    }

    let services = {};

    let _device = args.device;
    let _server;
    let _primaryServicesList;
    let _primaryServices;

    let _status = Status.disconnected;
    let _connected = false;
    let _ready = false;
    let _autoReconnect = true;
    let _deviceType = Device.generic;

    let abortController;
    let signal;

    function isConnected() {
        return _connected;
    }

    function isReady() {
        return _ready;
    }

    function getName() {
        return exists(_device) ? _device.name : defaults.name;
    }

    function getId() {
        return exists(_device) ? _device.id : undefined;
    }

    function getDeviceType() {
        return _deviceType;
    }

    function getSignature() {
        return {
            id: getId(),
            name: getName(),
            deviceType: getDeviceType(),
        };
    }

    function getStatus() {
        return _status;
    }

    function setReady(ready) {
        _ready = ready;
    }

    function printServices() {
        _primaryServicesList.forEach((service) => {
            print.log(`ble: service: ${serviceToString(service)}`);
        });
    }

    function hasService(uuid) {
        return uuid in _primaryServices;
    }

    function getService(uuid) {
        return _primaryServices[uuid];
    }

    async function connect(args = {}) {
        if(equals(getStatus(), Status.connecting) ||
           equals(getStatus(), Status.connected)) return;

        const requesting = args.requesting ?? false;
        const watching   = args.watching ?? false;

        if((!requesting && !watching) && !exists(_device)) {
            console.error(`ble: connectable: 'watching false and requesting false requires a gatt device to be passed as config to Connectable!'`);
            print.makeCoffee();
        }
        if(requesting && watching) {
            console.error(`ble: connectable: 'can't be requesting and watching for a devices at the same time pick one!'`);
            print.callKarenFromHR();
            return;
        }

        abortController = new AbortController();
        signal = { signal: abortController.signal };

        _status = Status.connecting;
        onConnecting();

        try {
            if(watching) {
                _device = await watch(_device.id);
            }
            if(requesting) {
                _device = await request();
            }
            _server              = await _device.gatt.connect();
            print.log(`ble: gatt: connected: to: ${getName()} 'setting up ...'`);
            _primaryServicesList = await _server.getPrimaryServices();
            _primaryServices     = gattListToObject(_primaryServicesList);
            _connected           = true;
            _autoReconnect       = true;
            _status              = Status.connected;

            _device.addEventListener('gattserverdisconnected', _onDisconnect, signal);

            print.log(`ble: gatt: services: of: ${getName()}`);
            printServices();

            let resSetup = await setup();

            onConnected();

        } catch(e) {
            _connected = false;
            _status = Status.disconnected;
            onConnectFail(e);
            console.warn(e);
        }
    }

    async function request() {
        const device = await navigator.bluetooth.requestDevice(filter);
        return device;
    }

    async function watch(deviceId) {
        print.log(`ble: watching: advertisements: for: ${deviceId}`);

        const devices = await navigator.bluetooth.getDevices();
        const device = devices.find(device => device.id === deviceId);

        let resolve;
        let reject;
        const maybeDevice = new Promise(function(res, rej) {
            resolve = res;
            reject = rej;
        });

        const timeout = 1 * 60 * 1000;
        const timeoutId = setTimeout(function() {
            print.log(`ble: watch: timeout:`);
            abortController.abort();
            reject();
        }, timeout);

        const abortController = new AbortController();
        device.addEventListener(
            'advertisementreceived',
            onAdvertisementReceived,
            {
                signal: abortController.signal,
                once: true,
            }
        );

        async function onAdvertisementReceived(e) {
            abortController.abort();
            clearTimeout(timeoutId);
            print.log(`ble: watch: advertisement: received:`);
            resolve(e.device);
        }

        await device.watchAdvertisements({signal: abortController.signal});
        return maybeDevice;
    }

    async function disconnect() {
        if(!_connected) { return; }

        _status = Status.disconnecting;
        onConnecting();

        if(services?.trainer?.reset ?? false) {
            let res = await services.trainer.reset();
        }

        for(let key in services) {
            await services[key].stop();
        }

        _connected = false;
        _status = Status.disconnected;
        _autoReconnect = false;

        abortController.abort();

        const res = await _device.gatt.disconnect();
        onDisconnect();
    }

    function _onDisconnect() {
        _status = Status.disconnected;
        onDisconnect();
        if(_autoReconnect) onDropout();
    }

    async function onDropout() {
        print.warn(`ble: dropout: ${_device.name}`);

        if(watchAdvertisementsSupported()) {
            connect({watching: true, requesting: false});
        } else {
            print.log(`:connectable 'watchAdvertisements not supported falling back to device.connect ${_device.name}'`);
            connect({watching: false, requesting: false});
        }
    }

    function watchAdvertisementsSupported() {
        return exists(_device.watchAdvertisements);
    }

    async function defaultSetup() {
        const hasFTMS = hasService(uuids.fitnessMachine);
        const hasFEC = hasService(uuids.fec);
        const hasWCPS = hasService(uuids.wahooFitnessMachine);
        const hasPower = hasService(uuids.cyclingPower);
        const hasCadence = hasService(uuids.speedCadence);
        const hasHeartRate = hasService(uuids.heartRate);
        const hasBattery = hasService(uuids.battery);
        const hasRaceController = hasService(uuids.raceController);
        const hasSmo2 = hasService(uuids.smo2);
        const hasHumon = hasService(uuids.humon);
        const hasTrainRed = hasService(uuids.trainRed);
        const hasCoreTemp = hasService(uuids.coreTemp);
        const hasOpenBikeControl = hasService(uuids.openBikeControl);
        const hasTrainerControl = hasFTMS || hasWCPS || hasFEC;

        if(hasBattery) {
            services['bas'] = BAS({
                service: getService(uuids.battery),
                onData: onData,
            });
            let res = await services.bas.setup();
            services.bas.readBatteryLevel();
        }
        if(hasOpenBikeControl) {
            _deviceType = Device.openBikeControl;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            services['obc'] = OBC({
                service: getService(uuids.openBikeControl),
                onData: onData,
            });
            let res = await services.obc.setup();
            return res;
        }
        if(hasHeartRate) {
            _deviceType = Device.heartRateMonitor;
            print.log(`ble: connectable: setup: ${getDeviceType()} `);

            services['hrs'] = HRS({
                service: getService(uuids.heartRate),
                onData: onData,
            });
            let res = await services.hrs.setup();

            if(!(hasCadence || hasTrainerControl)) return res;
        }

        if(hasTrainerControl) {
            _deviceType = Device.controllable;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            if(hasFTMS) {
                services['trainer'] = FTMS({
                    service: getService(uuids.fitnessMachine),
                    onData: onData,
                });
                let res = await services.trainer.setup();
                return res;
            }

            if(hasFEC) {
                services['trainer'] = FEC({
                    service: getService(uuids.fec),
                    onData: onData,
                });
                let res = await services.trainer.setup();
                return res;
            }

            if(hasWCPS) {
                services['trainer'] = WCPS({
                    service: getService(uuids.cyclingPower),
                    onData: onData,
                });
                let res = await services.trainer.setup();
                return res;
            }
        }

        if(hasPower) {
            _deviceType = Device.powerMeter;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            services['cps'] = CPS({
                service: getService(uuids.cyclingPower),
                onData: onData,
            });
            let res = await services.cps.setup();
            return res;
        }

        if(hasRaceController) {
            _deviceType = Device.raceController;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            services['rcs'] = RCS({
                service: getService(uuids.raceController),
                onData: onData,
            });
            let res = await services.rcs.setup();
            return res;
        }

        if(hasSmo2) {
            _deviceType = Device.smo2;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            services['smo2'] = SMO2({
                service: getService(uuids.smo2),
                onData: onData,
            });
            let res = await services.smo2.setup();
            return res;
        }

        if(hasHumon) {
            _deviceType = Device.smo2;
            print.log(`ble: connectable: setup: ${getDeviceType()} (Humon Hex)`);

            services['smo2'] = HUMON({
                service: getService(uuids.humon),
                onData: onData,
                onState: (info) => {
                    if(info) {
                        print.log(`ble: humon: state: ${info.label} (${info.id})`);
                    } else {
                        print.log(`ble: humon: state: unknown`);
                    }
                },
                onControl: (dv) => {
                    print.log(`ble: humon: cmd resp: ${dv.byteLength} bytes`);
                },
            });

            let res = await services.smo2.setup();
            return res;
        }

        if(hasTrainRed) {
            _deviceType = Device.smo2;
            print.log(`ble: connectable: setup: ${getDeviceType()} (Train.Red FYER)`);

            services['smo2'] = TRAINRED({
                service: getService(uuids.trainRed),
                onData: onData,
            });
            // Train.Red starts measuring automatically once CCCD notifications are enabled
            let res = await services.smo2.setup();
            return res;
        }

        if(hasCoreTemp) {
            _deviceType = Device.coreTemp;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            services['coreTemp'] = CoreTemp({
                service: getService(uuids.coreTemp),
                onData: onData,
            });
            let res = await services.coreTemp.setup();
            return res;
        }

        if(hasCadence) {
            _deviceType = Device.speedCadenceSensor;
            print.log(`ble: connectable: setup: ${getDeviceType()}`);

            services['cscs'] = CSCS({
                service: getService(uuids.speedCadence),
                onData: onData,
            });
            let res = await services.cscs.setup();
            return res;
        }

        console.warn(`ble: connectable: setup: ${getName()} fail: 'this device doesn't have a supported service!'`);
        return false;
    }

    async function setupService(args = {}) {
        const name   = expect(args.name, 'connectable.setupService needs name: String');
        const struct = expect(args.struct, `connectable.setupService needs struct: Function.`);
        const uuid   = expect(args.uuid, `connectable.setupService needs service uuid: UUID.`);

        services[name] = struct({
            service: getService(uuid),
            onData: onData,
        });

        let res = await services[name].setup();
        return res;
    }

    return {
        connect,
        disconnect,
        request,
        watch,
        hasService,
        getService,
        getName,
        getId,
        getDeviceType,
        getSignature,
        getStatus,
        isConnected,
        isReady,
        setReady,
        services,
    };
}

export default Connectable;