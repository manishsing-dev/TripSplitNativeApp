import { Platform } from 'react-native';
import {
  createRuntimeConfig,
  readNativeEnvConfig,
} from '../core/config/runtimeConfig';
import {
  APP_NAME,
  APP_SHORT_NAME,
  APP_TAGLINE,
  APP_DESCRIPTION,
  COMPANY_NAME,
  SUPPORT_EMAIL,
  SITE_URL,
} from './branding';

const nativeEnv = readNativeEnvConfig();

export const config = {
  // App Branding & Identity (driven by .env)
  APP_NAME,
  APP_SHORT_NAME,
  APP_TAGLINE,
  APP_DESCRIPTION,
  COMPANY_NAME,
  SUPPORT_EMAIL,
  APP_VERSION: '1.0.0',
  get ENVIRONMENT() {
    return createRuntimeConfig().environment;
  },
  get IS_DEV() {
    return createRuntimeConfig().environment === 'development';
  },
  SITE_URL,

  // API
  get API_URL() {
    return createRuntimeConfig().apiBaseUrl;
  },
  API_TIMEOUT: parseInt(
    process.env.EXPO_PUBLIC_API_TIMEOUT || nativeEnv.API_TIMEOUT || '45000',
    10,
  ),

  // Firebase
  FIREBASE: {
    apiKey:
      process.env.EXPO_PUBLIC_FIREBASE_API_KEY ||
      'AIzaSyBlzEYaMWVGTudnfOgJ37JFD2ENPGl8OSo',
    authDomain:
      process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ||
      'wareku-9e073.firebaseapp.com',
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'wareku-9e073',
    storageBucket:
      process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      'wareku-9e073.firebasestorage.app',
    messagingSenderId:
      process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '160556151707',
    appId:
      Platform.OS === 'android'
        ? process.env.EXPO_PUBLIC_FIREBASE_ANDROID_APP_ID ||
          '1:160556151707:android:99786ab854eb5ae559a73e'
        : process.env.EXPO_PUBLIC_FIREBASE_APP_ID ||
          '1:160556151707:web:5fc3f4f6db8cab3759a73e',
  },

  // Google Sign-In
  GOOGLE_WEB_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    '160556151707-fec35bma6jit6l91d6r3k7fimsuoer39.apps.googleusercontent.com',
  GOOGLE_ANDROID_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    '160556151707-ro50osb8ub31mi2m5fi24rf42prmc6ti.apps.googleusercontent.com',
  GOOGLE_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    '160556151707-fec35bma6jit6l91d6r3k7fimsuoer39.apps.googleusercontent.com',

  // Pagination
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,

  // Cache
  CACHE_TTL: {
    USER_PROFILE: 3600,
    TRIPS_LIST: 300,
    EXPENSES_LIST: 120,
    SETTLEMENTS: 600,
  },

  // Upload
  UPLOAD: {
    MAX_IMAGE_SIZE: 10 * 1024 * 1024, // 10MB
    ALLOWED_IMAGE_TYPES: [
      'image/jpeg',
      'image/png',
      'image/heic',
      'image/webp',
    ],
  },
} as const;

export default config;
