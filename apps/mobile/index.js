/**
 * @format
 */

if (typeof global.setImmediate === 'undefined') {
  global.setImmediate = (fn, ...args) => setTimeout(fn, 0, ...args);
  global.clearImmediate = id => clearTimeout(id);
}

if (typeof global.window === 'undefined') {
  global.window = global;
}
if (typeof global.window.addEventListener === 'undefined') {
  global.window.addEventListener = () => {};
}
if (typeof global.window.removeEventListener === 'undefined') {
  global.window.removeEventListener = () => {};
}

import { AppRegistry, LogBox } from 'react-native';
import { PushNotificationService } from './src/services/notifications/PushService';
import App from './App.tsx';
import { name as appName } from './app.json';

if (typeof __DEV__ !== 'undefined' && __DEV__) {
  try {
    LogBox.ignoreLogs(['Require cycle:']);
  } catch {}
}

// Register background and quit-state FCM + Notifee handlers before app boot
PushNotificationService.setupBackgroundHandlers();

if (typeof __DEV__ !== 'undefined' && __DEV__) {
  console.log(
    '>>> [BOOT] Raw App import:',
    App,
    'keys:',
    Object.keys(App || {}),
  );
}
const Root =
  typeof App === 'function'
    ? App
    : App?.default && typeof App.default === 'function'
      ? App.default
      : App?.App && typeof App.App === 'function'
        ? App.App
        : App;
AppRegistry.registerComponent(appName, () => {
  console.log(
    '>>> [BOOT] AppRegistry providing Root component, typeof:',
    typeof Root,
    'isFunction:',
    typeof Root === 'function',
  );
  return Root;
});
