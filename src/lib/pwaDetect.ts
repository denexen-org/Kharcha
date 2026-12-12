export type IosBrowserContext =
  | 'not-ios'
  | 'ios-standalone'
  | 'ios-safari'
  | 'ios-other-browser'
  | 'ios-in-app';

export type InstallPromptMode =
  | 'none'
  | 'native'
  | 'ios-safari-hint'
  | 'ios-open-in-safari';

export interface DetectEnvInput {
  userAgent: string;
  maxTouchPoints?: number;
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
}

const IOS_IN_APP_RE =
  /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|Snapchat|Twitter|GSA\/|LinkedInApp|Pinterest|Telegram|Slack|Discord|; wv\)/i;

const IOS_OTHER_BROWSER_RE =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|YaBrowser|Focus|Brave/i;

export function isStandaloneDisplayMode(env: DetectEnvInput): boolean {
  return Boolean(env.displayModeStandalone || env.navigatorStandalone);
}

export function isIosDevice(env: DetectEnvInput): boolean {
  const ua = env.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return true;
  }
  // iPadOS 13+ in desktop mode identifies as Macintosh with multi-touch.
  if (/Macintosh/i.test(ua) && (env.maxTouchPoints ?? 0) > 1) {
    return true;
  }
  return false;
}

export function detectIosBrowserContext(env: DetectEnvInput): IosBrowserContext {
  if (!isIosDevice(env)) {
    return 'not-ios';
  }
  if (isStandaloneDisplayMode(env)) {
    return 'ios-standalone';
  }

  const ua = env.userAgent || '';
  if (IOS_IN_APP_RE.test(ua)) {
    return 'ios-in-app';
  }
  if (IOS_OTHER_BROWSER_RE.test(ua)) {
    return 'ios-other-browser';
  }
  if (/Safari/i.test(ua) && /AppleWebKit/i.test(ua)) {
    return 'ios-safari';
  }
  return 'ios-in-app';
}

export function isIosStandaloneMode(env: DetectEnvInput): boolean {
  return detectIosBrowserContext(env) === 'ios-standalone';
}

export function getInstallPromptMode(params: {
  isInstalled: boolean;
  canNativeInstall: boolean;
  iosContext: IosBrowserContext;
  hintDismissed: boolean;
}): InstallPromptMode {
  if (params.isInstalled) {
    return 'none';
  }
  if (params.canNativeInstall) {
    return 'native';
  }
  if (params.hintDismissed) {
    return 'none';
  }
  if (params.iosContext === 'ios-safari') {
    return 'ios-safari-hint';
  }
  if (params.iosContext === 'ios-other-browser' || params.iosContext === 'ios-in-app') {
    return 'ios-open-in-safari';
  }
  return 'none';
}

export function readBrowserDetectEnv(): DetectEnvInput {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { userAgent: '' };
  }
  const displayModeStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navigatorStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  return {
    userAgent: navigator.userAgent || '',
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    displayModeStandalone,
    navigatorStandalone,
  };
}
