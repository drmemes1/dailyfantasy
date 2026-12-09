// The on-device recognizer's main-thread half (decoding, trimming, talking to listen-worker.js), built into hear.js,
// which sets window.GrooHear. index.html never lists it: GrooEngine.onDeviceSpeech() fetches it the first time the
// game loads on-device listening (onDeviceListening on), so it adds nothing to the start-up scripts.
export { onDeviceSpeech, trimSilence } from '../engine/voice/ondevice';
