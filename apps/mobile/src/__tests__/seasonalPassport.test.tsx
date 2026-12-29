import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SeasonalTravelPassport } from '../components/trips/detail/SeasonalTravelPassport';
import {
  allowsSeasonalPassport,
  seasonalPassportEdition,
  resolvePassportPreset,
} from '../components/trips/detail/passportModel';
import { bindSyncAccount } from '../db/sessionEpoch';

const now = Date.now();
const config = (overrides: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    theme: {
      presetKey: 'christmas',
      targetSurface: 'dashboard',
      startsAt: new Date(now - 60000).toISOString(),
      endsAt: new Date(now + 600000).toISOString(),
      ...overrides,
    },
  },
});
const prefs = (appearance: Record<string, unknown> = {}) => ({
  success: true,
  data: { preferences: { appearance } },
});
const mockGet = jest.fn();
const mockStorage = new Map<string, boolean>();
let mockOwner = 'owner';
jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock('../utils/storage', () => ({
  storage: {
    getBoolean: (key: string) => mockStorage.get(key),
    setBoolean: (key: string, value: boolean) => mockStorage.set(key, value),
  },
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { _id: mockOwner }, isAuthenticated: true }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
const trip = {
  id: 'synthetic',
  title: 'Private route',
  stops: ['Goa'],
  completed: true,
};
const clients: QueryClient[] = [];
function view() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <SeasonalTravelPassport trip={trip} isDark={false} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  mockOwner = 'owner';
  bindSyncAccount(mockOwner, true);
  mockStorage.clear();
  mockGet
    .mockReset()
    .mockImplementation((url: string) =>
      Promise.resolve(url.includes('/preferences') ? prefs() : config()),
    );
});
afterEach(() => {
  clients.splice(0).forEach(client => client.clear());
});

it('matches only an eligible dashboard Christmas preset, including nullable server window endpoints', () => {
  expect(seasonalPassportEdition(config(), now)).toBe('christmas');
  expect(
    seasonalPassportEdition(
      config({ targetSurface: 'both', startsAt: null, endsAt: null }),
      now,
    ),
  ).toBe('christmas');
  for (const theme of [
    { targetSurface: 'landing' },
    { presetKey: 'unknown' },
    { presetKey: 'default' },
    { status: 'draft' },
    { startsAt: new Date(now + 1).toISOString() },
    { endsAt: new Date(now).toISOString() },
    { startsAt: 'invalid' },
    { endsAt: undefined },
  ]) {
    expect(seasonalPassportEdition(config(theme), now)).toBe('explorer');
  }
  expect(
    seasonalPassportEdition({ success: false, data: config().data }, now),
  ).toBe('explorer');
  expect(
    allowsSeasonalPassport(prefs({ seasonalThemesEnabled: 'false' })),
  ).toBe(false);
  expect(allowsSeasonalPassport(prefs({ seasonalThemesEnabled: false }))).toBe(
    false,
  );
  expect(
    allowsSeasonalPassport(
      prefs({ backgroundType: 'video', backgroundVideo: 'custom' }),
    ),
  ).toBe(false);
  expect(allowsSeasonalPassport({ success: true, data: {} })).toBe(false);
  expect(resolvePassportPreset(false, 'christmas').cover).not.toBe(
    resolvePassportPreset(false).cover,
  );
  expect(resolvePassportPreset(true, 'christmas').paper).not.toBe(
    resolvePassportPreset(false, 'christmas').paper,
  );
});
it('shows default immediately, applies the schedule to cover, stamp and postcard, and remembers device opt out', async () => {
  const s = view();
  expect(s.getByText('EXPLORER EDITION')).toBeTruthy();
  await waitFor(() => expect(s.getByText('WINTER EDITION')).toBeTruthy());
  fireEvent.press(s.getByRole('button', { name: 'Open passport' }));
  expect(s.getByText('ROUTE RECORD')).toBeTruthy();
  fireEvent.press(s.getByRole('button', { name: 'Next' }));
  expect(s.getByText('WINTER')).toBeTruthy();
  fireEvent.press(s.getByRole('button', { name: 'Next' }));
  fireEvent.press(s.getByRole('button', { name: 'Next' }));
  expect(s.getByText('WINTER POSTCARD')).toBeTruthy();
  fireEvent.press(
    s.getByRole('button', { name: 'Use explorer edition on this device' }),
  );
  expect(s.queryByText('WINTER POSTCARD')).toBeNull();
  fireEvent.press(s.getByRole('button', { name: 'Next' }));
  fireEvent.press(s.getByRole('button', { name: 'Close' }));
  expect(s.getByText('EXPLORER EDITION')).toBeTruthy();
  s.unmount();
  const reopened = view();
  expect(reopened.getByText('EXPLORER EDITION')).toBeTruthy();
  expect(mockGet).toHaveBeenCalledTimes(2);
  fireEvent.press(
    reopened.getByRole('button', {
      name: 'Allow seasonal editions on this device',
    }),
  );
  await waitFor(() =>
    expect(reopened.getByText('WINTER EDITION')).toBeTruthy(),
  );
});
it('does not fetch the theme when account preferences opt out', async () => {
  mockGet.mockResolvedValue(prefs({ seasonalThemesEnabled: false }));
  const s = view();
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  expect(s.getByText('EXPLORER EDITION')).toBeTruthy();
});
it('returns default for failed config and discards late data after an account switch', async () => {
  let resolveOld!: (v: unknown) => void;
  mockGet.mockImplementation((url: string) =>
    url.includes('/preferences')
      ? Promise.resolve(prefs())
      : new Promise(r => {
          resolveOld = r;
        }),
  );
  const s = view();
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
  mockGet.mockRejectedValue(new Error('offline'));
  await act(async () => {
    mockOwner = 'other';
    bindSyncAccount(mockOwner, true);
    resolveOld(config());
  });
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(3));
  expect(s.getByText('EXPLORER EDITION')).toBeTruthy();
  expect(s.queryByText('WINTER EDITION')).toBeNull();
});
