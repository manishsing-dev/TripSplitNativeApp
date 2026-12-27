import * as Keychain from 'react-native-keychain';

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  ownerId?: string; // Canonical ID verified by an authenticated response; never stored in MMKV with credentials.
}

const SERVICE_NAME = 'com.tripsplit.auth';

// Native storage calls can complete out of order. Serialize token reads and
// mutations so an old refresh cannot finish after logout or a new sign-in.
let tokenTail: Promise<void> = Promise.resolve();
function tokenOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = tokenTail.then(operation);
  tokenTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export const SecureStorage = {
  saveTokens: async (tokens: Tokens): Promise<void> =>
    tokenOperation(async () => {
      try {
        const credentials = JSON.stringify(tokens);
        const saved = await Keychain.setGenericPassword('tokens', credentials, {
          service: SERVICE_NAME,
          accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
        if (saved === false) throw new Error('Credential write refused');
      } catch {
        throw new Error('Unable to save sign-in credentials');
      }
    }),

  getTokens: async (): Promise<Tokens | null> =>
    tokenOperation(async () => {
      try {
        const credentials = await Keychain.getGenericPassword({
          service: SERVICE_NAME,
        });

        if (credentials) {
          return JSON.parse(credentials.password) as Tokens;
        }
        return null;
      } catch (error) {
        console.error('[SecureStorage] Error getting tokens:', error);
        return null;
      }
    }),

  clearTokens: async (): Promise<void> =>
    tokenOperation(async () => {
      try {
        await Keychain.resetGenericPassword({
          service: SERVICE_NAME,
        });
      } catch (error) {
        console.error('[SecureStorage] Error clearing tokens:', error);
      }
    }),
};
