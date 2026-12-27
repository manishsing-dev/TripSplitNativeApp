import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { LeafletMap } from '../components/map/LeafletMap';
import {
  MAP_READY_TIMEOUT_MS,
  parseMapCoordinates,
  TILE_LIFECYCLE_SCRIPT,
} from '../components/map/mapFailure';

let mockWebViewProps: any;
const mockInject = jest.fn();
jest.mock('react-native-webview', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    WebView: ReactMock.forwardRef((props: any, ref: any) => {
      mockWebViewProps = props;
      ReactMock.useImperativeHandle(ref, () => ({
        injectJavaScript: mockInject,
      }));
      return <View testID="webview" />;
    }),
  };
});
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: { border: '#ddd', textPrimary: '#111', accent: '#f70' },
  }),
}));
jest.mock('../components/ui/Typography', () => ({
  Typography: ({ children }: any) => {
    const { Text } = require('react-native');
    return <Text>{children}</Text>;
  },
}));
jest.mock('../components/ui/Card', () => ({
  Card: ({ children }: any) => children,
}));
jest.mock('../components/ui/InteractiveWrapper', () => ({
  InteractiveWrapper: ({ children }: any) => children,
}));
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../utils/haptics', () => ({
  haptics: { light: jest.fn(), medium: jest.fn() },
}));

function layer() {
  const handlers = new Map<string, Function>();
  return {
    on: (name: string, fn: Function) => handlers.set(name, fn),
    emit: (name: string) => handlers.get(name)?.(),
    addTo: jest.fn(),
  };
}
function harness() {
  const street = layer(),
    dark = layer(),
    satellite = layer();
  const map = { removeLayer: jest.fn() };
  const post = jest.fn();
  const window = {} as any;
  const document = { querySelectorAll: () => [], getElementById: () => null };
  // Execute the repo-owned constant WebView script against synthetic Leaflet events only.
  // eslint-disable-next-line no-new-func
  const setupDone = new Function(
    'map',
    'streetLayer',
    'darkLayer',
    'satelliteLayer',
    'postToHost',
    'window',
    'document',
    'isDark',
    'setTimeout',
    'clearTimeout',
    TILE_LIFECYCLE_SCRIPT + '; return markMapSetupDone;',
  )(
    map,
    street,
    dark,
    satellite,
    post,
    window,
    document,
    false,
    setTimeout,
    clearTimeout,
  );
  return { street, dark, satellite, post, window, setupDone };
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.clearAllMocks();
});

it('does not report rendered map from script setup alone; a real tile must load', () => {
  const h = harness();
  h.setupDone();
  expect(h.post).not.toHaveBeenCalled();
  h.street.emit('tileload');
  h.street.emit('load');
  expect(h.post).toHaveBeenCalledWith({ type: 'ready' });
  h.street.emit('load');
  expect(h.post).toHaveBeenCalledTimes(1);
});

it('falls back from failed satellite to streets once and reports failed OSM loads, not ready', () => {
  const h = harness();
  h.setupDone();
  h.window.switchLayer('satellite');
  h.satellite.emit('load');
  expect(h.street.addTo).toHaveBeenCalledTimes(2);
  h.satellite.emit('tileload'); // delayed removed layer must not count
  h.street.emit('load');
  expect(h.post).toHaveBeenCalledWith({ type: 'error', reason: 'tiles' });
  expect(h.post).not.toHaveBeenCalledWith({ type: 'ready' });
});

it('reports a hung tile batch as unavailable rather than loaded', () => {
  const h = harness();
  h.setupDone();
  jest.advanceTimersByTime(10000);
  expect(h.post).toHaveBeenCalledWith({ type: 'error', reason: 'tiles' });
});

it('keeps the map loader until a host readiness handshake, then supports retry and manual coordinates', () => {
  const onReady = jest.fn(),
    onError = jest.fn(),
    onMapPress = jest.fn();
  render(
    <LeafletMap
      interactive
      onMapPress={onMapPress}
      onMapReady={onReady}
      onError={onError}
    />,
  );
  expect(screen.getByText('Loading map...')).toBeTruthy();
  const first = mockWebViewProps.onMessage;
  expect(mockWebViewProps.onLoadEnd).toBeUndefined();
  expect(mockWebViewProps.source.html).toContain('if (!window.L)');
  const inlineScripts = [
    ...mockWebViewProps.source.html.matchAll(/<script>([\s\S]*?)<\/script>/g),
  ];
  expect(inlineScripts).toHaveLength(1);
  // Compile (do not run) the generated fixture HTML script to catch syntax errors.
  // eslint-disable-next-line no-new-func
  expect(() => new Function(inlineScripts[0][1])).not.toThrow();
  expect(onReady).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(MAP_READY_TIMEOUT_MS));
  expect(
    screen.getByText('Map unavailable. Check your connection and retry.'),
  ).toBeTruthy();
  expect(onError).toHaveBeenCalledTimes(1);
  fireEvent.changeText(screen.getByLabelText('Latitude'), '91');
  fireEvent.changeText(screen.getByLabelText('Longitude'), '0');
  fireEvent.press(screen.getByText('Use coordinates'));
  expect(onMapPress).not.toHaveBeenCalled();
  expect(screen.getByText('Enter valid latitude and longitude.')).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Latitude'), '0');
  fireEvent.press(screen.getByText('Use coordinates'));
  expect(onMapPress).toHaveBeenCalledWith({ latitude: 0, longitude: 0 });
  fireEvent.press(screen.getByText('Retry'));
  expect(screen.getByText('Loading map...')).toBeTruthy();
  act(() =>
    first({ nativeEvent: { data: JSON.stringify({ type: 'ready' }) } }),
  );
  expect(onReady).not.toHaveBeenCalled();
  act(() =>
    mockWebViewProps.onMessage({
      nativeEvent: { data: JSON.stringify({ type: 'ready' }) },
    }),
  );
  expect(onReady).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Loading map...')).toBeNull();
});

it('refuses blank, malformed, nonfinite or out-of-range coordinates', () => {
  for (const [lat, lng] of [
    ['', '0'],
    ['0', ''],
    ['NaN', '0'],
    ['0', 'Infinity'],
    ['1x', '0'],
    ['-91', '0'],
    ['0', '181'],
  ])
    expect(parseMapCoordinates(lat, lng)).toBeNull();
  expect(parseMapCoordinates('-90', '180')).toEqual({
    latitude: -90,
    longitude: 180,
  });
});

it('marker-only changes inject the latest markers without reloading the source or reporting false readiness', () => {
  const onReady = jest.fn();
  const view = render(<LeafletMap onMapReady={onReady} markers={[]} />);
  const firstHtml = mockWebViewProps.source.html;
  act(() =>
    mockWebViewProps.onMessage({
      nativeEvent: { data: JSON.stringify({ type: 'ready' }) },
    }),
  );
  view.rerender(
    <LeafletMap
      onMapReady={onReady}
      markers={[{ id: 'm', latitude: 0, longitude: 0 }]}
    />,
  );
  expect(mockWebViewProps.source.html).toBe(firstHtml);
  expect(mockInject).toHaveBeenCalledWith(expect.stringContaining('"id":"m"'));
  expect(onReady).toHaveBeenCalledTimes(1);
});
