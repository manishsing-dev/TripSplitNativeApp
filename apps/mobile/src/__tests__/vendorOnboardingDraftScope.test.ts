import { bindSyncAccount } from '../db/sessionEpoch';
import {
  captureWizardDraftScope,
  clearOnboardingWizardDraft,
  createEmptyOnboardingDraft,
  loadOnboardingWizardDraft,
  saveOnboardingWizardDraft,
  WIZARD_DRAFT_STORAGE_KEY,
} from '../utils/onboardingWizard';
import { MMKVStorage } from '../utils/storage';

jest.mock('../utils/storage', () => {
  const rows = new Map<string, unknown>();
  return {
    MMKVStorage: {
      getObject: (key: string) => rows.get(key),
      setObject: (key: string, value: unknown) => rows.set(key, value),
      deleteItem: (key: string) => rows.delete(key),
    },
  };
});

afterEach(() => bindSyncAccount(null));
it('isolates saved drafts by owner and region, rejects stale timer/clear and leaves unscoped physical data untouched', () => {
  MMKVStorage.setObject(
    WIZARD_DRAFT_STORAGE_KEY,
    createEmptyOnboardingDraft({ businessName: 'legacy' }),
  );
  bindSyncAccount('owner-a');
  const first = captureWizardDraftScope('IN');
  expect(loadOnboardingWizardDraft(first, 'IN')).toBeNull();
  saveOnboardingWizardDraft(
    createEmptyOnboardingDraft({ businessName: 'A-IN' }),
    first,
    'IN',
  );
  expect(loadOnboardingWizardDraft(first, 'IN')?.businessName).toBe('A-IN');
  const region = captureWizardDraftScope('US');
  expect(loadOnboardingWizardDraft(first, 'US')).toBeNull();
  expect(loadOnboardingWizardDraft(region, 'US')).toBeNull();
  bindSyncAccount('owner-b');
  const second = captureWizardDraftScope('IN');
  expect(loadOnboardingWizardDraft(second, 'IN')).toBeNull();
  saveOnboardingWizardDraft(
    createEmptyOnboardingDraft({ businessName: 'B-IN' }),
    second,
    'IN',
  );
  saveOnboardingWizardDraft(
    createEmptyOnboardingDraft({ businessName: 'stale' }),
    first,
    'IN',
  );
  clearOnboardingWizardDraft(first, 'IN');
  expect(loadOnboardingWizardDraft(second, 'IN')?.businessName).toBe('B-IN');
  bindSyncAccount('owner-a');
  expect(loadOnboardingWizardDraft(first, 'IN')).toBeNull();
  expect(
    loadOnboardingWizardDraft(captureWizardDraftScope('IN'), 'IN')
      ?.businessName,
  ).toBe('A-IN');
  expect(
    MMKVStorage.getObject<any>(WIZARD_DRAFT_STORAGE_KEY)?.businessName,
  ).toBe('legacy');
});
