import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { AppRoot } from '../app/bootstrap/AppRoot';
import {
  createRuntimeConfig,
  resolveRuntimeConfig,
} from '../core/config/runtimeConfig';
import legacyConfig from '../config';
import coreConfig from '../core/config';

const mockNativeConfig: Record<string, string | undefined> =
  require('react-native-config').default;
const mockInitialize = jest.fn();
const mockServices = jest.fn();
let mockProviderFailure = false;

jest.mock('react-native-config', () => ({ default: {} }), {
  virtual: true,
});
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: any) => children,
}));
jest.mock('../core/di', () => ({
  initializeDI: (...args: any[]) => mockInitialize(...args),
}));
jest.mock('../app/bootstrap/ServiceRegistry', () => ({
  ServiceRegistry: () => {
    mockServices();
    if (mockProviderFailure)
      throw new Error('Sensitive fixture password should not appear');
    const ReactMock = require('react');
    const { Text: NativeText } = require('react-native');
    return ReactMock.createElement(NativeText, null, 'Application shell');
  },
}));
jest.mock('../utils/storage', () => ({ storage: { getTokens: jest.fn() } }));
jest.mock('../services/logger/appLogger', () => ({
  appLogger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const envKeys = [
  'ENVIRONMENT',
  'APP_ENV',
  'API_URL',
  'EXPO_PUBLIC_ENVIRONMENT',
  'EXPO_PUBLIC_APP_ENV',
  'EXPO_PUBLIC_API_URL',
  'EXPO_PUBLIC_API_URL_DEV',
];
const saved = new Map(envKeys.map(key => [key, process.env[key]]));
beforeEach(() => {
  jest.clearAllMocks();
  mockInitialize.mockReset();
  Object.keys(mockNativeConfig).forEach(key => delete mockNativeConfig[key]);
  envKeys.forEach(key => delete process.env[key]);
  mockProviderFailure = false;
});
afterEach(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  jest.restoreAllMocks();
});
const resolve = (
  modes: Array<string | undefined>,
  endpoints: Array<string | undefined>,
  debug = false,
) =>
  resolveRuntimeConfig({ environments: modes, endpoints, isDebugBuild: debug });

it('preserves local debug and explicit HTTPS production and staging defaults without mixing environments', () => {
  expect(resolve([], [], true)).toEqual({
    environment: 'development',
    apiBaseUrl: 'http://localhost:8000/api/v1',
  });
  expect(
    resolve(['development'], ['http://10.0.2.2:8080/api/v1'], true).apiBaseUrl,
  ).toBe('http://10.0.2.2:8080/api/v1');
  expect(resolve(['production'], []).environment).toBe('production');
  expect(
    resolve(['production'], ['https://api.example.test/api/v1']).apiBaseUrl,
  ).toBe('https://api.example.test/api/v1');
  expect(
    resolve(['staging'], ['https://staging-fixture.onrender.com/api/v1'], true),
  ).toEqual({
    environment: 'staging',
    apiBaseUrl: 'https://staging-fixture.onrender.com/api/v1',
  });
  expect(
    resolve(
      ['qa', 'staging'],
      [
        'https://staging-fixture.example.test/api/v1/',
        'https://STAGING-FIXTURE.example.test:443/api/v1',
      ],
    ).apiBaseUrl,
  ).toBe('https://staging-fixture.example.test/api/v1');
});
it.each([
  ['missing staging', ['staging'], []],
  ['missing release environment', [], []],
  [
    'conflicting modes',
    ['production', 'staging'],
    ['https://staging-fixture.example.test/api/v1'],
  ],
  [
    'conflicting URLs',
    ['staging'],
    [
      'https://staging-fixture.example.test/api/v1',
      'https://other-fixture.example.test/api/v1',
    ],
  ],
  ['known live origin', ['staging'], ['https://wakeru.onrender.com/api/v1']],
  ['live alias', ['staging'], ['https://api.wakeru.net/api/v1']],
  [
    'live origin with casing',
    ['qa'],
    ['https://WAKERU.ONRENDER.COM:443/api/v1/'],
  ],
  ['invalid HTTP', ['staging'], ['http://staging-fixture.example.test/api/v1']],
  ['invalid URL', ['staging'], ['not-a-url']],
  [
    'invalid port',
    ['staging'],
    ['https://staging-fixture.example.test:99999/api/v1'],
  ],
  [
    'userinfo',
    ['staging'],
    ['https://user:secret@staging-fixture.example.test/api/v1'],
  ],
  ['missing API path', ['staging'], ['https://staging-fixture.example.test']],
  ['local staging', ['staging'], ['https://10.0.2.2/api/v1']],
  [
    'nonlocal HTTP development',
    ['development'],
    ['http://10.example.test/api/v1'],
  ],
] as [string, string[], string[]][])(
  'fails closed for %s',
  (_name, modes, endpoints) => {
    expect(() => resolve(modes, endpoints)).toThrow(
      expect.objectContaining({ code: 'INVALID_APP_CONFIGURATION' }),
    );
  },
);

it('shows configuration failure before constructing DI/providers or making any network call; Retry uses only validated staging configuration', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('must not request');
  });
  mockNativeConfig.ENVIRONMENT = 'staging';
  mockNativeConfig.API_URL = 'https://wakeru.onrender.com/api/v1';
  render(<AppRoot />);
  await waitFor(() =>
    expect(screen.getByText('Configuration error')).toBeTruthy(),
  );
  expect(mockInitialize).not.toHaveBeenCalled();
  expect(mockServices).not.toHaveBeenCalled();
  expect(() => createRuntimeConfig()).toThrow();
  expect(() => legacyConfig.API_URL).toThrow();
  expect(() => coreConfig.API_URL).toThrow();
  expect(fetch).not.toHaveBeenCalled();
  mockNativeConfig.API_URL = 'https://staging-fixture.example.test/api/v1';
  fireEvent.press(screen.getByText('Retry'));
  await waitFor(() =>
    expect(screen.getByText('Application shell')).toBeTruthy(),
  );
  expect(mockInitialize).toHaveBeenCalledWith({
    environment: 'staging',
    apiBaseUrl: 'https://staging-fixture.example.test/api/v1',
  });
  expect(legacyConfig.API_URL).toBe(coreConfig.API_URL);
  expect(fetch).not.toHaveBeenCalled();
});

it('renders a real DI initialization error without providers and recovers when Retry succeeds', async () => {
  mockNativeConfig.ENVIRONMENT = 'development';
  mockInitialize.mockImplementationOnce(() => {
    throw new Error('Sensitive secret');
  });
  render(<AppRoot />);
  await waitFor(() => expect(screen.getByText('Startup error')).toBeTruthy());
  expect(screen.queryByText(/Sensitive secret/)).toBeNull();
  expect(mockServices).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('Retry'));
  await waitFor(() =>
    expect(screen.getByText('Application shell')).toBeTruthy(),
  );
  expect(mockInitialize).toHaveBeenCalledTimes(2);
});

it('provider construction failure renders a provider-independent boundary and Retry remounts', async () => {
  mockNativeConfig.ENVIRONMENT = 'development';
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockProviderFailure = true;
  render(<AppRoot />);
  await waitFor(() =>
    expect(screen.getByText('Unable to start the app')).toBeTruthy(),
  );
  expect(screen.queryByText(/Sensitive fixture/)).toBeNull();
  mockProviderFailure = false;
  fireEvent.press(screen.getByText('Retry'));
  await waitFor(() =>
    expect(screen.getByText('Application shell')).toBeTruthy(),
  );
});

it('actual HTTP client construction cannot proceed under invalid staging config', () => {
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => {
      throw new Error('must not request');
    });
  process.env.ENVIRONMENT = 'staging';
  process.env.API_URL = 'https://wakeru.onrender.com/api/v1';
  expect(() =>
    jest.isolateModules(() => require('../services/api/client')),
  ).toThrow('Non-production builds cannot use the production API.');
  expect(request).not.toHaveBeenCalled();
});
