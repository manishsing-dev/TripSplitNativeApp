export type KycDocumentDraft = {
  documentType: string;
  documentUrl: string;
  expiresAt?: string;
  uploadReceipt: string;
  metadataJson: {
    provider: 'local_private' | 'cloudinary';
    publicId: string;
    mimeType: string;
    fileSizeBytes: number;
    isPrivate: true;
    uploadReceipt: string;
    originalName?: string;
  };
};
export type KycSubmissionResult = 'confirmed' | 'rejected' | 'uncertain';
const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 40);
const types = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/** Defense in depth; the server must still verify the upload receipt and current actor. */
export function verifyPrivateKycUpload(
  response: unknown,
  businessId: string,
  documentType: string,
  requestedExpiry?: string,
): KycDocumentDraft | null {
  const envelope = response as { success?: unknown; data?: any } | null;
  const data = envelope?.data,
    meta = data?.metadataJson;
  const biz = slug(businessId),
    type = documentType.trim().toLowerCase();
  if (
    envelope?.success !== true ||
    !businessId ||
    !type ||
    data?.documentType !== type ||
    typeof data?.documentUrl !== 'string' ||
    !meta ||
    meta.isPrivate !== true ||
    typeof data.uploadReceipt !== 'string' ||
    !data.uploadReceipt ||
    data.uploadReceipt.length > 16384 ||
    /\s/.test(data.uploadReceipt) ||
    meta.uploadReceipt !== data.uploadReceipt ||
    typeof meta.publicId !== 'string' ||
    !types.has(meta.mimeType) ||
    !Number.isSafeInteger(meta.fileSizeBytes) ||
    meta.fileSizeBytes <= 0
  )
    return null;
  if (
    requestedExpiry
      ? !data.expiresAt ||
        Date.parse(data.expiresAt) !== Date.parse(requestedExpiry) ||
        Date.parse(requestedExpiry) <= Date.now()
      : data.expiresAt != null
  )
    return null;
  const id = meta.publicId;
  if (
    id.includes('..') ||
    id.includes('\\') ||
    id.includes('?') ||
    id.includes('#')
  )
    return null;
  if (meta.provider === 'local_private') {
    if (
      !id.startsWith(`${biz}/kyc_${biz}_${slug(type)}_`) ||
      data.documentUrl !== `private-kyc://${id}`
    )
      return null;
  } else if (meta.provider === 'cloudinary') {
    if (!id.startsWith(`wakeru/kyc/${biz}/kyc_${biz}_${slug(type)}_`))
      return null;
    try {
      const url = new URL(data.documentUrl);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !decodeURIComponent(url.pathname).includes('/authenticated/') ||
        !decodeURIComponent(url.pathname).includes(`/${id}`)
      )
        return null;
    } catch {
      return null;
    }
  } else return null;
  return {
    documentType: type,
    documentUrl: data.documentUrl,
    uploadReceipt: data.uploadReceipt,
    ...(requestedExpiry
      ? { expiresAt: new Date(requestedExpiry).toISOString() }
      : {}),
    metadataJson: {
      provider: meta.provider,
      publicId: id,
      mimeType: meta.mimeType,
      fileSizeBytes: meta.fileSizeBytes,
      isPrivate: true,
      uploadReceipt: data.uploadReceipt,
      ...(typeof meta.originalName === 'string'
        ? { originalName: meta.originalName }
        : {}),
    },
  };
}

export function verifyKycSubmission(
  response: unknown,
  businessId: string,
  count: number,
) {
  const root = response as { success?: unknown; data?: any } | null;
  const data = root?.data;
  return (
    root?.success === true &&
    data?.businessId === businessId &&
    typeof data.verificationId === 'string' &&
    Boolean(data.verificationId) &&
    String(data.status).toLowerCase() === 'under_review' &&
    data.documentsCount === count
  );
}
