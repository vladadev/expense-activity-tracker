// The shape Expo gives a phone's push address: ExponentPushToken[...], or the
// newer ExpoPushToken[...]. Anything else could never be delivered to, and is
// not stored.
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[\w-]{1,200}\]$/;

const isPushToken = (value) => typeof value === 'string' && PUSH_TOKEN.test(value);

module.exports = { isPushToken };
