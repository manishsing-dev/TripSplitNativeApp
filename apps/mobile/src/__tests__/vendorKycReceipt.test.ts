import {
  verifyPrivateKycUpload,
  verifyKycSubmission,
} from '../utils/vendorKycReceipt';
const businessId = 'synthetic-biz';
const documentType = 'trade_license';
const token = 'opaque.synthetic.receipt';
const publicId = 'synthetic-biz/kyc_synthetic-biz_trade_license_1234_a1b2.jpg';
const localResponse = {
  success: true,
  data: {
    documentType,
    documentUrl: `private-kyc://${publicId}`,
    uploadReceipt: token,
    metadataJson: {
      provider: 'local_private',
      publicId,
      mimeType: 'image/jpeg',
      isPrivate: true,
      fileSizeBytes: 12,
      uploadReceipt: token,
      originalName: 'fixture.jpg',
    },
    signedPreviewUrl: 'https://example.invalid/never-retain',
  },
};
it('requires matching opaque server receipt and retains only canonical private metadata', () => {
  const result = verifyPrivateKycUpload(
    localResponse,
    businessId,
    documentType,
  );
  expect(result?.metadataJson).toEqual(localResponse.data.metadataJson);
  expect(result?.documentUrl).toBe(localResponse.data.documentUrl);
  expect(result?.uploadReceipt).toBe(token);
  expect(JSON.stringify(result)).not.toContain('never-retain');
  expect(
    verifyPrivateKycUpload(localResponse, 'different-biz', documentType),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(localResponse, businessId, 'passport'),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(
      {
        ...localResponse,
        data: { ...localResponse.data, uploadReceipt: 'changed' },
      },
      businessId,
      documentType,
    ),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(
      {
        ...localResponse,
        data: { ...localResponse.data, uploadReceipt: undefined },
      },
      businessId,
      documentType,
    ),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(
      {
        ...localResponse,
        data: {
          ...localResponse.data,
          documentUrl: 'https://public.invalid/document.jpg',
        },
      },
      businessId,
      documentType,
    ),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(
      {
        ...localResponse,
        data: {
          ...localResponse.data,
          metadataJson: {
            ...localResponse.data.metadataJson,
            isPrivate: false,
          },
        },
      },
      businessId,
      documentType,
    ),
  ).toBeNull();
});
it('accepts exact authenticated cloud receipt but rejects public or signed-preview URLs and mismatched expiry', () => {
  const id = `wakeru/kyc/${businessId}/kyc_${businessId}_${documentType}_1234`;
  const metadataJson = {
    ...localResponse.data.metadataJson,
    provider: 'cloudinary',
    publicId: id,
  };
  const authenticated = `https://res.cloudinary.com/demo/image/authenticated/v1/${id}.jpg`;
  const receipt = {
    success: true,
    data: {
      ...localResponse.data,
      metadataJson,
      documentUrl: authenticated,
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
  };
  expect(
    verifyPrivateKycUpload(
      receipt,
      businessId,
      documentType,
      '2099-01-01T00:00:00Z',
    ),
  ).not.toBeNull();
  expect(verifyPrivateKycUpload(receipt, businessId, documentType)).toBeNull();
  expect(
    verifyPrivateKycUpload(
      receipt,
      businessId,
      documentType,
      '2099-01-02T00:00:00Z',
    ),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(
      {
        ...receipt,
        data: {
          ...receipt.data,
          documentUrl: authenticated.replace('/authenticated/', '/upload/'),
        },
      },
      businessId,
      documentType,
      '2099-01-01T00:00:00Z',
    ),
  ).toBeNull();
  expect(
    verifyPrivateKycUpload(
      {
        ...receipt,
        data: {
          ...receipt.data,
          documentUrl: authenticated + '?token=fixture',
        },
      },
      businessId,
      documentType,
      '2099-01-01T00:00:00Z',
    ),
  ).toBeNull();
});
it('accepts only exact current business and reviewed document count', () => {
  const response = {
    success: true,
    data: {
      businessId,
      verificationId: 'test-verification',
      status: 'under_review',
      documentsCount: 1,
    },
  };
  expect(verifyKycSubmission(response, businessId, 1)).toBe(true);
  expect(verifyKycSubmission(response, 'other', 1)).toBe(false);
  expect(verifyKycSubmission(response, businessId, 2)).toBe(false);
  expect(verifyKycSubmission({ success: true, data: {} }, businessId, 1)).toBe(
    false,
  );
});
