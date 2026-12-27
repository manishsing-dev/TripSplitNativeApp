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
import App from './App.tsx';
import { name as appName } from './app.json';

if (typeof __DEV__ !== 'undefined' && __DEV__) {
  try {
    LogBox.ignoreLogs(['Require cycle:']);
  } catch {}
}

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

// Optional background push setup must not import services or contact an API
// from an invalid build, or prevent the recoverable app root from registering.
try {
  require('./src/core/config/runtimeConfig').createRuntimeConfig();
  require('./src/services/notifications/PushService').PushNotificationService.setupBackgroundHandlers();
} catch {
  if (typeof __DEV__ !== 'undefined' && __DEV__)
    console.warn('Background push setup unavailable; startup can continue.');
}
