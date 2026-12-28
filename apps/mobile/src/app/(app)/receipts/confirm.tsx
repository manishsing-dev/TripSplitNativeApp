// src/app/(app)/receipts/confirm.tsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  TextInput,
  Pressable,
  Platform,
  useWindowDimensions,
  PressableStateCallbackType,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlobalLoader from '../../../components/common/GlobalLoader';
import AppIcon from '../../../components/common/AppIcon';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { useTheme } from '../../../providers/ThemeProvider';
import { useAuthStore } from '../../../stores/auth.store';
import { appAlert, showConfirmDialog } from '../../../utils/dialog';
import { haptics } from '../../../utils/haptics';
import { getOcrService } from '../../../services/ocr';
import { receiptParser } from '../../../utils/receiptParser';
import { ReceiptDraft } from '../../../utils/receiptParser/receiptParser.types';
import { expenseRepository } from '../../../repositories/expense.repository';
import { getLocalDatabase, LocalTrip, LocalTripMember } from '../../../db';
import { toMinorUnits, toMajorUnits } from '../../../utils/money/money';
import {
  expenseStopReview,
  expenseCurrencyExponent,
} from '../../../utils/expenseFxReview';
import { getSessionEpoch } from '../../../db/sessionEpoch';
import {
  allocateReceiptItems,
  reviewReceiptCharges,
} from '../../../utils/receiptItemAllocation';
import { validateExpenseAmount } from '../../../utils/expenseFormValidation';
import { receiptImageService } from '../../../services/image/receiptImageService';
import {
  TactileReceiptCard,
  ReceiptLineItem,
} from '../../../components/expense/TactileReceiptCard';

type WebPressableState = PressableStateCallbackType & { hovered?: boolean };

const CATEGORIES = [
  { key: 'food', emoji: '🍽️', label: 'Food' },
  { key: 'stay', emoji: '🏨', label: 'Stay' },
  { key: 'transport', emoji: '🚗', label: 'Transport' },
  { key: 'activity', emoji: '🎯', label: 'Activity' },
  { key: 'shopping', emoji: '🛍️', label: 'Shopping' },
  { key: 'health', emoji: '💊', label: 'Health' },
  { key: 'other', emoji: '📌', label: 'Other' },
];

export default function ReceiptConfirmScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const {
    imageUri,
    tripId: initialTripId,
    stopId: initialStopId,
  } = useLocalSearchParams<{
    imageUri: string;
    tripId?: string;
    stopId?: string;
  }>();
  const { user } = useAuthStore();

  const isDesktop = Platform.OS === 'web' && width > 768;

  // Image & Processing state
  const [activeImageUri, setActiveImageUri] = useState<string | undefined>(
    imageUri,
  );
  const [isProcessing, setIsProcessing] = useState<boolean>(Boolean(imageUri));
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [isManualMode, setIsManualMode] = useState<boolean>(!imageUri);
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);

  // Editable form state
  const [merchant, setMerchant] = useState<string>('');
  const [totalStr, setTotalStr] = useState<string>('0.00');
  const [taxStr, setTaxStr] = useState<string>('0.00');
  const [tipEntry, setTipEntry] = useState<{
    scope: string;
    value: string;
  } | null>(null);
  const [confirmedItemReview, setConfirmedItemReview] = useState('');
  const [dateStr, setDateStr] = useState<string>(
    new Date().toISOString().split('T')[0],
  );
  const [category, setCategory] = useState<string>('food');
  const [selectedTripId, setSelectedTripId] = useState<string>(
    initialTripId || '',
  );
  const [selectedPayerId, setSelectedPayerId] = useState<string>(
    user?._id || '',
  );
  const [splitMethod, setSplitMethod] = useState<
    'equal' | 'personal' | 'itemized'
  >('equal');

  // Trips & members from local database (offline-ready)
  const [trips, setTrips] = useState<LocalTrip[]>([]);
  const [memberRows, setMembers] = useState<LocalTripMember[]>([]);
  const [membersTripId, setMembersTripId] = useState('');
  const members = useMemo(
    () => (membersTripId === selectedTripId ? memberRows : []),
    [membersTripId, selectedTripId, memberRows],
  );
  const [lineItems, setLineItems] = useState<ReceiptLineItem[]>([]);
  const [selectedStopId, setSelectedStopId] = useState(initialStopId || '');
  const selectedTrip = trips.find(t => t.id === selectedTripId);
  const availableStops = useMemo(() => {
    try {
      const raw = JSON.parse(selectedTrip?.rawJson || '{}');
      return Array.isArray(raw?.stops)
        ? raw.stops.filter(
            (stop: any) => !stop._localPlaceholder && (stop._id || stop.id),
          )
        : [];
    } catch {
      return [];
    }
  }, [selectedTrip]);
  const selectedStop = availableStops.find(
    (stop: any) => (stop._id || stop.id) === selectedStopId,
  );
  const receiptCurrency = selectedStop?.currency || '';
  const baseCurrency = selectedTrip?.baseCurrency || '';
  const reviewKey = JSON.stringify([
    selectedTripId,
    selectedStopId,
    receiptCurrency,
    baseCurrency,
    selectedStop?.currentExchangeRate,
    user?._id,
    getSessionEpoch(),
  ]);
  const tipStr = tipEntry?.scope === reviewKey ? tipEntry.value : '';
  const setTipStr = (value: string) => setTipEntry({ scope: reviewKey, value });
  const charges = useMemo(
    () =>
      reviewReceiptCharges(
        totalStr,
        taxStr,
        tipStr,
        expenseCurrencyExponent(receiptCurrency) ?? -1,
      ),
    [totalStr, taxStr, tipStr, receiptCurrency],
  );
  const itemAllocation = useMemo(
    () =>
      allocateReceiptItems(
        lineItems,
        members.map(member => member.userId),
        charges?.total.amount ?? NaN,
        charges?.tax.amount ?? NaN,
        expenseCurrencyExponent(receiptCurrency) ?? -1,
        charges?.tip.amount ?? NaN,
      ),
    [lineItems, members, charges, receiptCurrency],
  );
  const itemReviewKey = JSON.stringify([
    reviewKey,
    totalStr,
    taxStr,
    tipStr,
    selectedPayerId,
    members.map(member => member.userId).sort(),
    lineItems,
  ]);
  const itemReviewed = confirmedItemReview === itemReviewKey;
  const latestReviewKey = useRef(itemReviewKey);
  latestReviewKey.current = itemReviewKey;
  const saveLock = useRef(false);
  const [reviewedParity, setReviewedParity] = useState('');
  const fxReview = expenseStopReview(
    baseCurrency,
    selectedStop,
    reviewedParity === reviewKey,
  );
  const ocrAppliedRef = useRef<ReceiptDraft | null>(null);
  const scanRevision = useRef(0);
  const lastInputCurrency = useRef('INR');
  useEffect(() => {
    if (!selectedTrip) return;
    setSelectedStopId(previous =>
      availableStops.some((stop: any) => (stop._id || stop.id) === previous)
        ? previous
        : availableStops[0]?._id || availableStops[0]?.id || '',
    );
  }, [availableStops, selectedTrip]);
  useEffect(() => {
    setReviewedParity('');
  }, [reviewKey]);
  useEffect(() => {
    if (!receiptCurrency || receiptCurrency === lastInputCurrency.current)
      return;
    // OCR parser is INR-only. Never relabel scanned or manually entered
    // nominal amounts when a different denomination is selected.
    lastInputCurrency.current = receiptCurrency;
    setTotalStr('');
    setTaxStr('');
    setTipEntry(null);
    setConfirmedItemReview('');
    setLineItems([]);
  }, [receiptCurrency]);

  // OCR currently parses INR. Wait until an exact INR destination is
  // selected; never let an asynchronous scan populate a foreign-currency form.
  useEffect(() => {
    if (!draft || receiptCurrency !== 'INR' || ocrAppliedRef.current === draft)
      return;
    ocrAppliedRef.current = draft;
    if (draft.totalMinor && draft.totalMinor > 0)
      setTotalStr(toMajorUnits(draft.totalMinor, 'INR').toFixed(2));
    if (draft.taxMinor && draft.taxMinor > 0)
      setTaxStr(toMajorUnits(draft.taxMinor, 'INR').toFixed(2));
    if (draft.items && draft.items.length)
      setLineItems(
        draft.items.map((it, idx) => ({
          id: `item_${idx}`,
          name: it.name,
          price: toMajorUnits(it.lineTotalMinor ?? 0, 'INR'),
          quantity: it.quantity,
          assignedMemberIds: [],
        })),
      );
  }, [draft, receiptCurrency]);

  // Duplicate detection state
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const runOcrOnUri = async (targetUri: string) => {
    const revision = ++scanRevision.current;
    const epoch = getSessionEpoch();
    setIsProcessing(true);
    setTotalStr('');
    setTaxStr('');
    setTipEntry(null);
    setLineItems([]);
    setConfirmedItemReview('');
    setDraft(null);
    setProcessingError(null);
    try {
      const ocrService = getOcrService();
      const ocrResult = await ocrService.recognizeText(targetUri);
      const parsedDraft = receiptParser.parse(ocrResult);
      if (revision !== scanRevision.current || epoch !== getSessionEpoch())
        return;
      setDraft(parsedDraft);
      if (
        parsedDraft.merchantName &&
        parsedDraft.merchantName !== 'Unknown Merchant'
      ) {
        setMerchant(parsedDraft.merchantName);
      }
      if (parsedDraft.date) {
        setDateStr(parsedDraft.date);
      }
      if (parsedDraft.categorySuggestion) {
        setCategory(parsedDraft.categorySuggestion);
      }
    } catch (err: any) {
      console.warn('OCR Scan Notice:', err);
    } finally {
      if (revision === scanRevision.current && epoch === getSessionEpoch())
        setIsProcessing(false);
    }
  };

  const handleCaptureReceipt = async () => {
    haptics.light();
    const uri = await receiptImageService.captureReceipt();
    if (uri) {
      setActiveImageUri(uri);
      setIsManualMode(false);
      setProcessingError(null);
      await runOcrOnUri(uri);
    }
  };

  const handleGalleryPick = async () => {
    haptics.light();
    const uri = await receiptImageService.pickReceiptFromGallery();
    if (uri) {
      setActiveImageUri(uri);
      setIsManualMode(false);
      setProcessingError(null);
      await runOcrOnUri(uri);
    }
  };

  // Load trips and run OCR on mount
  useEffect(() => {
    let isMounted = true;

    async function loadDataAndScan() {
      try {
        const db = getLocalDatabase();
        const localTrips = await db.getTrips();
        if (isMounted) {
          setTrips(localTrips);
          const active = initialTripId
            ? localTrips.find(t => t.id === initialTripId)
            : localTrips.find(t => t.status === 'active') || localTrips[0];
          if (active) {
            setSelectedTripId(active.id);
          }
        }

        if (imageUri) {
          await runOcrOnUri(imageUri);
        } else {
          if (isMounted) {
            setIsProcessing(false);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setIsProcessing(false);
        }
      }
    }

    loadDataAndScan();

    return () => {
      isMounted = false;
    };
  }, [imageUri, initialTripId]);

  // Only the latest selected trip can populate the member selection.
  useEffect(() => {
    if (!selectedTripId) return;
    let disposed = false;
    getLocalDatabase()
      .getTripMembers(selectedTripId)
      .then(rows => {
        if (disposed) return;
        const active = rows.filter(member => member.isActive !== false);
        setMembers(active);
        setMembersTripId(selectedTripId);
        setLineItems(prev =>
          prev.map(item => ({
            ...item,
            assignedMemberIds: active.map(member => member.userId),
          })),
        );
        setSelectedPayerId(previous =>
          active.some(member => member.userId === previous)
            ? previous
            : active[0]?.userId || '',
        );
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [selectedTripId]);

  // Check for duplicate receipt hash whenever trip or draft changes
  useEffect(() => {
    if (!selectedTripId || !draft?.receiptHash) {
      setDuplicateWarning(null);
      return;
    }

    expenseRepository
      .findExpenseByReceiptHash(selectedTripId, draft.receiptHash)
      .then(existing => {
        if (existing) {
          setDuplicateWarning(
            `A matching receipt was already added on ${new Date(
              existing.date,
            ).toLocaleDateString()} (${
              expenseCurrencyExponent(existing.currency) === null
                ? 'Amount unavailable'
                : existing.currency +
                  ' ' +
                  toMajorUnits(existing.amountMinor, existing.currency)
            } - ${existing.title}).`,
          );
        } else {
          setDuplicateWarning(null);
        }
      })
      .catch(() => {});
  }, [selectedTripId, draft?.receiptHash]);

  const handleConfirm = async () => {
    if (saveLock.current) return;
    if (!selectedTripId) {
      appAlert('Trip Required', 'Please select a trip for this expense.');
      return;
    }

    if (!fxReview || !selectedStop) {
      if (
        receiptCurrency &&
        baseCurrency &&
        receiptCurrency !== baseCurrency &&
        selectedStop?.currentExchangeRate === 1 &&
        expenseStopReview(baseCurrency, selectedStop, true)
      ) {
        showConfirmDialog({
          title: 'Review the stored 1:1 rate',
          message: `Confirm only if you verified 1 ${receiptCurrency} = 1 ${baseCurrency} for this receipt. Otherwise update the stop rate.`,
          cancelLabel: 'Cancel',
          confirmLabel: 'I verified this rate',
          onConfirm: () => setReviewedParity(reviewKey),
        });
      } else {
        appAlert(
          'Stop rate unavailable',
          'Select a real stop and review its currency and exchange rate.',
        );
      }
      return;
    }
    const amountCheck = validateExpenseAmount(totalStr, receiptCurrency);
    if (!amountCheck.valid) {
      appAlert(
        amountCheck.title || 'Invalid Amount',
        amountCheck.message ||
          'Enter the actual receipt amount in the selected stop currency.',
      );
      return;
    }
    if (!charges) {
      appAlert(
        'Review receipt charges',
        'Enter an exact total, tax and optional tip in the selected currency; tax plus tip cannot exceed the total.',
      );
      return;
    }
    const numericTotal = charges.total.amount;
    if (
      !user?._id ||
      !members.some(member => member.userId === user._id) ||
      !members.some(member => member.userId === selectedPayerId)
    ) {
      appAlert(
        'Review trip members',
        'Choose a current trip member and payer.',
      );
      return;
    }
    if (
      splitMethod === 'itemized' &&
      (!itemAllocation.ok ||
        !itemReviewed ||
        !members.some(member => member.userId === selectedPayerId))
    ) {
      appAlert(
        'Review item allocation',
        itemAllocation.ok
          ? 'Confirm the exact line totals, current member assignments, tax and optional tip before saving.'
          : itemAllocation.reason,
      );
      return;
    }

    saveLock.current = true;
    try {
      setIsSaving(true);
      // Recheck the exact local membership snapshot in the active account
      // before handing off to the existing durable expense repository.
      const epoch = getSessionEpoch();
      const freshMembers = (
        await getLocalDatabase().getTripMembers(selectedTripId)
      ).filter(member => member.isActive !== false);
      const originalIds = members.map(member => member.userId).sort();
      const freshIds = freshMembers.map(member => member.userId).sort();
      if (
        epoch !== getSessionEpoch() ||
        latestReviewKey.current !== itemReviewKey ||
        JSON.stringify(originalIds) !== JSON.stringify(freshIds)
      ) {
        appAlert(
          'Trip members changed',
          'Reload and review the receipt before saving.',
        );
        return;
      }
      haptics.medium();

      const payerMember = members.find(m => m.userId === selectedPayerId);
      const payerName = payerMember?.displayName || user?.displayName || 'Me';

      await expenseRepository.createExpenseLocally({
        tripId: selectedTripId,
        stopId: selectedStopId,
        title: merchant.trim() || 'Receipt Expense',
        category,
        amountLocal: numericTotal,
        currency: fxReview.localCurrency,
        expectedStopRate: fxReview,
        paidBy: selectedPayerId,
        paidByName: payerName,
        date: dateStr
          ? new Date(dateStr).toISOString()
          : new Date().toISOString(),
        notes: draft?.receiptNumber
          ? `Receipt #${draft.receiptNumber}`
          : undefined,
        split:
          splitMethod === 'itemized' && itemAllocation.ok
            ? {
                method: 'exact',
                members: itemAllocation.shares.map(
                  ({ userId, amountLocal }) => ({
                    userId,
                    amountLocal,
                  }),
                ),
              }
            : {
                method: splitMethod,
                memberIds:
                  splitMethod === 'equal' && members.length > 0
                    ? members.map(m => m.userId)
                    : [selectedPayerId],
              },
        receiptMetadata: {
          receiptHash: draft?.receiptHash,
          receiptNumber: draft?.receiptNumber,
          receiptMerchant: merchant.trim(),
          receiptDate: dateStr,
          ocrParserVersion: draft?.parserVersion || '1.0.0',
          receiptImageUri: activeImageUri || imageUri,
        },
      });

      haptics.success();
      router.replace(`/(app)/trips/${selectedTripId}` as any);
    } catch (err: any) {
      appAlert('Save Failed', err?.message || 'Could not save expense.');
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const confidenceBadgeColor = useMemo(() => {
    if (!draft) return theme.colors.textSecondary;
    if (draft.confidenceLevel === 'HIGH') return theme.colors.success;
    if (draft.confidenceLevel === 'MEDIUM') return '#F59E0B'; // amber
    return theme.colors.danger;
  }, [draft, theme]);

  return (
    <GlobalBackground>
      <View style={styles.container}>
        <View
          style={[styles.contentWrapper, isDesktop && styles.desktopWrapper]}
        >
          {/* Header */}
          <View
            style={[
              styles.header,
              {
                paddingTop:
                  Platform.OS === 'web'
                    ? theme.spacing['4']
                    : insets.top + theme.spacing['3'],
                borderBottomColor: theme.colors.borderLight,
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <Pressable
              onPress={() => router.back()}
              style={({ hovered }: WebPressableState) => [
                styles.backBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
                Platform.OS === 'web' &&
                  hovered &&
                  ({ opacity: 0.7, cursor: 'pointer' } as any),
              ]}
              hitSlop={10}
            >
              <AppIcon name="x" size={20} color={theme.colors.textSecondary} />
            </Pressable>
            <Text
              style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
            >
              Confirm Receipt
            </Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Loading State */}
          {isProcessing ? (
            <View style={styles.centerBox}>
              <GlobalLoader
                variant="inline"
                size="large"
                color={theme.colors.primary}
              />
              <Text
                style={[
                  styles.processingText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Scanning Receipt with AI OCR...
              </Text>
              <Text
                style={[
                  styles.processingSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Extracting merchant, totals, GST, and dates instantly
              </Text>
            </View>
          ) : !activeImageUri && !isManualMode ? (
            /* Prompt to capture or pick image */
            <View style={styles.centerBox}>
              <View
                style={[
                  styles.errorIconWrap,
                  { backgroundColor: theme.colors.primaryBg },
                ]}
              >
                <AppIcon name="camera" size={44} color={theme.colors.primary} />
              </View>
              <Text
                style={[styles.errorTitle, { color: theme.colors.textPrimary }]}
              >
                Scan or Add Receipt
              </Text>
              <Text
                style={[styles.errorSub, { color: theme.colors.textSecondary }]}
              >
                Capture your paper bill or choose an image from your device for
                instant offline OCR splitting.
              </Text>
              <View style={{ width: '100%', maxWidth: 320, gap: 12 }}>
                <Pressable
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.colors.primary },
                  ]}
                  onPress={handleCaptureReceipt}
                >
                  <Text style={styles.actionBtnText}>
                    📸 Take Photo with Camera
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderWidth: 1,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                  onPress={handleGalleryPick}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    🖼️ Choose from Gallery
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: 'transparent',
                      borderWidth: 1,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                  onPress={() => {
                    haptics.light();
                    setIsManualMode(true);
                  }}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    ✍️ Enter Details Manually
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : processingError ? (
            /* Error with Actionable Recovery Options */
            <View style={styles.centerBox}>
              <View
                style={[
                  styles.errorIconWrap,
                  { backgroundColor: theme.colors.dangerBg },
                ]}
              >
                <AppIcon
                  name="alert-circle"
                  size={44}
                  color={theme.colors.danger}
                />
              </View>
              <Text
                style={[styles.errorTitle, { color: theme.colors.textPrimary }]}
              >
                Could Not Scan Receipt Image
              </Text>
              <Text
                style={[styles.errorSub, { color: theme.colors.textSecondary }]}
              >
                {processingError}
              </Text>
              <View style={{ width: '100%', maxWidth: 320, gap: 12 }}>
                <Pressable
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.colors.primary },
                  ]}
                  onPress={handleCaptureReceipt}
                >
                  <Text style={styles.actionBtnText}>📸 Retake Photo</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderWidth: 1,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                  onPress={handleGalleryPick}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    🖼️ Choose Another Photo
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: 'transparent',
                      borderWidth: 1,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                  onPress={() => {
                    haptics.light();
                    setProcessingError(null);
                    setIsManualMode(true);
                  }}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    ✍️ Continue with Manual Entry
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            /* Receipt Form */
            <ScrollView
              contentContainerStyle={[
                styles.scrollContent,
                {
                  paddingBottom:
                    Platform.OS === 'web' ? 80 : insets.bottom + 40,
                },
              ]}
              showsVerticalScrollIndicator={false}
            >
              {/* Image Preview Thumbnail */}
              {activeImageUri ? (
                <GlassCard
                  style={styles.previewCard}
                  intensity={theme.isDark ? 12 : 6}
                >
                  <Image
                    source={{ uri: activeImageUri }}
                    style={styles.previewImage}
                    resizeMode="contain"
                  />
                  <View
                    style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}
                  >
                    <Pressable
                      onPress={handleCaptureReceipt}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 10,
                        backgroundColor: theme.colors.surface,
                        borderWidth: 1,
                        borderColor: theme.colors.borderLight,
                      }}
                    >
                      <AppIcon
                        name="camera"
                        size={14}
                        color={theme.colors.textPrimary}
                      />
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: theme.colors.textPrimary,
                        }}
                      >
                        Retake
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleGalleryPick}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 10,
                        backgroundColor: theme.colors.surface,
                        borderWidth: 1,
                        borderColor: theme.colors.borderLight,
                      }}
                    >
                      <AppIcon
                        name="image"
                        size={14}
                        color={theme.colors.textPrimary}
                      />
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: theme.colors.textPrimary,
                        }}
                      >
                        Change Photo
                      </Text>
                    </Pressable>
                  </View>
                </GlassCard>
              ) : (
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 16,
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: theme.colors.surface,
                    borderWidth: 1,
                    borderColor: theme.colors.borderLight,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Text style={{ fontSize: 16 }}>✍️</Text>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: theme.colors.textPrimary,
                      }}
                    >
                      Manual Expense Entry
                    </Text>
                  </View>
                  <Pressable
                    onPress={handleCaptureReceipt}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: theme.colors.primaryBg,
                    }}
                  >
                    <AppIcon
                      name="camera"
                      size={12}
                      color={theme.colors.primary}
                    />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: theme.colors.primary,
                      }}
                    >
                      + Add Photo
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Confidence Banner */}
              <View style={styles.statusRow}>
                <View style={styles.statusBadgeWrap}>
                  <AppIcon
                    name="check-circle"
                    size={16}
                    color={confidenceBadgeColor}
                  />
                  <Text
                    style={[
                      styles.statusBadgeText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Receipt Detected
                  </Text>
                </View>
                <View
                  style={[
                    styles.confidencePill,
                    {
                      backgroundColor: confidenceBadgeColor + '20',
                      borderColor: confidenceBadgeColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.confidenceText,
                      { color: confidenceBadgeColor },
                    ]}
                  >
                    {draft?.confidenceLevel.toUpperCase()} CONFIDENCE
                  </Text>
                </View>
              </View>

              {/* Duplicate Receipt Warning */}
              {duplicateWarning && (
                <View
                  style={[
                    styles.warningBox,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(239, 68, 68, 0.15)'
                        : '#FEE2E2',
                      borderColor: theme.colors.danger,
                    },
                  ]}
                >
                  <AppIcon
                    name="alert-triangle"
                    size={20}
                    color={theme.colors.danger}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.warningTitle,
                        { color: theme.colors.danger },
                      ]}
                    >
                      Duplicate Receipt Warning
                    </Text>
                    <Text
                      style={[
                        styles.warningBody,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {duplicateWarning}
                    </Text>
                  </View>
                </View>
              )}

              {/* Low Confidence Banner */}
              {draft?.confidenceLevel === 'LOW' && (
                <View
                  style={[
                    styles.warningBox,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(245, 158, 11, 0.15)'
                        : '#FEF3C7',
                      borderColor: '#F59E0B',
                    },
                  ]}
                >
                  <AppIcon name="info" size={20} color="#F59E0B" />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.warningTitle, { color: '#B45309' }]}>
                      Low Confidence Scan
                    </Text>
                    <Text
                      style={[
                        styles.warningBody,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Some receipt details could not be identified with
                      certainty. Please review and edit the fields below.
                    </Text>
                  </View>
                </View>
              )}

              {/* Experiential Tactile Digital Receipt */}
              <TactileReceiptCard
                merchantName={merchant}
                dateStr={dateStr}
                items={lineItems}
                taxAmount={charges?.tax.amount ?? 0}
                tipAmount={charges?.tip.amount ?? 0}
                totalAmount={charges?.total.amount ?? 0}
                currency={receiptCurrency || 'INR'}
                members={members.map(m => ({
                  id: m.userId,
                  name: m.displayName || 'Member',
                }))}
                confidence={draft?.confidenceLevel || 'HIGH'}
                itemAllocation={itemAllocation}
                itemizedSelected={splitMethod === 'itemized'}
                onToggleItemMember={(itemId, memberId) => {
                  setSplitMethod('itemized');
                  setLineItems(prev =>
                    prev.map(item => {
                      if (item.id !== itemId) return item;
                      const exists = item.assignedMemberIds.includes(memberId);
                      return {
                        ...item,
                        assignedMemberIds: exists
                          ? item.assignedMemberIds.filter(id => id !== memberId)
                          : [...item.assignedMemberIds, memberId],
                      };
                    }),
                  );
                }}
                onSplitAllEvenly={() => {
                  setSplitMethod('itemized');
                  const allMemberIds = members.map(m => m.userId);
                  setLineItems(prev =>
                    prev.map(item => ({
                      ...item,
                      assignedMemberIds: allMemberIds,
                    })),
                  );
                }}
              />

              {/* Form Fields */}
              <GlassCard
                style={styles.formCard}
                intensity={theme.isDark ? 10 : 5}
              >
                {/* Merchant Name */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Merchant / Store Name
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderLight,
                        color: theme.colors.textPrimary,
                      },
                    ]}
                    value={merchant}
                    onChangeText={setMerchant}
                    placeholder="e.g. Domino's Pizza"
                    placeholderTextColor={theme.colors.textTertiary}
                  />
                </View>

                {/* Amount Row: Total and Tax */}
                <View style={styles.rowFields}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Total incl. tax & tip (
                      {receiptCurrency || 'select a stop'})
                    </Text>
                    <View style={styles.currencyInputWrap}>
                      <Text
                        style={[
                          styles.currencyPrefix,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        {receiptCurrency || '—'}
                      </Text>
                      <TextInput
                        style={[
                          styles.input,
                          styles.currencyInput,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.borderLight,
                            color: theme.colors.textPrimary,
                          },
                        ]}
                        value={totalStr}
                        onChangeText={setTotalStr}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor={theme.colors.textTertiary}
                      />
                    </View>
                  </View>

                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Tax / GST Included ({receiptCurrency || 'select a stop'})
                    </Text>
                    <View style={styles.currencyInputWrap}>
                      <Text
                        style={[
                          styles.currencyPrefix,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        {receiptCurrency || '—'}
                      </Text>
                      <TextInput
                        style={[
                          styles.input,
                          styles.currencyInput,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.borderLight,
                            color: theme.colors.textPrimary,
                          },
                        ]}
                        value={taxStr}
                        onChangeText={setTaxStr}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor={theme.colors.textTertiary}
                      />
                    </View>
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Optional tip included in total (
                    {receiptCurrency || 'select a stop'})
                  </Text>
                  <TextInput
                    accessibilityLabel="Optional tip included in total"
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderLight,
                        color: theme.colors.textPrimary,
                      },
                    ]}
                    value={tipStr}
                    onChangeText={setTipStr}
                    keyboardType="decimal-pad"
                    placeholder="Blank if none"
                    placeholderTextColor={theme.colors.textTertiary}
                    editable={Boolean(receiptCurrency)}
                  />
                  <Text
                    style={{ color: theme.colors.textSecondary, fontSize: 12 }}
                  >
                    Tax and tip are allocated separately by reviewed line
                    subtotals in itemized mode. Tip is review-only; the expense
                    saves total and exact splits, not a separate tip field.
                  </Text>
                  {splitMethod === 'itemized' && (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: itemReviewed }}
                      onPress={() =>
                        setConfirmedItemReview(
                          itemReviewed ? '' : itemReviewKey,
                        )
                      }
                    >
                      <Text style={{ color: theme.colors.textPrimary }}>
                        {itemReviewed ? '✓ ' : '○ '}Confirm reviewed line
                        totals, member assignments, tax and optional tip
                      </Text>
                    </Pressable>
                  )}
                </View>

                {/* Date */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Receipt Date (YYYY-MM-DD)
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderLight,
                        color: theme.colors.textPrimary,
                      },
                    ]}
                    value={dateStr}
                    onChangeText={setDateStr}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={theme.colors.textTertiary}
                  />
                </View>

                {/* Category Pills */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Category
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.pillRow}
                  >
                    {CATEGORIES.map(cat => {
                      const isSelected = category === cat.key;
                      return (
                        <Pressable
                          key={cat.key}
                          onPress={() => setCategory(cat.key)}
                          style={[
                            styles.categoryPill,
                            {
                              backgroundColor: isSelected
                                ? theme.colors.primary
                                : theme.colors.surface,
                              borderColor: isSelected
                                ? theme.colors.primary
                                : theme.colors.borderLight,
                            },
                          ]}
                        >
                          <Text style={styles.pillEmoji}>{cat.emoji}</Text>
                          <Text
                            style={[
                              styles.pillText,
                              {
                                color: isSelected
                                  ? '#FFF'
                                  : theme.colors.textSecondary,
                              },
                            ]}
                          >
                            {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Trip Selection */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Destination Trip
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.pillRow}
                  >
                    {trips.map(t => {
                      const isSelected = selectedTripId === t.id;
                      return (
                        <Pressable
                          key={t.id}
                          onPress={() => setSelectedTripId(t.id)}
                          style={[
                            styles.tripPill,
                            {
                              backgroundColor: isSelected
                                ? theme.colors.primary
                                : theme.colors.surface,
                              borderColor: isSelected
                                ? theme.colors.primary
                                : theme.colors.borderLight,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillText,
                              {
                                color: isSelected
                                  ? '#FFF'
                                  : theme.colors.textSecondary,
                              },
                            ]}
                          >
                            {t.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Receipt location and currency
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.pillRow}
                  >
                    {availableStops.map((stop: any) => {
                      const id = stop._id || stop.id;
                      const active = id === selectedStopId;
                      return (
                        <Pressable
                          key={id}
                          accessibilityRole="button"
                          onPress={() => setSelectedStopId(id)}
                          style={[
                            styles.tripPill,
                            {
                              backgroundColor: active
                                ? theme.colors.primary
                                : theme.colors.surface,
                              borderColor: active
                                ? theme.colors.primary
                                : theme.colors.borderLight,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillText,
                              {
                                color: active
                                  ? '#FFF'
                                  : theme.colors.textSecondary,
                              },
                            ]}
                          >
                            {stop.name || stop.title || 'Stop'} ·{' '}
                            {stop.currency || 'Currency unavailable'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <Text
                    style={{ color: theme.colors.textSecondary, fontSize: 12 }}
                  >
                    {receiptCurrency && receiptCurrency !== 'INR'
                      ? `Scanner supports INR receipts. Enter the actual amount manually in ${receiptCurrency}; no nominal conversion is assumed.`
                      : 'Confirm the receipt denomination and selected stop before saving.'}
                  </Text>
                </View>

                {/* Paid By Selection */}
                {members.length > 0 && (
                  <View style={styles.fieldGroup}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Paid By
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.pillRow}
                    >
                      {members.map(m => {
                        const isSelected = selectedPayerId === m.userId;
                        return (
                          <Pressable
                            key={m.userId}
                            onPress={() => setSelectedPayerId(m.userId)}
                            style={[
                              styles.tripPill,
                              {
                                backgroundColor: isSelected
                                  ? theme.colors.primary
                                  : theme.colors.surface,
                                borderColor: isSelected
                                  ? theme.colors.primary
                                  : theme.colors.borderLight,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.pillText,
                                {
                                  color: isSelected
                                    ? '#FFF'
                                    : theme.colors.textSecondary,
                                },
                              ]}
                            >
                              {m.displayName}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {/* Split Method */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Split Allocation
                  </Text>
                  <View style={styles.splitToggleRow}>
                    <Pressable
                      onPress={() => setSplitMethod('equal')}
                      style={[
                        styles.splitToggleBtn,
                        splitMethod === 'equal' && {
                          backgroundColor: theme.colors.primary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.splitToggleText,
                          {
                            color:
                              splitMethod === 'equal'
                                ? '#FFF'
                                : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        Split Equally
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: splitMethod === 'itemized',
                      }}
                      onPress={() => setSplitMethod('itemized')}
                      style={[
                        styles.splitToggleBtn,
                        splitMethod === 'itemized' && {
                          backgroundColor: theme.colors.primary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.splitToggleText,
                          {
                            color:
                              splitMethod === 'itemized'
                                ? '#FFF'
                                : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        By Item
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setSplitMethod('personal')}
                      style={[
                        styles.splitToggleBtn,
                        splitMethod === 'personal' && {
                          backgroundColor: theme.colors.primary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.splitToggleText,
                          {
                            color:
                              splitMethod === 'personal'
                                ? '#FFF'
                                : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        Personal (No Split)
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </GlassCard>

              {/* Confirm & Save Button */}
              <Pressable
                onPress={handleConfirm}
                disabled={isSaving}
                style={({ hovered, pressed }: WebPressableState) => [
                  styles.submitBtn,
                  styles.submitGrad,
                  { backgroundColor: theme.colors.accent },
                  isSaving && { opacity: 0.7 },
                  Platform.OS === 'web' &&
                    hovered &&
                    !isSaving &&
                    ({ transform: [{ translateY: -2 }] } as any),
                  pressed && !isSaving && { opacity: 0.85 },
                ]}
              >
                {isSaving ? (
                  <GlobalLoader
                    variant="inline"
                    color={theme.colors.accentOn}
                  />
                ) : (
                  <>
                    <AppIcon
                      name="receipt"
                      size={20}
                      color={theme.colors.accentOn}
                    />
                    <Text
                      style={[
                        styles.submitBtnText,
                        { color: theme.colors.accentOn },
                      ]}
                    >
                      {`Add ${receiptCurrency || ''} ${
                        totalStr || '0'
                      } & Split with Trip`}
                    </Text>
                  </>
                )}
              </Pressable>
            </ScrollView>
          )}
        </View>
      </View>
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentWrapper: {
    flex: 1,
    width: '100%',
  },
  desktopWrapper: {
    maxWidth: 640,
    alignSelf: 'center',
    marginVertical: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  processingText: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 16,
    textAlign: 'center',
  },
  processingSub: {
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
    maxWidth: 300,
  },
  errorIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorSub: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  actionBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionBtnText: {
    color: '#FFF',
    fontWeight: '600',
    fontSize: 15,
  },
  previewCard: {
    padding: 10,
    borderRadius: 16,
    marginBottom: 16,
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: 12,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  statusBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadgeText: {
    fontSize: 15,
    fontWeight: '600',
  },
  confidencePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  confidenceText: {
    fontSize: 11,
    fontWeight: '700',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  warningTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  warningBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  formCard: {
    padding: 16,
    borderRadius: 18,
    marginBottom: 20,
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  rowFields: {
    flexDirection: 'row',
    gap: 12,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  currencyInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  currencyPrefix: {
    position: 'absolute',
    left: 12,
    fontSize: 16,
    fontWeight: '600',
    zIndex: 1,
  },
  currencyInput: {
    flex: 1,
    paddingLeft: 28,
    fontWeight: '600',
  },
  pillRow: {
    flexDirection: 'row',
    paddingVertical: 2,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    marginRight: 8,
  },
  pillEmoji: {
    fontSize: 14,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  tripPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    marginRight: 8,
  },
  splitToggleRow: {
    flexDirection: 'row',
    borderRadius: 10,
    backgroundColor: 'rgba(150, 150, 150, 0.1)',
    padding: 3,
    gap: 4,
  },
  splitToggleBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitToggleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  submitBtn: {
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 8,
  },
  submitGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
