# Android APK Build Guide — ILAHI Billings Software

Package the responsive web application into a native Android APK using **Capacitor**. Both the website and the Android app share the exact same Node.js/Express backend API and Cloud SQL PostgreSQL database.

## Prerequisites
- Node.js 20+
- Android Studio (latest stable) with Android SDK 34+
- Java JDK 17+

## 1. Install Capacitor & Add Android Platform
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/app @capacitor/share @capacitor/filesystem
npm run build
npx cap add android
npx cap sync android
```

## 2. Configure Permissions (`android/app/src/main/AndroidManifest.xml`)
Add inside `<manifest>`:
```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
```

## 3. Configure Live Backend Sync
In `capacitor.config.ts`, set `server.url` to your deployed HTTPS website URL so Google Sign-In, PostgreSQL sync, PDFs, and WhatsApp sharing work identically on Android devices.

## 4. Build Debug APK (Testing)
```bash
cd android
./gradlew assembleDebug
```
Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

## 5. Build Signed Release APK (Distribution)
1. Generate a keystore:
```bash
keytool -genkey -v -keystore ilahi-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias ilahi
```
2. In Android Studio: **Build → Generate Signed Bundle / APK → APK**, select `ilahi-release.jks`, enter passwords, and select the `release` build variant.
3. Or build via Gradle with signing properties configured in `android/keystore.properties`:
```bash
cd android
./gradlew assembleRelease
```
Output APK: `android/app/build/outputs/apk/release/app-release.apk`
