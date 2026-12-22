// Two apps from one codebase.
//
// The redesign has to be lived with for weeks before anyone else sees it, and
// over-the-air updates go to a channel both phones listen to. So the design
// build gets its own Android package name, which Android treats as a
// completely separate app: it installs alongside the real one instead of
// replacing it, keeps its own icon and its own updates, and the app the
// household actually uses carries on untouched.
//
// Same server, same account, same data — only the face differs. When the
// redesign is finished it moves to the real channel and arrives for everyone
// at once.
//
//   eas build --profile preview   -> Duo Tracker,  channel: preview
//   eas build --profile design    -> Pond (test),  channel: design
//
// app.json became this file because a package name cannot vary in JSON.

const IS_DESIGN = process.env.APP_VARIANT === 'design';

const base = require('./app.json').expo;

// The redesign's lily pad: the same leaf as the opening scene and the loader.
// Icon, label and splash image are part of the installed build, so changing
// them takes a new APK — they do not travel by OTA.
const POND = './assets/pond';
const plugins = (base.plugins || []).map((p) =>
  IS_DESIGN && Array.isArray(p) && p[0] === 'expo-notifications'
    ? ['expo-notifications', { ...p[1], icon: `${POND}/android-icon-monochrome.png`, color: '#3F9A6C' }]
    : p
);

module.exports = () => ({
  ...base,
  name: IS_DESIGN ? 'Pond Keep (test)' : base.name,
  icon: IS_DESIGN ? `${POND}/icon.png` : base.icon,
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
    adaptiveIcon: IS_DESIGN
      ? {
          foregroundImage: `${POND}/android-icon-foreground.png`,
          backgroundImage: `${POND}/android-icon-background.png`,
          monochromeImage: `${POND}/android-icon-monochrome.png`,
          backgroundColor: '#0A2E27',
        }
      : base.android.adaptiveIcon,
  },
  splash: {
    ...base.splash,
    image: IS_DESIGN ? `${POND}/splash-icon.png` : base.splash.image,
    backgroundColor: IS_DESIGN ? '#07382F' : base.splash.backgroundColor,
  },
  backgroundColor: IS_DESIGN ? '#07382F' : base.backgroundColor,
  extra: {
    ...base.extra,
    // Screens can tell which build they are running in — useful for a marker
    // that must never appear in the real app.
    variant: IS_DESIGN ? 'design' : 'production',
  },
});
