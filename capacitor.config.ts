// Capacitor configuration for packaging ILAHI Billings Software into a real Android APK.
// Run `npm install @capacitor/core @capacitor/cli @capacitor/android` then `npx cap add android`.
const config = {
  appId: 'com.ilahi.billings',
  appName: 'ILAHI Billings Software',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    // Set `url` to your deployed HTTPS Cloud Run URL for live API & real-time PostgreSQL sync:
    // url: 'https://your-deployed-app.run.app',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#000000',
      showSpinner: false,
    },
    Camera: {
      permissions: ['camera'],
    },
  },
};

export default config;
