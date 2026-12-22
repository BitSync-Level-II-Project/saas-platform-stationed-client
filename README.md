# SiteTrace Station · automatic photo inspection

This React Native CLI Android demo turns a mounted portrait phone into the sensing client for Receiving 01. A technician pairs it and allows the camera once. The phone checks for tasks every 15 seconds while visible. An assigned inspection runs without a start, shutter, upload or submit button. A supervisor still reviews the result.

## Before the demo

- Keep the phone powered, unlocked and facing the inspection area. Use a test object and keep people and private information out of frame. Keep this app in the foreground. Backgrounding it releases the camera. Reopening the app resumes saved work. Android does not automatically reopen a force-stopped app.
- The hosted test API is https://saas-platform-api-jet.vercel.app/api/v1. Deemantha must set one fixed six-digit DEV_STATIONED_PIN on the test deployment and redeploy. The app checks the exact format. The API checks the value and returns a station session. Keep the value out of source, screenshots and Jira. Initial pairing and receiving new tasks require internet.
- Use an active site and business location. Publish STATION_PHOTO_5X5 with five required photo fields and five corresponding required date-time fields. Assign its version to STATIONED_PHONE with ID receiving-01. The task title can vary. Five required photos alone are accepted for compatibility but then shot times remain local. The recommended preset includes all ten fields.
- The named template is a demo convention for a single task type. The assignment carries site, location and equipment identity. The phone does not sample GPS. This is a starting point for hierarchical equipment records, with no claim of standards certification.
- Existing test APKs may contain pending items in other storage. Finish or back up that work first. This version uses its own SQLite database and does not import previous prototype sessions or jobs. Never clear storage or uninstall while evidence is pending.

## Windows PowerShell

Use the existing checkout on feat/SCRUM-113-timed-photos with Node 24, JDK 17, Android SDK Platform 37 and Build Tools 37.0.0. Connect one authorized phone by USB. Run from the repository root and stop if any command fails.

```powershell
npm.cmd ci
npx.cmd tsc --noEmit
npm.cmd run lint
npm.cmd test -- --runInBand
node scripts/check-sqlite.cjs
adb devices
$abi = (adb shell getprop ro.product.cpu.abi).Trim()
cd android
.\gradlew.bat :app:assembleRelease "-PreactNativeArchitectures=$abi" --build-cache --max-workers=2
adb install -r .\app\build\outputs\apk\release\app-release.apk
adb shell am start -S -n com.sitetracestation/.MainActivity
cd ..
```

For another build with the same dependency lockfile, reuse node_modules and Gradle caches. This APK targets the connected phone’s CPU. The repository uses the template debug signing key for internal testing. No Metro server is needed. An incompatible signature requires the matching signing key or a separate test device.

## What runs on the phone

1. Pair with exactly six digits. Spaces, extra characters and letters are rejected. A wrong code and a connection error have different messages. The Android Keystore protects the saved session and demo PIN. The app tries automatic renewal on HTTP 401 and locks if the server rejects the same identity. Use per-device revocable credentials before any production rollout.
2. The dashboard fetches the assigned list and published task details. The first successful poll defines queue order. Later tasks join the end. Only ASSIGNED or IN_PROGRESS jobs with the exact template and pinned version enter the queue. Other active assignments remain visible without starting the camera.
3. The camera worker uses the rear camera. It targets 0, 5, 10, 15 and 20 seconds after camera readiness. Exposure, storage and OS scheduling can add delay. A pause never triggers burst capture. SQLite commits the JPEG and UTC time with one unique attempt and slot before the progress count changes.
4. A separate uploader starts after five local saves. It checks the assignment and version, obtains a private S3 upload URL per photo, and sends one JPEG at a time. The phone keeps successful object keys. It sends five object keys and five ISO times in one submission using the actual field IDs and a single stable clientAttemptId. The API stores the answers and task status in PostgreSQL. The APK never connects to PostgreSQL directly.
5. A matching receipt is persisted before local image cleanup. A timeout replays the same answers and same attempt ID. A new presign after a lost upload reply may leave an unused S3 object. Plan server-side orphan cleanup. A changed or withdrawn assignment is held for investigation with the evidence retained. Guarded sign-out requires an empty pending queue.

## What to verify on the mounted phone

| Test | Procedure | Expected result |
| --- | --- | --- |
| Pair | Try empty, five or seven digits, pasted spaces, letters, wrong six digits and the correct code | Invalid stays on pairing. Correct opens Assigned tasks. Grant camera access while using the app. |
| Normal run | Assign one published preset. Place a running clock in the camera view. Leave the phone untouched. | Five different frames around 0, 5, 10, 15 and 20 seconds. One receipt in the app and one IN_REVIEW record with five images and UTC times. |
| Two tasks | Assign A, wait until it appears, then assign B. Leave a regular form assigned too. | A finishes its captures before B. Uploading A may overlap B. The regular form never triggers the camera. |
| Offline | After the first assignment is visible, disable Wi-Fi and mobile data. Leave the APK open. | Progress reaches 5/5 locally. No new assignments arrive. Reconnect and verify one record without pressing refresh. |
| Restart | Stop the app after photo 2 while offline, then reopen the installed APK. | It restores two shots and resumes with the third. An interruption creates a longer gap. |
| Upload interrupted | Cut the connection after two completed uploads. Reopen and reconnect. | The first two confirmed keys are reused. All five originals stay until the receipt. |
| Permission and storage | Deny camera access, then grant it in Settings. Simulate a full disk only in the tests. | No capture before permission. Failed local writes leave the counter unchanged. |
| Wrong assignment | Assign an ordinary template or close a queued task while online. | No automatic photos for the ordinary template. A closed task is held once the changed list arrives. |
| Lost reply | Run the automated lost-receipt case and check the API retry with the exact same body in a test tenant. | One review record. A repeat response uses the existing submission ID. |

Record the phone model, APK commit, task code, measured UTC gaps, receipt ID and web result under SCRUM-113 and SCRUM-114. Avoid recording pairing codes or signed URLs. The dashboard is for monitoring. Refresh and Sign out are optional maintenance actions.

## Demo boundaries

The phone can process cached work offline. Changes or revocations made during an outage reach it only after reconnection. Reassignment or a permanent rejection needs supervisor attention. A new inspection should use a fresh task ID. Do not pair multiple phones with this shared demo identity. The prototype retains small receipt records per job and is designed for a short pilot. Add retention limits, operator tools for held jobs, rate limits, revocable device credentials and a dedicated-device launch policy before unattended long-term use.
