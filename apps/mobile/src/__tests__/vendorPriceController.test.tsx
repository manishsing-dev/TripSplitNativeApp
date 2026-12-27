import { act, renderHook } from '@testing-library/react-native';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useVendorBusinessController } from '../app/(app)/vendor/business/hooks/useVendorBusinessController';
import type { BusinessService } from '../types/local.types';

const mockCreate = jest.fn(async (_: any) => ({ success: true }));
const mockUpdate = jest.fn(async (_: any) => ({ success: true }));
const mockRefetch = jest.fn(async () => ({
  data: [] as BusinessService[],
  isError: false,
}));
const mockAlert = jest.fn();
jest.mock('../utils/dialog', () => ({
  appAlert: (...args: any[]) => mockAlert(...args),
  showConfirmDialog: jest.fn(),
}));
jest.mock('../stores/region.store', () => {
  const useRegionStore = (selector: any) => selector({ regionCode: 'IN' });
  useRegionStore.getState = () => ({ regionCode: 'IN' });
  return { useRegionStore };
});
jest.mock('../services/api/users.api', () => ({ usersApi: {} }));
jest.mock('../services/api/local/vendor.api', () => ({ localVendorApi: {} }));
jest.mock('expo-image-picker', () => ({}));
jest.mock(
  '../hooks/useLocal',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) => {
          if (key === 'useCreateVendorService')
            return () => ({ mutateAsync: mockCreate });
          if (key === 'useUpdateVendorService')
            return () => ({ mutateAsync: mockUpdate });
          if (key === 'useVendorServices')
            return () => ({ data: [], refetch: mockRefetch });
          return () => ({
            data: undefined,
            refetch: jest.fn(),
            mutateAsync: jest.fn(),
          });
        },
      },
    ),
);

const service = {
  id: 'fixture-service',
  serviceName: 'Test room',
  serviceType: 'room',
  currency: 'KWD',
  basePriceMinor: 12345,
  priceUnit: 'per night',
} as BusinessService;
beforeEach(() => {
  jest.clearAllMocks();
  bindSyncAccount('vendor-test-a');
});
afterEach(() => bindSyncAccount(null));
it('create refuses missing currency, submits exact selected JPY and does not dispatch stale modal', async () => {
  const { result } = renderHook(() =>
    useVendorBusinessController('business-fixture'),
  );
  act(() => {
    result.current.setIsAddServiceModalOpen(true);
    result.current.setServiceName('Test room');
    result.current.setServiceType('room');
    result.current.setServiceUnit('per night');
    result.current.setServicePrice('12345');
  });
  await act(async () => {
    await result.current.handleAddService();
  });
  expect(mockCreate).not.toHaveBeenCalled();
  act(() => result.current.setServiceCurrency('JPY'));
  await act(async () => {
    await result.current.handleAddService();
  });
  expect(mockCreate.mock.calls[0][0].data).toMatchObject({
    currency: 'JPY',
    basePriceMinor: 12345,
    status: 'draft',
    isAvailable: false,
  });
  act(() => {
    result.current.setIsAddServiceModalOpen(true);
    result.current.setServiceName('Old room');
    result.current.setServiceType('room');
    result.current.setServiceUnit('per night');
    result.current.setServicePrice('12.345');
    result.current.setServiceCurrency('KWD');
  });
  bindSyncAccount('vendor-test-b');
  await act(async () => {
    await result.current.handleAddService();
  });
  expect(mockCreate).toHaveBeenCalledTimes(1);
});
it('edits use exact saved denomination; unchanged and unknown price omit money, stale price reviewed before dispatch', async () => {
  const { result } = renderHook(() =>
    useVendorBusinessController('business-fixture'),
  );
  act(() => result.current.handleOpenEditServiceModal(service));
  expect(result.current.editServicePrice).toBe('12.345');
  await act(async () => {
    await result.current.handleUpdateService();
  });
  expect(mockUpdate.mock.calls[0][0].data).not.toHaveProperty('basePriceMinor');
  expect(mockUpdate.mock.calls[0][0].data).not.toHaveProperty('currency');
  act(() =>
    result.current.handleOpenEditServiceModal({ ...service, currency: 'XXX' }),
  );
  await act(async () => {
    await result.current.handleUpdateService();
  });
  expect(mockUpdate.mock.calls[1][0].data).not.toHaveProperty('basePriceMinor');
  act(() => {
    result.current.handleOpenEditServiceModal(service);
    result.current.setEditServicePrice('12.346');
  });
  mockRefetch.mockResolvedValueOnce({
    data: [{ ...service, basePriceMinor: 999 }],
    isError: false,
  });
  await act(async () => {
    await result.current.handleUpdateService();
  });
  expect(mockUpdate).toHaveBeenCalledTimes(2);
  mockRefetch.mockResolvedValueOnce({ data: [service], isError: false });
  await act(async () => {
    await result.current.handleUpdateService();
  });
  expect(mockUpdate.mock.calls[2][0].data).toMatchObject({
    basePriceMinor: 12346,
  });
  expect(mockUpdate.mock.calls[2][0].data).not.toHaveProperty('currency');
});
