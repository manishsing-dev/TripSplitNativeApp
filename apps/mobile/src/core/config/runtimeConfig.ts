import { NativeModules, Platform } from 'react-native';

export type AppEnvironment = 'development' | 'staging' | 'production';
export type RuntimeConfig = Readonly<{
  apiBaseUrl: string;
  environment: AppEnvironment;
}>;

const LOCAL_API_URL = 'http://localhost:8000/api/v1';
const PRODUCTION_API_URL = 'https://wakeru.onrender.com/api/v1';
const PRODUCTION_HOSTS = new Set([
  'wakeru.onrender.com',
  'wakeru.net',
  'www.wakeru.net',
  'api.wakeru.net',
  'tripsplit.wakeru.net',
  'wakeru.com',
  'www.wakeru.com',
  'api.wakeru.com',
]);

export function readNativeEnvConfig(): Record<string, string | undefined> {
  try {
    const mod = require('react-native-config');
    return mod?.default || mod || {};
  } catch {
    return {};
  }
}

function configurationError(message: string): Error {
  // Never include a provided URL, credentials, or other raw environment values.
  return Object.assign(new Error(message), {
    code: 'INVALID_APP_CONFIGURATION',
  });
}

function environmentName(value: string): AppEnvironment {
  const name = value.trim().toLowerCase();
  if (name === 'development' || name === 'dev') return 'development';
  if (['staging', 'stage', 'qa', 'preview', 'test'].includes(name))
    return 'staging';
  if (name === 'production' || name === 'prod') return 'production';
  throw configurationError('Unknown application environment.');
}

/** Validate the exact API origin/path without relying on platform URL polyfills
 * whose hostname/userinfo support differs across native runtimes. */
function parseEndpoint(value: string) {
  const match =
    /^(https?):\/\/([a-z0-9.-]+|\[::1\])(?::([0-9]{1,5}))?\/api\/v1\/?$/i.exec(
      value.trim(),
    );
  if (!match)
    throw configurationError('API endpoint must be an absolute API v1 URL.');
  const scheme = match[1].toLowerCase();
  const hostname = match[2].toLowerCase();
  const port = match[3] ? Number(match[3]) : null;
  if (
    hostname !== '[::1]' &&
    hostname
      .split('.')
      .some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))
  )
    throw configurationError('Invalid API endpoint host.');
  if (port !== null && (port < 1 || port > 65535))
    throw configurationError('Invalid API endpoint port.');
  const ip = hostname.split('.');
  const isIpv4 = ip.length === 4 && ip.every(part => /^\d+$/.test(part));
  if (
    ip.length === 4 &&
    ip.every(part => /^\d+$/.test(part)) &&
    ip.some(
      part => Number(part) > 255 || (part.length > 1 && part.startsWith('0')),
    )
  )
    throw configurationError('Invalid API endpoint host.');
  const local =
    hostname === 'localhost' ||
    hostname === '[::1]' ||
    hostname === '127.0.0.1' ||
    (isIpv4 &&
      (ip[0] === '10' ||
        (ip[0] === '192' && ip[1] === '168') ||
        (ip[0] === '172' && Number(ip[1]) >= 16 && Number(ip[1]) <= 31)));
  const normalizedPort =
    port === null ||
    (scheme === 'https' && port === 443) ||
    (scheme === 'http' && port === 80)
      ? ''
      : ':' + port;
  return {
    url: `${scheme}://${hostname}${normalizedPort}/api/v1`,
    scheme,
    hostname,
    local,
  };
}

type ConfigInput = {
  /** Explicit app environment fields, not the JS compiler's NODE_ENV. */
  environments: Array<string | undefined>;
  endpoints: Array<string | undefined>;
  developmentEndpoint?: string;
  isDebugBuild: boolean;
  isPublicWeb?: boolean;
};

export function resolveRuntimeConfig(input: ConfigInput): RuntimeConfig {
  const modes = new Set(
    input.environments
      .filter((v): v is string => v !== undefined)
      .map(environmentName),
  );
  if (modes.size > 1)
    throw configurationError('Conflicting application environments.');
  const environment =
    [...modes][0] ?? (input.isDebugBuild ? 'development' : null);
  if (!environment)
    throw configurationError('Release application environment is missing.');

  const supplied = [...input.endpoints];
  if (environment === 'development' && input.developmentEndpoint !== undefined)
    supplied.push(input.developmentEndpoint);
  const endpoints = new Map(
    supplied
      .filter((v): v is string => v !== undefined)
      .map(value => {
        const endpoint = parseEndpoint(value);
        return [endpoint.url, endpoint];
      }),
  );
  if (endpoints.size > 1)
    throw configurationError('Conflicting API endpoints.');
  let endpoint = [...endpoints.values()][0];
  if (!endpoint) {
    if (
      environment === 'staging' ||
      (input.isPublicWeb && environment !== 'production')
    )
      throw configurationError(
        'A staging API endpoint must be configured explicitly.',
      );
    endpoint = parseEndpoint(
      environment === 'production' ? PRODUCTION_API_URL : LOCAL_API_URL,
    );
  }
  if (environment !== 'production' && PRODUCTION_HOSTS.has(endpoint.hostname))
    throw configurationError(
      'Non-production builds cannot use the production API.',
    );
  if (environment !== 'development' || input.isPublicWeb) {
    if (endpoint.scheme !== 'https' || endpoint.local)
      throw configurationError(
        'Release API endpoint must use HTTPS and a non-local host.',
      );
  } else if (endpoint.scheme === 'http' && !endpoint.local) {
    throw configurationError(
      'HTTP API endpoints are allowed only for local development.',
    );
  }
  return { apiBaseUrl: endpoint.url, environment };
}

export function createRuntimeConfig(): RuntimeConfig {
  const native = readNativeEnvConfig();
  const runtime = NativeModules.TripSplitConfiguration as
    { apiBaseUrl?: string } | undefined;
  const env = typeof process === 'undefined' ? {} : process.env;
  const webHostname =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location?.hostname
      : undefined;
  return resolveRuntimeConfig({
    environments: [
      native.ENVIRONMENT,
      native.EXPO_PUBLIC_ENVIRONMENT,
      native.APP_ENV,
      native.EXPO_PUBLIC_APP_ENV,
      env.ENVIRONMENT,
      env.APP_ENV,
      env.EXPO_PUBLIC_ENVIRONMENT,
      env.EXPO_PUBLIC_APP_ENV,
    ],
    endpoints: [
      runtime?.apiBaseUrl,
      native.API_URL,
      native.EXPO_PUBLIC_API_URL,
      env.API_URL,
      env.EXPO_PUBLIC_API_URL,
    ],
    developmentEndpoint: env.EXPO_PUBLIC_API_URL_DEV,
    isDebugBuild: typeof __DEV__ !== 'undefined' && __DEV__,
    isPublicWeb: Boolean(
      webHostname && webHostname !== 'localhost' && webHostname !== '127.0.0.1',
    ),
  });
}
