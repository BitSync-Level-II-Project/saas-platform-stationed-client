# SiteTrace Stationed Client

A technician mounts the phone in portrait orientation and pairs it once.
The station will receive web assignments, guide label presentation by voice,
and save evidence before sending it to the shared API.

## SCRUM-111 checkpoint

The current screen supports Welcome, setup instructions, and a six-character
format check. Pairing with the server and saving assignments are future steps.
The Android project now uses React Native Community CLI with React Native 0.88.1.
The installed release variant includes its JavaScript so startup can be tested
without Metro or a network. Metro still supports day-to-day development.

## Windows setup

Use Node 24, JDK 17, Android SDK Platform 37 and Build Tools 37.0.0.
Enable USB debugging and authorize the computer on the handset.
From the repository root in PowerShell with one connected Android phone run

```powershell
npm.cmd ci
adb devices
npx.cmd tsc --noEmit
npm.cmd run lint
npm.cmd test -- --runInBand
```

For development use `npm.cmd start` in one terminal and
`npm.cmd run android` in a second terminal. For a standalone test use

```powershell
cd android
.\gradlew.bat :app:assembleRelease
adb install -r .\app\build\outputs\apk\release\app-release.apk
cd ..
```

The template uses the standard debug key for this internal test APK.
Store production signing material separately. Stop Metro, remove USB, disable
Wi-Fi and mobile data, force stop the app, then open SiteTrace Station.
Check Welcome → Set up this station → enter A1 and blur the input → enter
ABC123 → Back to welcome. Record the handset, OS, commit and result in SCRUM-111.

## Offline work

SCRUM-112 caches a published task and pinned template. SCRUM-113 saves a matching
scan and photo on the mounted phone. SCRUM-114 verifies recovery after an offline
restart and one server receipt after reconnecting with the same capture ID.
