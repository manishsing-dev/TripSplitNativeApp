import { Linking, Platform } from 'react-native';
import { openUPIApp } from '../utils/upi';

jest.mock('react-native', () => ({
  Linking: { openURL: jest.fn() },
  Platform: { OS: 'android' },
}));

const link = 'upi://pay?pa=fixture%40upi&am=10.00&cu=INR';
const openURL = Linking.openURL as jest.Mock;
const setPlatform = (os: string) => {
  (Platform as { OS: string }).OS = os;
};

describe('WAK-UPI-01 native handoff boundary', () => {
  beforeEach(() => {
    openURL.mockReset();
    setPlatform('android');
  });
  it('opens one generic URL and performs no other handoff', async () => {
    openURL.mockResolvedValueOnce(undefined);
    await expect(openUPIApp(link)).resolves.toBe(true);
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(link);
  });
  it('reports failed or unsupported handoffs rather than retrying', async () => {
    openURL.mockRejectedValueOnce(new Error('No handler'));
    await expect(openUPIApp(link)).resolves.toBe(false);
    expect(openURL).toHaveBeenCalledTimes(1);
    setPlatform('ios');
    await expect(openUPIApp(link)).resolves.toBe(false);
    setPlatform('web');
    await expect(openUPIApp(link)).resolves.toBe(false);
    setPlatform('android');
    await expect(openUPIApp('https://example.test')).resolves.toBe(false);
    expect(openURL).toHaveBeenCalledTimes(1);
  });
});
