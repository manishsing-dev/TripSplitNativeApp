import { Linking, Platform } from 'react-native';

/** Open the generic Android payment-app chooser. Never records or confirms a payment. */
export const openUPIApp = async (upiDeepLink: string): Promise<boolean> => {
  // Other platforms use the explicit manual-payment/reporting flow until verified.
  if (Platform.OS !== 'android') return false;
  if (!/^upi:\/\/pay\?[^#\s]+$/i.test(upiDeepLink)) return false;

  // A failed OS handoff is not payment evidence. Do not retry another app or write a claim.
  try {
    await Linking.openURL(upiDeepLink);
    return true;
  } catch {
    return false;
  }
};
