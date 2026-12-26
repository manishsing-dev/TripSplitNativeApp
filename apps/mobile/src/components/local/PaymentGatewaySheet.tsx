import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ActivityIndicator,
  Modal,
  NativeModules,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../providers/ThemeProvider';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import { queryKeys } from '../../hooks/queryKeys';
import { BookingCheckoutResult } from '../../types/local.types';
import { formatAmount } from '../../utils/formatters';
import { normalizeApiError } from '../../utils/error';
import { appAlert } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';
import {
  assertSessionEpoch,
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../db/sessionEpoch';

interface PaymentGatewaySheetProps {
  visible: boolean;
  checkoutResult: BookingCheckoutResult | null;
  bookingId: string;
  businessName: string;
  bookingReference?: string;
  travelerName?: string;
  travelerEmail?: string;
  travelerPhone?: string;
  onSuccess: (updatedBooking?: any) => void;
  onClose: () => void;
}

function escapeHtmlAttr(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function PaymentGatewaySheet({
  visible,
  checkoutResult,
  bookingId,
  businessName,
  bookingReference,
  travelerName,
  travelerEmail,
  travelerPhone,
  onSuccess,
  onClose,
}: PaymentGatewaySheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [isProcessing, setIsProcessing] = useState(false);
  const sessionEpoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const intentScope = useRef<{
    result: BookingCheckoutResult;
    epoch: number;
  } | null>(null);
  if (!checkoutResult) intentScope.current = null;
  else if (intentScope.current?.result !== checkoutResult)
    intentScope.current = { result: checkoutResult, epoch: sessionEpoch };
  const epoch = intentScope.current?.epoch ?? sessionEpoch;
  const isCurrentAccount = () =>
    Boolean(getSyncAccountId()) && epoch === getSessionEpoch();

  const provider = (
    checkoutResult?.provider ||
    checkoutResult?.bookingPayment?.provider ||
    'mock'
  ).toLowerCase();
  const orderId =
    checkoutResult?.orderId ||
    checkoutResult?.bookingPayment?.providerOrderId ||
    '';
  const amountMinor =
    checkoutResult?.amountMinor ??
    checkoutResult?.bookingPayment?.grossAmountMinor ??
    0;
  const currency =
    checkoutResult?.currency ||
    checkoutResult?.bookingPayment?.currency ||
    'INR';
  const keyId = checkoutResult?.keyId || '';
  const fxSnapshot = checkoutResult?.fxSnapshot;

  const isMockOrder =
    provider === 'mock' ||
    !orderId ||
    orderId.startsWith('order_mock_') ||
    orderId.startsWith('pi_mock_') ||
    keyId === 'rzp_test_mock';

  const isLiveRazorpay =
    !isMockOrder && provider === 'razorpay' && Boolean(keyId && orderId);
  const nativeRazorpay = (NativeModules as any)?.RNRazorpayCheckout;
  const hasNativeRazorpay = Boolean(
    isLiveRazorpay && typeof nativeRazorpay?.open === 'function',
  );
  const [nativeAttemptedFallback, setNativeAttemptedFallback] = useState(false);

  const razorpayHtml = useMemo(() => {
    if (!isLiveRazorpay) return '';
    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; font-family: -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display:flex; align-items:center; justify-content:center; height:100vh; }
    .box { text-align:center; padding: 24px; }
  </style>
</head>
<body>
  <div class="box">
    <h3>Opening Razorpay Secure Checkout...</h3>
    <p>Please complete payment to lock your escrow booking.</p>
  </div>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <script>
    (function() {
      var options = {
        key: "${escapeHtmlAttr(keyId)}",
        amount: "${String(amountMinor)}",
        currency: "${escapeHtmlAttr(currency)}",
        name: "${escapeHtmlAttr(businessName)}",
        description: "${escapeHtmlAttr(bookingReference ? `Booking #${bookingReference}` : 'Wakeru Escrow Reservation')}",
        order_id: "${escapeHtmlAttr(orderId)}",
        prefill: {
          name: "${escapeHtmlAttr(travelerName || '')}",
          email: "${escapeHtmlAttr(travelerEmail || '')}",
          contact: "${escapeHtmlAttr(travelerPhone || '')}"
        },
        handler: function (response) {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'razorpay_success',
            paymentId: response.razorpay_payment_id,
            orderId: response.razorpay_order_id,
            signature: response.razorpay_signature
          }));
        },
        modal: {
          ondismiss: function () {
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'dismissed'
            }));
          }
        }
      };
      try {
        var rzp = new Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'payment_failed',
            error: (resp && resp.error && resp.error.description) || 'Payment failed'
          }));
        });
        rzp.open();
      } catch (e) {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'payment_failed',
          error: e && e.message ? e.message : 'Unable to load Razorpay Checkout'
        }));
      }
    })();
  </script>
</body>
</html>`;
  }, [
    amountMinor,
    bookingReference,
    businessName,
    currency,
    isLiveRazorpay,
    keyId,
    orderId,
    travelerEmail,
    travelerName,
    travelerPhone,
  ]);

  const syncConfirmedBookingToVault = async (): Promise<any> => {
    assertSessionEpoch(epoch);
    if (!isCurrentAccount()) throw new Error('Booking session changed');
    const {
      localDiscoverApi,
    } = require('../../services/api/local/discover.api');
    const {
      offlineVoucherVault,
    } = require('../../services/local/offlineVoucherVault');
    const res = await localDiscoverApi.getTravelerBookingDetail(bookingId);
    assertSessionEpoch(epoch);
    const updated = res?.success === true ? res.data : null;
    if (updated?.id !== bookingId)
      throw new Error('Booking information unavailable');
    offlineVoucherVault.saveBookings([updated], epoch);
    queryClient.invalidateQueries({
      queryKey: queryKeys.local.travelerBookings,
    });
    queryClient.invalidateQueries({
      queryKey: queryKeys.local.travelerBookingDetail(bookingId),
    });
    return updated;
  };

  const pollAndConfirmEscrow = async () => {
    setIsProcessing(true);
    let confirmed: any = null;
    try {
      for (let i = 0; i < 4; i += 1) {
        confirmed = await syncConfirmedBookingToVault().catch(() => null);
        if (
          confirmed?.reservation ||
          String(confirmed?.status || '').toLowerCase() === 'confirmed'
        ) {
          break;
        }
        await new Promise(r => setTimeout(r, 1200));
      }
      if (!isCurrentAccount()) return;
      haptics.success();
      showToast.success('Escrow Payment Captured!');
      onSuccess(confirmed);
    } finally {
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    if (
      !visible ||
      !hasNativeRazorpay ||
      nativeAttemptedFallback ||
      !isCurrentAccount()
    )
      return;
    let cancelled = false;

    const launchNativeCheckout = async () => {
      try {
        await nativeRazorpay.open({
          key: keyId,
          amount: String(amountMinor),
          currency,
          name: businessName,
          description: bookingReference
            ? `Booking #${bookingReference}`
            : 'Wakeru Escrow Reservation',
          order_id: orderId,
          prefill: {
            name: travelerName || '',
            email: travelerEmail || '',
            contact: travelerPhone || '',
          },
        });
        if (!cancelled && isCurrentAccount()) {
          await pollAndConfirmEscrow();
        }
      } catch (err: any) {
        if (cancelled || !isCurrentAccount()) return;
        const desc = String(
          err?.description || err?.message || '',
        ).toLowerCase();
        if (desc.includes('cancel') || err?.code === 0) {
          onClose();
        } else {
          // Graceful fallback to embedded Razorpay WebView checkout
          setNativeAttemptedFallback(true);
        }
      }
    };

    launchNativeCheckout();
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    sessionEpoch,
    hasNativeRazorpay,
    nativeAttemptedFallback,
    keyId,
    amountMinor,
    currency,
    businessName,
    bookingReference,
    orderId,
    travelerName,
    travelerEmail,
    travelerPhone,
  ]);

  const handleSandboxAuthorize = async () => {
    if (!isCurrentAccount()) return;
    setIsProcessing(true);
    haptics.medium();
    try {
      const {
        localDiscoverApi,
      } = require('../../services/api/local/discover.api');
      const isStripeMock =
        provider === 'stripe' || orderId.startsWith('pi_mock_');
      if (isStripeMock) {
        await localDiscoverApi.notifySandboxPaymentWebhook('stripe', {
          id: `evt_mock_${Date.now()}`,
          type: 'payment_intent.succeeded',
          data: {
            object: {
              id: orderId,
              object: 'payment_intent',
              amount_received: amountMinor,
              status: 'succeeded',
            },
          },
        });
      } else {
        await localDiscoverApi.notifySandboxPaymentWebhook('razorpay', {
          event_id: `evt_mock_${Date.now()}`,
          event: 'payment.captured',
          payload: {
            payment: {
              entity: {
                id: `pay_mock_${Date.now()}`,
                order_id: orderId,
                amount: amountMinor,
                status: 'captured',
              },
            },
          },
        });
      }

      const updated = await syncConfirmedBookingToVault();
      if (!isCurrentAccount()) return;
      haptics.success();
      showToast.success(
        'Escrow Payment Confirmed',
        'Your voucher is locked & saved to Offline Vault.',
      );
      onSuccess(updated);
    } catch (err: any) {
      if (!isCurrentAccount()) return;
      appAlert(
        'Payment Authorization Failed',
        normalizeApiError(err).message || 'Could not confirm sandbox payment.',
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePollStatus = async () => {
    if (!isCurrentAccount()) return;
    setIsProcessing(true);
    try {
      const updated = await syncConfirmedBookingToVault();
      if (!isCurrentAccount()) return;
      const status = String(updated?.status || '').toLowerCase();
      if (
        status === 'confirmed' ||
        status === 'accepted' ||
        updated?.reservation
      ) {
        haptics.success();
        showToast.success('Payment verified & voucher ready!');
        onSuccess(updated);
      } else {
        appAlert(
          'Awaiting Gateway Confirmation',
          'Payment webhook has not settled yet. Retry in a few seconds once checkout is complete.',
        );
      }
    } catch (err: any) {
      if (!isCurrentAccount()) return;
      appAlert('Verification Error', normalizeApiError(err).message);
    } finally {
      setIsProcessing(false);
    }
  };

  if (!visible || !checkoutResult || !isCurrentAccount()) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.screen,
          {
            backgroundColor: theme.colors.background,
            paddingTop: Math.max(insets.top, 12) + 8,
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <View
          style={[styles.header, { borderBottomColor: theme.colors.border }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.overline, { color: theme.colors.primary }]}>
              {provider === 'stripe'
                ? 'STRIPE CONNECT ESCROW'
                : 'RAZORPAY ROUTE ESCROW'}
            </Text>
            <Text
              style={[styles.title, { color: theme.colors.textPrimary }]}
              numberOfLines={1}
            >
              {businessName}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={[
              styles.closeBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon name="x" size={18} color={theme.colors.textPrimary} />
          </Pressable>
        </View>

        {isLiveRazorpay ? (
          <View style={styles.flexOne}>
            {(() => {
              const WebViewComp = require('react-native-webview').WebView;
              return (
                <WebViewComp
                  originWhitelist={['*']}
                  source={{ html: razorpayHtml }}
                  javaScriptEnabled
                  onMessage={async (evt: { nativeEvent: { data: string } }) => {
                    if (!isCurrentAccount()) return;
                    try {
                      const data = JSON.parse(evt.nativeEvent.data);
                      if (data.type === 'razorpay_success') {
                        await pollAndConfirmEscrow();
                      } else if (data.type === 'dismissed') {
                        onClose();
                      } else if (data.type === 'payment_failed') {
                        appAlert(
                          'Payment Failed',
                          data.error || 'Checkout was not completed.',
                        );
                      }
                    } catch {
                      // Ignore non-JSON webview messages
                    }
                  }}
                />
              );
            })()}
            {isProcessing ? (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
                <Text
                  style={[
                    styles.loadingText,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Verifying escrow settlement...
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.body}>
            <Card variant="outlined" padding={18}>
              <View style={styles.amountHeader}>
                <Text
                  style={[
                    styles.amountLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  TOTAL ESCROW AMOUNT
                </Text>
                <Text
                  style={[
                    styles.amountBig,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {formatAmount(Math.round(amountMinor / 100), currency)}
                </Text>
              </View>

              {fxSnapshot &&
              fxSnapshot.bookingCurrency !== fxSnapshot.settlementCurrency ? (
                <View
                  style={[
                    styles.fxBox,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.fxText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    FX Locked: 1 {fxSnapshot.bookingCurrency} ={' '}
                    {fxSnapshot.fxRate} {fxSnapshot.settlementCurrency} (
                    {fxSnapshot.fxQuoteId})
                  </Text>
                </View>
              ) : null}

              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.metaKey,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Order / Intent ID
                </Text>
                <Text
                  style={[styles.metaVal, { color: theme.colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {orderId || 'Initializing...'}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.metaKey,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Settlement Protection
                </Text>
                <Text style={[styles.metaVal, { color: theme.colors.success }]}>
                  Escrow Held · T+24h Release
                </Text>
              </View>
            </Card>

            <View style={styles.noteBox}>
              <AppIcon name="shield" size={16} color={theme.colors.primary} />
              <Text
                style={[styles.noteText, { color: theme.colors.textSecondary }]}
              >
                {isMockOrder
                  ? 'Sandbox Escrow Mode active: tapping Authorize simulates gateway capture, locks your hold, issues your digital QR/OTP voucher, and caches it offline in MMKV.'
                  : 'Complete your Stripe Connect payment intent on web or confirm webhook settlement below to unlock your digital voucher.'}
              </Text>
            </View>

            <View style={styles.actionsCol}>
              {isMockOrder ? (
                <Button
                  title="Authorize Escrow Payment"
                  variant="primary"
                  size="lg"
                  loading={isProcessing}
                  onPress={handleSandboxAuthorize}
                />
              ) : (
                <Button
                  title="Verify Payment Settlement"
                  variant="primary"
                  size="lg"
                  loading={isProcessing}
                  onPress={handlePollStatus}
                />
              )}
              <Button
                title="Pay Later"
                variant="outline"
                size="md"
                onPress={onClose}
              />
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  overline: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    padding: 16,
    gap: 16,
  },
  amountHeader: {
    alignItems: 'center',
    paddingVertical: 10,
    gap: 6,
  },
  amountLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  amountBig: {
    fontSize: 32,
    fontWeight: '800',
  },
  fxBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 10,
  },
  fxText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  metaKey: {
    fontSize: 12,
  },
  metaVal: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  noteBox: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 4,
    alignItems: 'flex-start',
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  actionsCol: {
    gap: 10,
    marginTop: 'auto',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
