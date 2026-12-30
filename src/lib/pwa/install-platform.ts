export type PwaInstallChannel =
  | 'INSTALLED'
  | 'NATIVE_PROMPT'
  | 'IOS_SAFARI'
  | 'IN_APP_BROWSER'
  | 'BROWSER_MENU_FALLBACK';

export interface PwaPlatformSnapshot {
  userAgent: string;
  isStandalone: boolean;
  hasNativePrompt: boolean;
  isMobileViewport?: boolean;
}

export interface PwaInstallStrategy {
  channel: PwaInstallChannel;
  buttonLabel: string;
  shortLabel: string;
  canTriggerDirectPrompt: boolean;
  modalTitle: string;
  modalSubtitle: string;
  steps: string[];
  showCopyLinkAction: boolean;
}

export function isInAppBrowserUserAgent(userAgent: string): boolean {
  const ua = (userAgent || '').toLowerCase();
  return /fban|fbav|instagram|line\/|whatsapp|micromessenger|tiktok|bytedance|musical_ly|snapchat|wv\)/.test(
    ua
  );
}

export function isIosDeviceUserAgent(userAgent: string): boolean {
  const ua = (userAgent || '').toLowerCase();
  return /iphone|ipad|ipod/.test(ua);
}

export function isAndroidDeviceUserAgent(userAgent: string): boolean {
  const ua = (userAgent || '').toLowerCase();
  return /android/.test(ua);
}

export function resolvePwaInstallStrategy(snapshot: PwaPlatformSnapshot): PwaInstallStrategy {
  if (snapshot.isStandalone) {
    return {
      channel: 'INSTALLED',
      buttonLabel: 'Aplikasi Terpasang',
      shortLabel: 'Terpasang',
      canTriggerDirectPrompt: false,
      modalTitle: 'Aplikasi Sudah Terpasang',
      modalSubtitle: 'KasirAkun sudah berjalan langsung sebagai aplikasi di perangkat ini.',
      steps: [],
      showCopyLinkAction: false,
    };
  }

  if (snapshot.hasNativePrompt) {
    return {
      channel: 'NATIVE_PROMPT',
      buttonLabel: 'Download Aplikasi',
      shortLabel: 'Download App',
      canTriggerDirectPrompt: true,
      modalTitle: 'Pasang KasirAkun UMKM',
      modalSubtitle: 'Instal langsung ke layar utama untuk akses kasir lebih cepat dan hemat kuota.',
      steps: [],
      showCopyLinkAction: false,
    };
  }

  const ua = snapshot.userAgent || '';
  const isIOS = isIosDeviceUserAgent(ua);
  const isAndroid = isAndroidDeviceUserAgent(ua);
  const isInApp = isInAppBrowserUserAgent(ua);

  if (isInApp) {
    return {
      channel: 'IN_APP_BROWSER',
      buttonLabel: 'Download Aplikasi',
      shortLabel: 'Download App',
      canTriggerDirectPrompt: false,
      modalTitle: 'Buka di Browser Utama untuk Instal',
      modalSubtitle: isIOS
        ? 'Browser di dalam aplikasi chat belum mendukung instalasi langsung. Buka tautan ini di Safari.'
        : 'Browser di dalam aplikasi chat (WhatsApp/Instagram) belum mendukung instalasi langsung. Buka tautan ini di Google Chrome.',
      steps: isIOS
        ? [
            'Ketuk tombol Salin Link di bawah atau ikon kompas Safari di pojok kanan bawah.',
            'Buka link tersebut di Safari, lalu ketuk ikon Bagikan (Share).',
            'Pilih Tambahkan ke Layar Utama lalu ketuk Tambah.',
          ]
        : [
            'Ketuk ikon titik tiga (⋮) di pojok kanan atas lalu pilih Buka di Chrome, atau salin link di bawah.',
            'Setelah terbuka di Chrome, ketuk tombol Download Aplikasi atau pilih Instal aplikasi.',
            'Ikon KasirAkun akan muncul langsung di layar utama HP Anda.',
          ],
      showCopyLinkAction: true,
    };
  }

  if (isIOS) {
    return {
      channel: 'IOS_SAFARI',
      buttonLabel: 'Download Aplikasi',
      shortLabel: 'Download App',
      canTriggerDirectPrompt: false,
      modalTitle: 'Pasang di iPhone / iPad',
      modalSubtitle:
        'Apple iOS belum mengizinkan instalasi 1-klik dari web. Ikuti 3 langkah singkat di Safari berikut:',
      steps: [
        'Ketuk ikon Bagikan (kotak dengan panah ke atas) di bagian bawah Safari.',
        'Geser ke bawah lalu pilih Tambahkan ke Layar Utama (Add to Home Screen).',
        'Ketuk Tambah di pojok kanan atas. Ikon KasirAkun langsung siap dibuka layar penuh.',
      ],
      showCopyLinkAction: false,
    };
  }

  if (isAndroid) {
    return {
      channel: 'BROWSER_MENU_FALLBACK',
      buttonLabel: 'Download Aplikasi',
      shortLabel: 'Download App',
      canTriggerDirectPrompt: false,
      modalTitle: 'Pasang di HP Android',
      modalSubtitle:
        'Jika jendela instalasi belum muncul otomatis, Anda bisa memasangnya langsung lewat menu Chrome:',
      steps: [
        'Ketuk ikon titik tiga (⋮) di pojok kanan atas browser Chrome.',
        'Pilih Tambahkan ke layar utama atau Instal aplikasi.',
        'Ketuk Instal untuk memasang ikon KasirAkun di layar HP Anda.',
      ],
      showCopyLinkAction: true,
    };
  }

  return {
    channel: 'BROWSER_MENU_FALLBACK',
    buttonLabel: 'Download Aplikasi',
    shortLabel: 'Download App',
    canTriggerDirectPrompt: false,
    modalTitle: 'Pasang Aplikasi di Laptop / PC',
    modalSubtitle:
      'Pasang KasirAkun sebagai aplikasi desktop agar kasir dan laporan terbuka di jendela khusus tanpa bar browser.',
    steps: [
      'Buka KasirAkun langsung di Google Chrome atau Microsoft Edge.',
      'Klik ikon Instal (ikon monitor dengan panah bawah) di ujung kanan kotak alamat URL.',
      'Klik Instal untuk menaruh pintasan KasirAkun di desktop atau taskbar Anda.',
    ],
    showCopyLinkAction: true,
  };
}
