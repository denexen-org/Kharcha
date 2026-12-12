import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectIosBrowserContext,
  getInstallPromptMode,
  isIosDevice,
  isIosStandaloneMode,
  isStandaloneDisplayMode,
} from './pwaDetect';

const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IOS_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1';
const IOS_INSTAGRAM_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 Instagram 330.0.0.23.92';
const IOS_WKWEBVIEW_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';

test('detects standalone mode via display-mode or navigator.standalone', () => {
  assert.equal(isStandaloneDisplayMode({ userAgent: IOS_SAFARI_UA }), false);
  assert.equal(
    isStandaloneDisplayMode({ userAgent: IOS_SAFARI_UA, displayModeStandalone: true }),
    true
  );
  assert.equal(
    isStandaloneDisplayMode({ userAgent: IOS_SAFARI_UA, navigatorStandalone: true }),
    true
  );
});

test('detects iPhone, iPad desktop mode, and excludes Android / macOS desktop', () => {
  assert.equal(isIosDevice({ userAgent: IOS_SAFARI_UA }), true);
  assert.equal(isIosDevice({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5 }), true);
  assert.equal(isIosDevice({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 0 }), false);
  assert.equal(isIosDevice({ userAgent: ANDROID_CHROME_UA, maxTouchPoints: 5 }), false);
});

test('classifies iOS Safari, Chrome on iOS, in-app webviews, and standalone', () => {
  assert.equal(detectIosBrowserContext({ userAgent: IOS_SAFARI_UA }), 'ios-safari');
  assert.equal(detectIosBrowserContext({ userAgent: IOS_CHROME_UA }), 'ios-other-browser');
  assert.equal(detectIosBrowserContext({ userAgent: IOS_INSTAGRAM_UA }), 'ios-in-app');
  assert.equal(detectIosBrowserContext({ userAgent: IOS_WKWEBVIEW_UA }), 'ios-in-app');
  assert.equal(
    detectIosBrowserContext({ userAgent: IOS_SAFARI_UA, navigatorStandalone: true }),
    'ios-standalone'
  );
  assert.equal(
    detectIosBrowserContext({ userAgent: IOS_WKWEBVIEW_UA, displayModeStandalone: true }),
    'ios-standalone'
  );
  assert.equal(detectIosBrowserContext({ userAgent: ANDROID_CHROME_UA }), 'not-ios');
  assert.equal(
    isIosStandaloneMode({ userAgent: IOS_SAFARI_UA, navigatorStandalone: true }),
    true
  );
  assert.equal(isIosStandaloneMode({ userAgent: IOS_SAFARI_UA }), false);
});

test('never shows install prompts or hints when installed', () => {
  assert.equal(
    getInstallPromptMode({
      isInstalled: true,
      canNativeInstall: true,
      iosContext: 'not-ios',
      hintDismissed: false,
    }),
    'none'
  );
  assert.equal(
    getInstallPromptMode({
      isInstalled: true,
      canNativeInstall: false,
      iosContext: 'ios-safari',
      hintDismissed: false,
    }),
    'none'
  );
});

test('selects right install prompt mode for Android, iOS Safari, iOS non-Safari, and dismissed state', () => {
  assert.equal(
    getInstallPromptMode({
      isInstalled: false,
      canNativeInstall: true,
      iosContext: 'not-ios',
      hintDismissed: true,
    }),
    'native'
  );
  assert.equal(
    getInstallPromptMode({
      isInstalled: false,
      canNativeInstall: false,
      iosContext: 'ios-safari',
      hintDismissed: false,
    }),
    'ios-safari-hint'
  );
  assert.equal(
    getInstallPromptMode({
      isInstalled: false,
      canNativeInstall: false,
      iosContext: 'ios-safari',
      hintDismissed: true,
    }),
    'none'
  );
  assert.equal(
    getInstallPromptMode({
      isInstalled: false,
      canNativeInstall: false,
      iosContext: 'ios-other-browser',
      hintDismissed: false,
    }),
    'ios-open-in-safari'
  );
  assert.equal(
    getInstallPromptMode({
      isInstalled: false,
      canNativeInstall: false,
      iosContext: 'ios-in-app',
      hintDismissed: false,
    }),
    'ios-open-in-safari'
  );
});
