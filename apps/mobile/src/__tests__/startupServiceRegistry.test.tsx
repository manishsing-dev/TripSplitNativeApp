import React from 'react';
import { render, act } from '@testing-library/react-native';
import { ServiceRegistry } from '../app/bootstrap/ServiceRegistry';
let resolveFlags: () => void;
const mockRefresh = jest.fn(
  () =>
    new Promise<void>(resolve => {
      resolveFlags = resolve;
    }),
);
const mockService = {
  refreshFlags: mockRefresh,
  isEnabled: () => false,
  getVariant: () => null,
};
jest.mock('../app/bootstrap/ProviderComposer', () => ({
  ProviderComposer: () => {
    const ReactMock = require('react');
    const { Text: NativeText } = require('react-native');
    const {
      FeatureFlagProvider: Flags,
      useFeatureFlags: useFlags,
    } = require('../core/feature-flags/FeatureFlagProvider');
    const Shell = () =>
      ReactMock.createElement(
        NativeText,
        null,
        useFlags().isReady ? 'Shell flags ready' : 'Shell safe defaults',
      );
    return ReactMock.createElement(
      Flags,
      { service: mockService },
      ReactMock.createElement(Shell),
    );
  },
}));

it('WAK-21 native shell mounts with safe flag defaults while optional config request is unresolved', async () => {
  const screen = render(<ServiceRegistry />);
  expect(screen.getByText('Shell safe defaults')).toBeTruthy();
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  await act(async () => resolveFlags());
  expect(screen.getByText('Shell flags ready')).toBeTruthy();
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});
