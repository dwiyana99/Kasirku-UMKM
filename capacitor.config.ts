/**
 * Konfigurasi Capacitor Android untuk rilis Google Play Store (.aab).
 * Tidak mengimpor tipe eksternal `@capacitor/cli` secara langsung agar check TypeScript
 * web/server (`npm run lint`) tetap hijau sebelum folder `android/` di-generate via `npm run android:sync`.
 */
export interface CapacitorAndroidConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime?: boolean;
  server?: {
    androidScheme?: 'https' | 'http';
    cleartext?: boolean;
    allowNavigation?: string[];
  };
  android?: {
    allowMixedContent?: boolean;
    captureInput?: boolean;
    webContentsDebuggingEnabled?: boolean;
  };
  plugins?: {
    CapacitorHttp?: {
      enabled: boolean;
    };
    SplashScreen?: {
      launchShowDuration?: number;
      launchAutoHide?: boolean;
      backgroundColor?: string;
      androidScaleType?: string;
    };
  };
}

const config: CapacitorAndroidConfig = {
  appId: 'id.kasirakun.umkm',
  appName: 'KasirAkun UMKM',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    allowNavigation: ['kasirakun.vercel.app', '*.vercel.app', 'accounts.google.com'],
  },
  android: {
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      backgroundColor: '#059669',
      androidScaleType: 'CENTER_CROP',
    },
  },
};

export default config;
