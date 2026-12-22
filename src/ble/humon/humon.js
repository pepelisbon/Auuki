// src/ble/humon/humon.js
// Humon Hex parser for Auuki
// deef (16 bytes): 4 × float32 little-endian:
//   [0] HHb   (calibrated tissue µM)
//   [1] HbO2  (calibrated tissue µM)
//   [2] SmO2  (0–1 -> ×100 = %)
//   [3] Zone  (0–5)
//
// SI reference (heme subunit, 16,114.5 g/mol):
//   1 mmol/L = 1.61145 g/dL        | 1 µM = 0.00161145 g/dL
//   10x scaled: 1 mmol/L -> 16.1145 | 1 µM -> 0.0161145 (100 µM -> 1.61145)
// Note: ~66 µM * 0.161145 ≈ 10.64 is an empirical/UI scale, not SI g/dL.

const THB_FACTOR = 0.161145;

function decode(dataview) {
    if (!dataview || dataview.byteLength < 16) return {};

    const hhb  = dataview.getFloat32(0,  true);
    const hbo2 = dataview.getFloat32(4,  true);
    const s    = dataview.getFloat32(8,  true);
    const zone = dataview.getFloat32(12, true);

    if (!Number.isFinite(s) || s < 0 || s > 1.05) return {};
    if (!Number.isFinite(hhb) || !Number.isFinite(hbo2)) return {};

    const thbRaw = hhb + hbo2;

    // Coherence check: HbO2 / (HHb + HbO2) ≈ SmO2
    if (thbRaw > 0 && Math.abs(hbo2 / thbRaw - s) > 0.025) return {};

    return {
        hhb,
        hbo2,
        totalHemoglobinSaturation: thbRaw * THB_FACTOR, // g/dL (heme µM × 0.161145)
        currentSaturatedHemoglobin: s * 100,            // SmO2 %
        zone: Math.round(zone),
    };
}

function encode() {
    return new Uint8Array([0x6F]);
}

const SensorData = Object.freeze({
    decode,
    encode,
});

const DeviceControl = Object.freeze({
    encode: (args = {}) => {
        const map = {
            start:    0x6F,
            interval: 0x7A,
            stop:     0x7B,
            state:    0x01,
            calA:     0x10,
            calB:     0x12,
        };
        return new Uint8Array([map[args.dataControl ?? 'start'] ?? 0x6F]);
    },
    decode: () => ({}),
});

export { SensorData, DeviceControl };