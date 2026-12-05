import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'ru.onec.smartwarehouse.mobile',
  appName: 'Smart Warehouse',
  webDir: 'dist',
  server: {
    // localhost is a secure context for camera/microphone in Android WebView.
    // The API is on the isolated private LAN and uses HTTP in the initial deployment.
    androidScheme: 'http',
    cleartext: true,
  },
}

export default config
