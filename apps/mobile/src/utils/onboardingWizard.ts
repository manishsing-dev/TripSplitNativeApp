import {
  isVendorDraftReceipt,
  type VendorDraftReceipt,
} from './vendorDraftSubmission';
import { MMKVStorage } from './storage';
import { getSyncAccountId, getSessionEpoch } from '../db/sessionEpoch';
import {
  businessProfileFormSchema,
  extractZodFieldErrors,
} from './businessValidation';

export const WIZARD_STEPS = [
  { key: 'type', title: 'Business Type', subtitle: 'Choose your category' },
  { key: 'basic', title: 'Basic Info', subtitle: 'Name, contact & overview' },
  { key: 'location', title: 'Location', subtitle: 'Address & map pin' },
  { key: 'photos', title: 'Photos', subtitle: 'Cover & gallery images' },
  {
    key: 'service',
    title: 'First Service',
    subtitle: 'Initial pricing & unit',
  },
  {
    key: 'review',
    title: 'Review & Save Draft',
    subtitle: 'Keep your listing private',
  },
] as const;

export type OnboardingStepKey = (typeof WIZARD_STEPS)[number]['key'];

export const WIZARD_DRAFT_STORAGE_KEY = 'vendor_business_onboarding_draft_v1';

export type WizardDraftScope = { owner: string; region: string; epoch: number };
export function captureWizardDraftScope(
  region: string,
): WizardDraftScope | null {
  const owner = getSyncAccountId();
  return owner && /^(IN|US|EU|SEA)$/.test(region)
    ? { owner, region, epoch: getSessionEpoch() }
    : null;
}
export function currentWizardDraftScope(
  scope: WizardDraftScope | null,
  region: string,
): scope is WizardDraftScope {
  return (
    !!scope &&
    scope.owner === getSyncAccountId() &&
    scope.epoch === getSessionEpoch() &&
    scope.region === region
  );
}
function draftKey(scope: WizardDraftScope) {
  return `vendor_business_onboarding_draft_v2:${encodeURIComponent(scope.owner)}:${scope.region}`;
}

function receiptKey(scope: WizardDraftScope) {
  return `${draftKey(scope)}:submission`;
}

/** Use a separate key so delayed form autosave cannot erase write evidence. */
export function readVendorDraftReceipt(
  scope: WizardDraftScope | null,
  region: string,
): VendorDraftReceipt | null {
  if (!currentWizardDraftScope(scope, region)) return { phase: 'creating' };
  try {
    const serialized = MMKVStorage.getString(receiptKey(scope));
    const raw: unknown =
      serialized === undefined ? undefined : JSON.parse(serialized);
    return raw === undefined
      ? null
      : isVendorDraftReceipt(raw)
        ? raw
        : { phase: 'creating' };
  } catch {
    return { phase: 'creating' };
  }
}

export function persistVendorDraftReceipt(
  scope: WizardDraftScope | null,
  region: string,
  receipt: VendorDraftReceipt | null,
): boolean {
  if (!currentWizardDraftScope(scope, region)) return false;
  try {
    if (receipt === null) MMKVStorage.deleteItem(receiptKey(scope));
    else MMKVStorage.setObject(receiptKey(scope), receipt);
    return (
      JSON.stringify(readVendorDraftReceipt(scope, region)) ===
      JSON.stringify(receipt)
    );
  } catch {
    return false;
  }
}

export interface WizardDraftService {
  id: string;
  serviceName: string;
  serviceType: string;
  category?: string;
  price: string;
  currency?: string;
  priceMinor?: number;
  priceUnit: string;
  description: string;
  attributes?: Record<string, any>;
}

export interface OnboardingWizardDraft {
  stepIndex: number;
  category: string | null;
  subcategory: string;
  businessName: string;
  description: string;
  phone: string;
  whatsapp: string;
  email: string;
  websiteUrl: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  googleMapsUrl: string;
  latitude: string;
  longitude: string;
  coverPhotoUrl: string;
  galleryUrls: string[];
  initialServices: WizardDraftService[];
  updatedAt: string;
}

export function createEmptyOnboardingDraft(
  defaults?: Partial<OnboardingWizardDraft>,
): OnboardingWizardDraft {
  return {
    stepIndex: 0,
    category: null,
    subcategory: '',
    businessName: '',
    description: '',
    phone: '',
    whatsapp: '',
    email: '',
    websiteUrl: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    postalCode: '',
    googleMapsUrl: '',
    latitude: '',
    longitude: '',
    coverPhotoUrl: '',
    galleryUrls: [],
    initialServices: [],
    updatedAt: new Date().toISOString(),
    ...defaults,
  };
}

export function saveOnboardingWizardDraft(
  draft: OnboardingWizardDraft,
  scope: WizardDraftScope | null,
  region: string,
): void {
  if (!currentWizardDraftScope(scope, region)) return;
  try {
    MMKVStorage.setObject(draftKey(scope), {
      ...draft,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal persistence failure
  }
}

export function loadOnboardingWizardDraft(
  scope: WizardDraftScope | null,
  region: string,
): OnboardingWizardDraft | null {
  if (!currentWizardDraftScope(scope, region)) return null;
  try {
    const raw = MMKVStorage.getObject<OnboardingWizardDraft>(draftKey(scope));
    if (!raw || typeof raw !== 'object') return null;
    return createEmptyOnboardingDraft(raw);
  } catch {
    return null;
  }
}

export function clearOnboardingWizardDraft(
  scope: WizardDraftScope | null,
  region: string,
): void {
  if (!currentWizardDraftScope(scope, region)) return;
  try {
    MMKVStorage.deleteItem(draftKey(scope));
  } catch {
    // Ignore cleanup errors
  }
}

export function validateWizardStep(
  stepIndex: number,
  draft: OnboardingWizardDraft,
): { valid: boolean; errors: Record<string, string> } {
  if (stepIndex === 0) {
    if (!draft.category || !draft.category.trim()) {
      return {
        valid: false,
        errors: { category: 'Please select a business category to continue' },
      };
    }
    return { valid: true, errors: {} };
  }

  if (stepIndex === 1) {
    const step2Schema = businessProfileFormSchema.pick({
      businessName: true,
      description: true,
      phone: true,
      whatsapp: true,
      email: true,
      websiteUrl: true,
    });
    const parsed = step2Schema.safeParse({
      businessName: draft.businessName,
      description: draft.description || undefined,
      phone: draft.phone,
      whatsapp: draft.whatsapp || undefined,
      email: draft.email,
      websiteUrl: draft.websiteUrl || undefined,
    });
    if (!parsed.success) {
      return { valid: false, errors: extractZodFieldErrors(parsed) };
    }
    return { valid: true, errors: {} };
  }

  if (stepIndex === 2) {
    const step3Schema = businessProfileFormSchema.pick({
      address: true,
      city: true,
      state: true,
      country: true,
      postalCode: true,
      googleMapsUrl: true,
      latitude: true,
      longitude: true,
    });
    const parsed = step3Schema.safeParse({
      address: draft.address || undefined,
      city: draft.city,
      state: draft.state || undefined,
      country: draft.country || undefined,
      postalCode: draft.postalCode || undefined,
      googleMapsUrl: draft.googleMapsUrl || undefined,
      latitude: draft.latitude || undefined,
      longitude: draft.longitude || undefined,
    });
    if (!parsed.success) {
      return { valid: false, errors: extractZodFieldErrors(parsed) };
    }
    return { valid: true, errors: {} };
  }

  if (stepIndex === 3 || stepIndex === 4) {
    return { valid: true, errors: {} };
  }

  // Final Review & Submit step validates full profile form
  const fullParsed = businessProfileFormSchema.safeParse({
    businessName: draft.businessName,
    category: draft.category || '',
    description: draft.description || undefined,
    phone: draft.phone,
    whatsapp: draft.whatsapp || undefined,
    email: draft.email,
    websiteUrl: draft.websiteUrl || undefined,
    googleMapsUrl: draft.googleMapsUrl || undefined,
    address: draft.address || undefined,
    city: draft.city,
    state: draft.state || undefined,
    country: draft.country || undefined,
    postalCode: draft.postalCode || undefined,
    latitude: draft.latitude || undefined,
    longitude: draft.longitude || undefined,
  });

  if (!fullParsed.success) {
    return { valid: false, errors: extractZodFieldErrors(fullParsed) };
  }
  return { valid: true, errors: {} };
}
