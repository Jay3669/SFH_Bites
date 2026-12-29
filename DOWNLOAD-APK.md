# Build and get the latest Android APK

From the project folder in PowerShell, run:

```powershell
.\build-apk.ps1
```

If PowerShell blocks the script, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\build-apk.ps1
```

The script builds the web app, syncs Capacitor, builds the Android debug APK, and opens the `releases` folder. Each successful run advances the APK version:

- `releases\SFH_Bites-0.0.apk`
- `releases\SFH_Bites-0.1.apk`
- `releases\SFH_Bites-0.2.apk`

`releases\SFH_Bites-latest.apk` is also replaced with the newest build each time. Copy that file to your phone or Downloads folder to install/share it. The Android `versionCode` is increased on every build so a newer APK can upgrade the previous one.

The first build requires Node.js/npm, the Android project dependencies, and a working Android SDK/Java setup. The script runs:

```powershell
npm run build
npx cap sync android
Set-Location android
.\gradlew.bat assembleDebug
```
