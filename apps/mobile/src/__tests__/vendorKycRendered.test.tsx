import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { KycVerificationModal } from '../app/(app)/vendor/business/components/KycVerificationModal';
import { bindSyncAccount } from '../db/sessionEpoch';
import { localVendorApi } from '../services/api/local/vendor.api';
import * as ImagePicker from 'expo-image-picker';

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../utils/dialog', () => ({ appAlert: jest.fn() }));
jest.mock('../utils/haptics', () => ({
  haptics: { success: jest.fn(), selection: jest.fn() },
}));
jest.mock('../utils/toast', () => ({ showToast: { success: jest.fn() } }));
jest.mock('../stores/region.store', () => {
  const useRegionStore = (selector: any) => selector({ regionCode: 'IN' });
  useRegionStore.getState = () => ({ regionCode: 'IN' });
  return { useRegionStore };
});
jest.mock('../hooks/useLocal', () => ({
  useMasterBootstrap: () => ({
    kycDocTypesForRegion: [
      { key: 'trade_license', label: 'Trade license', sortOrder: 1 },
    ],
    blueprintsBySlug: {},
    getOptionById: () => undefined,
    resolveLabel: (_a: any, _b: any, label: string) => label,
    regionCode: 'IN',
    version: 'synthetic-v1',
    isPlaceholderData: false,
    refetch: jest.fn(),
  }),
}));
jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ children, footer }: any) => (
    <>
      {children}
      {footer}
    </>
  ),
}));
jest.mock('../components/ui/Button', () => ({
  Button: ({ title, disabled, loading, onPress }: any) => {
    const { Pressable, Text } = require('react-native');
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        disabled={disabled || loading}
        accessibilityState={{ disabled: disabled || loading }}
        onPress={onPress}
      >
        <Text>{title}</Text>
      </Pressable>
    );
  },
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  MediaTypeOptions: { Images: 'Images' },
}));
jest.mock('../services/api/local/vendor.api', () => ({
  localVendorApi: { uploadKycDocumentFile: jest.fn() },
}));
const id = 'synthetic-biz';
const token = 'opaque.fixture.receipt';
const publicId = `${id}/kyc_${id}_trade_license_1234_a1b2.jpg`;
const uploaded = {
  success: true,
  data: {
    documentType: 'trade_license',
    documentUrl: `private-kyc://${publicId}`,
    uploadReceipt: token,
    metadataJson: {
      provider: 'local_private',
      publicId,
      mimeType: 'image/jpeg',
      isPrivate: true,
      fileSizeBytes: 12,
      uploadReceipt: token,
    },
  },
};
const upload = jest.mocked(localVendorApi.uploadKycDocumentFile);
const pick = jest.mocked(ImagePicker.launchImageLibraryAsync);
beforeEach(() => {
  bindSyncAccount('synthetic-account', true);
  upload.mockReset();
  pick.mockReset();
  pick.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///synthetic.jpg' }],
  } as any);
});

it('only private upload, no raw URL, no invented date, exact receipt submitted', async () => {
  upload.mockResolvedValue(uploaded as any);
  const submit = jest.fn(async () => 'confirmed' as const);
  const screen = render(
    <KycVerificationModal
      visible
      businessId={id}
      category="hotel"
      onClose={jest.fn()}
      onSubmit={submit}
    />,
  );
  expect(
    screen.queryByPlaceholderText('https://... or tap Upload Photo'),
  ).toBeNull();
  expect(
    screen.getByLabelText('Upload private document').props.accessibilityState
      ?.disabled,
  ).toBe(true);
  fireEvent.press(screen.getByText('Trade license'));
  fireEvent.press(screen.getByLabelText('Upload private document'));
  await waitFor(() =>
    expect(screen.getByText(/Private document attached/)).toBeTruthy(),
  );
  expect(upload).toHaveBeenCalledWith(id, 'file:///synthetic.jpg', {
    documentType: 'trade_license',
    expiresAt: undefined,
  });
  expect(screen.queryByText(uploaded.data.documentUrl)).toBeNull();
  expect(screen.queryByText(token)).toBeNull();
  fireEvent.press(screen.getByLabelText('Submit for Review'));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit).toHaveBeenCalledWith([
    expect.objectContaining({
      uploadReceipt: token,
      documentUrl: uploaded.data.documentUrl,
      metadataJson: expect.objectContaining({
        uploadReceipt: token,
        isPrivate: true,
      }),
    }),
  ]);
});

it('rejects missing business scope, and suppresses a late upload after account change', async () => {
  let resolveUpload!: (value: any) => void;
  upload.mockImplementation(
    () =>
      new Promise(resolve => {
        resolveUpload = resolve;
      }),
  );
  const submit = jest.fn(async () => 'confirmed' as const);
  const screen = render(
    <KycVerificationModal
      visible
      category="hotel"
      onClose={jest.fn()}
      onSubmit={submit}
    />,
  );
  fireEvent.press(screen.getByText('Trade license'));
  fireEvent.press(screen.getByLabelText('Upload private document'));
  expect(pick).not.toHaveBeenCalled();
  screen.rerender(
    <KycVerificationModal
      visible
      businessId={id}
      category="hotel"
      onClose={jest.fn()}
      onSubmit={submit}
    />,
  );
  fireEvent.press(screen.getByText('Trade license'));
  fireEvent.press(screen.getByLabelText('Upload private document'));
  await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
  act(() => bindSyncAccount('new-account', true));
  await act(async () => resolveUpload(uploaded));
  expect(screen.queryByText(/Private document attached/)).toBeNull();
  expect(submit).not.toHaveBeenCalled();
  expect(
    screen.getByLabelText('Submit for Review').props.accessibilityState
      .disabled,
  ).toBe(true);
});
