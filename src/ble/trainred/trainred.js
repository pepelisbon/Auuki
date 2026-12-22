// src/ble/trainred/trainred.js
// Train.Red FYER NIRS parser for Auuki
//
// Service:        00002200-D578-4741-9B5B-7C64E958CFC6
// Characteristic: 00002201-D578-4741-9B5B-7C64E958CFC6 (Notify)
//
// Payload (17 bytes):
//   [0..3]   Float32 LE  Muscle Oxygen (TSI%)
//   [4..7]   Float32 LE  O2Hb
//   [8..11]  Float32 LE  HHb
//   [12]     Uint8       Muscle State
//   [13..16] Uint32 LE   Data Quality Flag
//
// THb = O2Hb + HHb

function decode(dataview) {
    if (!dataview || dataview.byteLength < 17) return {};

    const smo2        = dataview.getFloat32(0,  true);
    const o2hb        = dataview.getFloat32(4,  true);
    const hhb         = dataview.getFloat32(8,  true);
    const muscleState = dataview.getUint8(12);
    const quality     = dataview.getUint32(13, true);

    if (!Number.isFinite(smo2) || smo2 < 0 || smo2 > 100) return {};
    if (!Number.isFinite(o2hb) || !Number.isFinite(hhb)) return {};

    const thb = o2hb + hhb;

    return {
        o2hb,
        hhb,
        totalHemoglobinSaturation: thb,      // O2Hb + HHb
        currentSaturatedHemoglobin: smo2,    // TSI %
        muscleState,
        quality,
    };
}

function encode() {
    return new Uint8Array(0);
}

const SensorData = Object.freeze({
    decode,
    encode,
});

const DeviceControl = Object.freeze({
    encode: () => new Uint8Array(0),
    decode: () => ({}),
});

export { SensorData, DeviceControl };