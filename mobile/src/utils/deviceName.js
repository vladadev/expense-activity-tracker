import * as Device from 'expo-device';

// The server takes a name of up to 60 characters.
const MAX = 60;

// What this phone is called: "Galaxy A54", or whatever its owner named it in
// Android's settings. The model alone would be "SM-A546B".
export function deviceName() {
  return String(Device.deviceName || Device.modelName || '').trim().slice(0, MAX) || null;
}
