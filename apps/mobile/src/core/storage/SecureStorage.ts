import * as Keychain from 'react-native-keychain';

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  refreshAttempted?: boolean; // A rotating refresh was sent or may have been sent; never replay blindly.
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

async function readTokensUnsafe(): Promise<Tokens | null> {
  const credentials = await Keychain.getGenericPassword({
    service: SERVICE_NAME,
  });
  return credentials ? (JSON.parse(credentials.password) as Tokens) : null;
}
async function writeTokensUnsafe(tokens: Tokens): Promise<void> {
  const saved = await Keychain.setGenericPassword(
    'tokens',
    JSON.stringify(tokens),
    {
      service: SERVICE_NAME,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    },
  );
  if (saved === false) throw new Error('Credential write refused');
}

export const SecureStorage = {
  saveTokens: async (tokens: Tokens): Promise<void> =>
    tokenOperation(async () => {
      try {
        await writeTokensUnsafe(tokens);
      } catch {
        throw new Error('Unable to save sign-in credentials');
      }
    }),

  getTokens: async (): Promise<Tokens | null> =>
    tokenOperation(async () => {
      try {
        return await readTokensUnsafe();
      } catch (error) {
        console.error('[SecureStorage] Error getting tokens:', error);
        return null;
      }
    }),

  /** Persist a one-use refresh intent before network transport. A crash or
   * ambiguous response cannot cause replay of a server-rotated refresh token. */
  beginTokenRefresh: async (
    expectedAccessToken: string,
    expectedRefreshToken: string,
  ): Promise<'started' | 'changed' | 'uncertain'> =>
    tokenOperation(async () => {
      const current = await readTokensUnsafe();
      if (
        !current ||
        current.accessToken !== expectedAccessToken ||
        current.refreshToken !== expectedRefreshToken
      )
        return 'changed';
      if (current.refreshAttempted === true) return 'uncertain';
      await writeTokensUnsafe({ ...current, refreshAttempted: true });
      return 'started';
    }),
  commitTokenRefresh: async (
    expectedAccessToken: string,
    expectedRefreshToken: string,
    next: { accessToken: string; refreshToken: string },
  ): Promise<boolean> =>
    tokenOperation(async () => {
      const current = await readTokensUnsafe();
      if (
        !current ||
        current.accessToken !== expectedAccessToken ||
        current.refreshToken !== expectedRefreshToken ||
        current.refreshAttempted !== true
      )
        return false;
      await writeTokensUnsafe({
        ...next,
        ...(current.ownerId ? { ownerId: current.ownerId } : {}),
      });
      return true;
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
