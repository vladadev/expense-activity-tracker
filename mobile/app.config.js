// Two apps from one codebase.
//
// The real app — Pond Keep, the one both phones use — and a test build,
// Pond Keep (test), with its own Android package so it installs beside the
// real one instead of replacing it, keeps its own icon and listens to its own
// update channel. A change is tried there before it reaches both phones.
//
// Same server, same account, same data. Since 1.3.0 both carry the redesign;
// they differ only in name, package and channel.
//
//   eas build --profile preview   -> Pond Keep,         channel: preview
//   eas build --profile design    -> Pond Keep (test),  channel: design
//
// app.json became this file because a package name cannot vary in JSON.

const IS_DESIGN = process.env.APP_VARIANT === 'design';

const base = require('./app.json').expo;

// The redesign's lily pad: the same leaf as the opening scene and the loader.
// Icon, label and splash image are part of the installed build, so changing
// them takes a new APK — they do not travel by OTA.
const POND = './assets/pond';
const plugins = (base.plugins || []).map((p) =>
  Array.isArray(p) && p[0] === 'expo-notifications'
    ? ['expo-notifications', { ...p[1], icon: `${POND}/android-icon-monochrome.png`, color: '#3F9A6C' }]
    : p
);

module.exports = () => ({
  ...base,
  name: IS_DESIGN ? `${base.name} (test)` : base.name,
  icon: `${POND}/icon.png`,
  plugins,
  android: {
    ...base.android,
    package: IS_DESIGN ? `${base.android.package}.design` : base.android.package,
    // google-services.json is keyed by package name, and the design build has a
    // different one — the Google plugin fails the build outright on "no
    // matching client". Left out here, which costs the design build push
    // notifications from the server; reminders scheduled on the phone still
    // work. To get push back, add the .design package as a second app in the
    // Firebase project and replace the file with the one that holds both.
    ...(IS_DESIGN ? { googleServicesFile: undefined } : {}),
    adaptiveIcon: {
      foregroundImage: `${POND}/android-icon-foreground.png`,
      backgroundImage: `${POND}/android-icon-background.png`,
      monochromeImage: `${POND}/android-icon-monochrome.png`,
      backgroundColor: '#0A2E27',
    },
  },
  // The opening scene starts from this green, so there is no jump of colour
  // between the system's first frame and the app's.
  splash: {
    ...base.splash,
    image: `${POND}/splash-icon.png`,
    backgroundColor: '#07382F',
  },
  backgroundColor: '#07382F',
  extra: {
    ...base.extra,
    // Which build this is: the test build restarts on an update at once.
    variant: IS_DESIGN ? 'design' : 'production',
  },
});
