import { bindSyncAccount } from '../../src/db/sessionEpoch';
import {
  clearOnboardingWizardDraft,
  captureWizardDraftScope,
  createEmptyOnboardingDraft,
  loadOnboardingWizardDraft,
  saveOnboardingWizardDraft,
  validateWizardStep,
  WIZARD_STEPS,
} from '../../src/utils/onboardingWizard';

jest.mock('../../src/utils/storage', () => {
  const store = new Map<string, string>();
  return {
    MMKVStorage: {
      setObject: jest.fn((key: string, val: unknown) => {
        store.set(key, JSON.stringify(val));
      }),
      getObject: jest.fn((key: string) => {
        const raw = store.get(key);
        return raw ? JSON.parse(raw) : undefined;
      }),
      deleteItem: jest.fn((key: string) => {
        store.delete(key);
      }),
    },
  };
});

describe('Phase 5 6-Step Onboarding Wizard Validation & MMKV Persistence', () => {
  beforeEach(() => {
    bindSyncAccount('wizard-fixture');
    clearOnboardingWizardDraft(captureWizardDraftScope('IN'), 'IN');
  });

  afterEach(() => bindSyncAccount(null));

  it('defines the 6 required onboarding steps in exact order', () => {
    expect(WIZARD_STEPS.map(s => s.key)).toEqual([
      'type',
      'basic',
      'location',
      'photos',
      'service',
      'review',
    ]);
  });

  it('enforces shared Zod validation across steps 1, 2, 3, and 6', () => {
    const empty = createEmptyOnboardingDraft();

    expect(validateWizardStep(0, empty).valid).toBe(false);
    expect(validateWizardStep(0, { ...empty, category: 'hotel' }).valid).toBe(
      true,
    );

    const step2Bad = validateWizardStep(1, {
      ...empty,
      category: 'hotel',
      businessName: 'A',
      phone: '12',
      email: 'not-an-email',
    });
    expect(step2Bad.valid).toBe(false);
    expect(step2Bad.errors.businessName).toBeDefined();
    expect(step2Bad.errors.phone).toBeDefined();
    expect(step2Bad.errors.email).toBeDefined();

    const step3Bad = validateWizardStep(2, {
      ...empty,
      city: '',
      latitude: '150',
    });
    expect(step3Bad.valid).toBe(false);
    expect(step3Bad.errors.city).toBeDefined();
    expect(step3Bad.errors.latitude).toBeDefined();

    const fullValid = createEmptyOnboardingDraft({
      stepIndex: 5,
      category: 'hotel',
      businessName: 'Pine Ridge Sanctuary',
      phone: '+919876543210',
      email: 'host@pineridge.in',
      city: 'Manali',
      latitude: '32.2396',
      longitude: '77.1887',
    });
    expect(validateWizardStep(5, fullValid)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('persists, restores, and clears onboarding wizard drafts via MMKV', () => {
    const draft = createEmptyOnboardingDraft({
      stepIndex: 2,
      category: 'homestay',
      businessName: 'Cedar Cottage',
      phone: '+919811122233',
      email: 'stay@cedar.in',
      city: 'Kasol',
    });

    const scope = captureWizardDraftScope('IN');
    saveOnboardingWizardDraft(draft, scope, 'IN');
    const restored = loadOnboardingWizardDraft(scope, 'IN');
    expect(restored?.stepIndex).toBe(2);
    expect(restored?.category).toBe('homestay');
    expect(restored?.businessName).toBe('Cedar Cottage');
    expect(restored?.city).toBe('Kasol');

    clearOnboardingWizardDraft(scope, 'IN');
    expect(loadOnboardingWizardDraft(scope, 'IN')).toBeNull();
  });
});
