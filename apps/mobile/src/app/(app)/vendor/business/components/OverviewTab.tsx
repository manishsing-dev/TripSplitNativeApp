import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../../../../db/sessionEpoch';
import { useRegionStore } from '../../../../../stores/region.store';
import {
  normalizeReviewedPhone,
  reviewContactChallenge,
  confirmedContactChallenge,
  type ContactChallenge,
} from '../../../../../utils/vendorContactChallenge';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Text,
  TextInput,
  Image,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import { Badge } from '../../../../../components/ui/Badge';
import {
  ChecklistRow,
  RetryErrorState,
  StatusChip,
} from '../../../../../components/ui';
import {
  Business,
  BusinessOffer,
  BusinessReview,
  BusinessService,
  VendorSetupChecklistSummary,
} from '../../../../../types/local.types';
import {
  useSendVendorPhoneOtp,
  useVerifyVendorPhoneOtp,
} from '../../../../../hooks/useLocal';
import { appAlert } from '../../../../../utils/dialog';
import { showToast } from '../../../../../utils/toast';
import { haptics } from '../../../../../utils/haptics';
import { resolveUnifiedBusinessLifecycle } from '../../../../../utils/statusModel';
import {
  getBusinessCompleteness,
  getBusinessCounts,
  getBusinessStatusDisplay,
  resolveBusinessCoverUrl,
} from '../../../../../utils/businessSelectors';

interface OverviewTabProps {
  business: Business;
  media: any[];
  services: BusinessService[];
  offers: BusinessOffer[];
  reviews: BusinessReview[];
  completeness?: any;
  setupChecklist?: VendorSetupChecklistSummary | null;
  onRefreshChecklist?: () => void;
  isUploadingCover: boolean;
  coverUploadError?: string | null;
  onQuickChangeCover: () => void;
  onOpenEditProfile: () => void;
  onRequestVerification: () => void;
  isRequestingVerification: boolean;
  onNavigateTab: (tab: any) => void;
  onAddService: () => void;
  onAddOffer: () => void;
  onAddPhoto: () => void;
}

export function OverviewTab({
  business,
  media,
  services,
  offers,
  reviews,
  completeness,
  setupChecklist,
  onRefreshChecklist,
  isUploadingCover,
  coverUploadError,
  onQuickChangeCover,
  onOpenEditProfile,
  onRequestVerification,
  isRequestingVerification,
  onNavigateTab,
  onAddService,
  onAddPhoto,
}: OverviewTabProps) {
  const theme = useTheme();
  const sendOtpMutation = useSendVendorPhoneOtp();
  const verifyOtpMutation = useVerifyVendorPhoneOtp();

  const [otpPhone, setOtpPhone] = useState(
    setupChecklist?.vendorPhone || business.phone || '',
  );
  const [otpCode, setOtpCode] = useState('');
  const otpEpoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const otpRegion = useRegionStore(s => s.regionCode);
  const otpOwner = getSyncAccountId();
  const otpScope = `${business.id}:${otpEpoch}:${otpRegion}:${otpOwner}`;
  const scopeRef = useRef(otpScope);
  const otpLive = useRef(true);
  scopeRef.current = otpScope;
  useEffect(() => {
    otpLive.current = true;
    return () => {
      otpLive.current = false;
    };
  }, []);
  const scopeCurrent = () =>
    otpLive.current &&
    scopeRef.current === otpScope &&
    !!otpOwner &&
    otpOwner === getSyncAccountId() &&
    otpEpoch === getSessionEpoch() &&
    otpRegion === useRegionStore.getState().regionCode;
  const [challenge, setChallenge] = useState<
    (ContactChallenge & { scope: string }) | null
  >(null);
  const otpSent = challenge?.scope === otpScope;
  const otpPending = useRef(false);
  const expectedChannel =
    setupChecklist?.businessId === business.id
      ? setupChecklist.contactVerification?.channel
      : undefined;
  const resetOtp = () => {
    setChallenge(null);
    setOtpCode('');
  };
  const previousOtpScope = useRef(otpScope);
  useEffect(() => {
    if (previousOtpScope.current === otpScope) return;
    previousOtpScope.current = otpScope;
    setChallenge(null);
    setOtpCode('');
    setOtpPhone('');
  }, [otpScope]);

  const counts = getBusinessCounts(business, {
    services,
    media,
    offers,
    reviews,
  });
  const completenessState = getBusinessCompleteness(business, completeness);
  const statusDisplay = getBusinessStatusDisplay(business);
  const lifecycle =
    setupChecklist?.lifecycle || resolveUnifiedBusinessLifecycle(business);
  const coverUri = resolveBusinessCoverUrl({ ...business, media });

  const handleSendOtp = async () => {
    if (!scopeCurrent() || otpPending.current || !expectedChannel) return;
    const phone =
      expectedChannel === 'sms'
        ? normalizeReviewedPhone(otpPhone || business.phone || '')
        : null;
    if (expectedChannel === 'sms' && !phone) {
      appAlert(
        'Invalid phone',
        'Enter the full phone number including country code.',
      );
      return;
    }
    resetOtp();
    otpPending.current = true;
    try {
      const res = await sendOtpMutation.mutateAsync(phone || '');
      if (!scopeCurrent()) return;
      const reviewed = reviewContactChallenge(
        res,
        expectedChannel,
        phone,
        Date.now(),
      );
      if (!reviewed) {
        appAlert(
          'Code delivery not verified',
          'Refresh the listing and retry if needed.',
        );
        return;
      }
      setChallenge({ ...reviewed, scope: otpScope });
      onRefreshChecklist?.();
      showToast.success(
        reviewed.channel === 'sms'
          ? 'Check your texts for the verification code.'
          : 'Check your partner email for the verification code.',
      );
    } catch {
      if (scopeCurrent()) {
        onRefreshChecklist?.();
        appAlert(
          'Could not verify code delivery',
          'Check your contact details and try again.',
        );
      }
    } finally {
      otpPending.current = false;
    }
  };

  const handleVerifyOtp = async () => {
    if (
      !scopeCurrent() ||
      otpPending.current ||
      !challenge ||
      challenge.scope !== otpScope
    )
      return;
    if (challenge.expiresAt <= Date.now()) {
      resetOtp();
      appAlert('Code expired', 'Request a new verification code.');
      return;
    }
    const code = otpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      appAlert('Invalid code', 'Enter the 6-digit verification code.');
      return;
    }
    otpPending.current = true;
    try {
      const res = await verifyOtpMutation.mutateAsync({
        code,
        phone: challenge.phone,
      });
      if (!scopeCurrent()) return;
      if (!confirmedContactChallenge(res, challenge)) {
        setOtpCode('');
        appAlert('Verification not confirmed', 'Check the code and retry.');
        return;
      }
      resetOtp();
      onRefreshChecklist?.();
      showToast.success('Contact verification complete');
    } catch {
      if (scopeCurrent()) {
        setOtpCode('');
        onRefreshChecklist?.();
        appAlert('Verification failed', 'Check the code and try again.');
      }
    } finally {
      otpPending.current = false;
    }
  };

  return (
    <View style={styles.container}>
      {/* 1. Business Cover Photo Card (clean image + high-contrast camera button, zero cluttered overlays) */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.borderLight,
            padding: 0,
            overflow: 'hidden',
          },
        ]}
      >
        <View style={styles.bannerWrapper}>
          {coverUri ? (
            <Image
              source={{ uri: coverUri }}
              style={styles.bannerImage}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.emptyBanner,
                { backgroundColor: theme.colors.surface },
              ]}
            >
              <AppIcon
                name="image"
                size={32}
                color={theme.colors.textTertiary}
              />
              <Text
                style={[
                  styles.emptyBannerText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                No business cover photo uploaded yet
              </Text>
            </View>
          )}

          {/* Solid High-Contrast Cover Photo Button */}
          <View style={styles.bannerActionWrap}>
            <TouchableOpacity
              onPress={() => {
                haptics.light();
                onQuickChangeCover();
              }}
              disabled={isUploadingCover}
              activeOpacity={0.85}
              style={[
                styles.changeBannerBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderStrong,
                },
              ]}
            >
              {isUploadingCover ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.textPrimary}
                />
              ) : (
                <AppIcon
                  name="camera"
                  size={14}
                  color={theme.colors.textPrimary}
                />
              )}
              <Text
                style={[
                  styles.changeBannerText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {isUploadingCover ? 'Uploading...' : 'Change Cover'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Guided setup checklist and contact verification */}
      {setupChecklist ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.borderLight,
            },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Onboarding Checklist ({setupChecklist.completedCount} of{' '}
                {setupChecklist.totalCount ??
                  setupChecklist.totalSteps ??
                  setupChecklist.steps.length}{' '}
                done)
              </Text>
              <Text
                style={[
                  styles.scoreSubtitle,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {lifecycle.description}
              </Text>
            </View>
            <StatusChip
              label={lifecycle.label.toUpperCase()}
              variant={
                lifecycle.tone === 'success'
                  ? 'verified'
                  : lifecycle.tone === 'danger'
                    ? 'suspended'
                    : lifecycle.tone === 'warning' || lifecycle.tone === 'info'
                      ? 'under_review'
                      : 'neutral'
              }
            />
          </View>

          <View style={{ marginTop: 10 }}>
            {setupChecklist.steps.map((step, idx, arr) => {
              const isReviewStep =
                step.key === 'submitted' || step.key === 'submit_review';
              return (
                <ChecklistRow
                  key={step.key}
                  completed={step.completed}
                  label={step.title ?? step.label ?? ''}
                  subtitle={step.description}
                  actionLabel={
                    isReviewStep
                      ? setupChecklist.canSubmitForReview
                        ? 'Submit'
                        : lifecycle.label
                      : (step.ctaLabel ??
                        (step.completed ? 'Done' : 'Complete'))
                  }
                  onPress={() => {
                    if (step.key === 'business_profile')
                      onNavigateTab('PROFILE');
                    else if (step.key === 'documents') onRequestVerification();
                    else if (step.key === 'services') onAddService();
                    else if (step.key === 'payout_details') {
                      router.push('/(app)/vendor/payouts' as any);
                    } else if (
                      isReviewStep &&
                      setupChecklist.canSubmitForReview
                    ) {
                      onRequestVerification();
                    }
                  }}
                  showDivider={idx < arr.length - 1}
                />
              );
            })}
          </View>

          {!(
            setupChecklist.contactVerification?.completed ??
            setupChecklist.phoneVerified
          ) ? (
            <View
              style={[
                styles.verificationBox,
                {
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <Text
                style={[
                  styles.verificationTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Verify Partner Contact
              </Text>
              <Text
                style={[
                  styles.verificationSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {setupChecklist.contactVerification?.channel === 'email'
                  ? 'Request a code at your partner email before approval.'
                  : 'Request an SMS code at your contact phone before approval.'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                {setupChecklist.contactVerification?.channel !== 'email' ? (
                  <TextInput
                    style={{
                      flex: 1,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      borderRadius: 10,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      color: theme.colors.textPrimary,
                      backgroundColor: theme.colors.surfaceElevated,
                      fontSize: 13,
                    }}
                    value={otpPhone}
                    onChangeText={value => {
                      setOtpPhone(value);
                      resetOtp();
                    }}
                    placeholder="+91 98XXXXXXXX"
                    placeholderTextColor={theme.colors.textTertiary}
                    keyboardType="phone-pad"
                  />
                ) : null}
                <TouchableOpacity
                  onPress={handleSendOtp}
                  accessibilityRole="button"
                  disabled={
                    !expectedChannel ||
                    !otpOwner ||
                    sendOtpMutation.isPending ||
                    verifyOtpMutation.isPending
                  }
                  style={[
                    styles.verifyBtn,
                    {
                      backgroundColor: theme.colors.primary,
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.verifyBtnText,
                      { color: theme.colors.textInverse },
                    ]}
                  >
                    {sendOtpMutation.isPending
                      ? 'Sending...'
                      : otpSent
                        ? 'Resend OTP'
                        : 'Send OTP'}
                  </Text>
                </TouchableOpacity>
              </View>
              {otpSent ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <TextInput
                    style={{
                      flex: 1,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      borderRadius: 10,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      color: theme.colors.textPrimary,
                      backgroundColor: theme.colors.surfaceElevated,
                      fontSize: 13,
                    }}
                    value={otpCode}
                    onChangeText={setOtpCode}
                    placeholder="Enter 6-digit OTP"
                    placeholderTextColor={theme.colors.textTertiary}
                    keyboardType="number-pad"
                  />
                  <TouchableOpacity
                    onPress={handleVerifyOtp}
                    accessibilityRole="button"
                    disabled={
                      verifyOtpMutation.isPending ||
                      sendOtpMutation.isPending ||
                      !otpSent
                    }
                    style={[
                      styles.verifyBtn,
                      {
                        backgroundColor: theme.colors.success,
                        justifyContent: 'center',
                      },
                    ]}
                  >
                    <Text style={[styles.verifyBtnText, { color: '#FFFFFF' }]}>
                      {verifyOtpMutation.isPending ? 'Verifying...' : 'Verify'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 2. Profile Completeness Card (Single source of truth between score and copy) */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.borderLight,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            Profile Completeness
          </Text>
          <Text
            style={[
              styles.scoreValue,
              {
                color:
                  completenessState.score >= 100
                    ? theme.colors.success
                    : theme.colors.primary,
              },
            ]}
          >
            {completenessState.score}%
          </Text>
        </View>

        <View
          style={[
            styles.progressTrack,
            { backgroundColor: theme.colors.borderLight },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${completenessState.score}%`,
                backgroundColor:
                  completenessState.score >= 100
                    ? theme.colors.success
                    : theme.colors.primary,
              },
            ]}
          />
        </View>

        <Text
          style={[styles.scoreSubtitle, { color: theme.colors.textSecondary }]}
        >
          {completenessState.summaryText}
        </Text>

        {coverUploadError ? (
          <View style={{ marginTop: 10 }}>
            <RetryErrorState
              title="Cover upload failed"
              message={coverUploadError}
              onRetry={onQuickChangeCover}
              retryLabel="Retry Upload"
            />
          </View>
        ) : null}

        {Array.isArray(completenessState.checklist) &&
          completenessState.checklist.length > 0 && (
            <View style={{ marginTop: 10 }}>
              {completenessState.checklist.map((item, idx, arr) => {
                const targetTab =
                  item.key === 'photos'
                    ? 'PHOTOS'
                    : item.key === 'pricing'
                      ? 'SERVICES'
                      : 'PROFILE';
                return (
                  <ChecklistRow
                    key={item.key}
                    completed={item.completed}
                    label={item.label}
                    subtitle={item.completed ? 'Complete' : item.actionHint}
                    actionLabel={item.completed ? 'Edit' : 'Add'}
                    onPress={() => onNavigateTab(targetTab)}
                    showDivider={idx < arr.length - 1}
                  />
                );
              })}
            </View>
          )}
      </View>

      {/* 3. Business Details Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.borderLight,
          },
        ]}
      >
        <View style={[styles.rowBetween, { marginBottom: 10 }]}>
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            Business Profile
          </Text>
          <TouchableOpacity
            onPress={() => {
              haptics.light();
              onNavigateTab('PROFILE');
            }}
            activeOpacity={0.8}
            style={[
              styles.editProfileBtn,
              {
                backgroundColor: theme.colors.primaryBg,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            <AppIcon name="edit-3" size={13} color={theme.colors.textPrimary} />
            <Text
              style={[
                styles.editProfileBtnText,
                { color: theme.colors.textPrimary },
              ]}
            >
              Edit Profile
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.detailsList}>
          <View
            style={[
              styles.detailRow,
              { borderBottomColor: theme.colors.borderLight },
            ]}
          >
            <Text
              style={[styles.detailKey, { color: theme.colors.textSecondary }]}
            >
              Category
            </Text>
            <Text
              style={[styles.detailVal, { color: theme.colors.textPrimary }]}
            >
              {business.category?.replace(/_/g, ' ').toUpperCase() ||
                'BUSINESS'}
            </Text>
          </View>

          <View
            style={[
              styles.detailRow,
              { borderBottomColor: theme.colors.borderLight },
            ]}
          >
            <Text
              style={[styles.detailKey, { color: theme.colors.textSecondary }]}
            >
              Status
            </Text>
            <Badge
              label={lifecycle.label}
              variant={
                lifecycle.tone === 'success'
                  ? 'verified'
                  : lifecycle.tone === 'danger'
                    ? 'danger'
                    : 'warning'
              }
            />
          </View>

          <View
            style={[
              styles.detailRow,
              { borderBottomColor: theme.colors.borderLight },
            ]}
          >
            <Text
              style={[styles.detailKey, { color: theme.colors.textSecondary }]}
            >
              Location
            </Text>
            <Text
              style={[styles.detailVal, { color: theme.colors.textPrimary }]}
            >
              {business.city || 'Not set'}, {business.country || 'India'}
            </Text>
          </View>

          {business.phone ? (
            <View
              style={[
                styles.detailRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[
                  styles.detailKey,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Phone
              </Text>
              <Text
                style={[styles.detailVal, { color: theme.colors.textPrimary }]}
              >
                {business.phone}
              </Text>
            </View>
          ) : null}

          {business.whatsapp || business.whatsappNumber ? (
            <View
              style={[
                styles.detailRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[
                  styles.detailKey,
                  { color: theme.colors.textSecondary },
                ]}
              >
                WhatsApp
              </Text>
              <Text
                style={[styles.detailVal, { color: theme.colors.textPrimary }]}
              >
                {business.whatsapp || business.whatsappNumber}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Verification Action (shown once when not verified) */}
        {!statusDisplay.isVerified && (
          <View
            style={[
              styles.verificationBox,
              {
                backgroundColor: theme.colors.warningBg,
                borderColor: theme.colors.warning,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.verificationTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {statusDisplay.isUnderReview
                  ? 'Your business is under review'
                  : 'Submit Business for Review'}
              </Text>
              <Text
                style={[
                  styles.verificationSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Verified businesses publish to traveler search and earn higher
                booking trust.
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => {
                haptics.selection();
                onRequestVerification();
              }}
              disabled={isRequestingVerification}
              style={[
                styles.verifyBtn,
                { backgroundColor: theme.colors.businessAccent },
              ]}
            >
              <Text
                style={[
                  styles.verifyBtnText,
                  { color: theme.colors.businessAccentOn },
                ]}
              >
                {isRequestingVerification ? 'Submitting...' : 'Upload KYC'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* 4. Quick Services Preview Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.borderLight,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            Services ({counts.services})
          </Text>
          <TouchableOpacity
            onPress={() => {
              haptics.light();
              onAddService();
            }}
            style={[
              styles.cardActionBtn,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <AppIcon name="plus" size={12} color={theme.colors.textInverse} />
            <Text
              style={[
                styles.cardActionBtnText,
                { color: theme.colors.textInverse },
              ]}
            >
              Add Service
            </Text>
          </TouchableOpacity>
        </View>

        <Text
          style={[styles.cardMetaText, { color: theme.colors.textSecondary }]}
        >
          {counts.services} service(s) configured for traveler bookings.
        </Text>

        <TouchableOpacity
          onPress={() => onNavigateTab('SERVICES')}
          style={styles.viewAllRow}
        >
          <Text style={[styles.viewAllText, { color: theme.colors.primary }]}>
            Manage Services →
          </Text>
        </TouchableOpacity>
      </View>

      {/* 5. Quick Photos Preview Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.borderLight,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            Photos ({counts.photos})
          </Text>
          <TouchableOpacity
            onPress={() => {
              haptics.light();
              onAddPhoto();
            }}
            style={[
              styles.cardActionBtn,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <AppIcon name="plus" size={12} color={theme.colors.textInverse} />
            <Text
              style={[
                styles.cardActionBtnText,
                { color: theme.colors.textInverse },
              ]}
            >
              Add Photo
            </Text>
          </TouchableOpacity>
        </View>

        <Text
          style={[styles.cardMetaText, { color: theme.colors.textSecondary }]}
        >
          {counts.photos} photo(s) on your business profile.
        </Text>

        <TouchableOpacity
          onPress={() => onNavigateTab('PHOTOS')}
          style={styles.viewAllRow}
        >
          <Text style={[styles.viewAllText, { color: theme.colors.primary }]}>
            Manage Photos →
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  bannerWrapper: {
    height: 160,
    width: '100%',
    position: 'relative',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  emptyBanner: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBannerText: {
    fontSize: 12,
    marginTop: 6,
  },
  bannerBadges: {
    position: 'absolute',
    top: 10,
    left: 12,
    flexDirection: 'row',
    gap: 6,
  },
  pillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  pillBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  bannerActionWrap: {
    position: 'absolute',
    bottom: 10,
    right: 12,
  },
  changeBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  changeBannerText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  scoreValue: {
    fontSize: 18,
    fontWeight: '900',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 8,
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  scoreSubtitle: {
    fontSize: 12,
    marginTop: 4,
    lineHeight: 18,
  },
  editProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  editProfileBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailsList: {
    marginTop: 4,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  detailKey: {
    fontSize: 12,
    fontWeight: '500',
  },
  detailVal: {
    fontSize: 12,
    fontWeight: '700',
  },
  verificationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
    gap: 12,
  },
  verificationTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  verificationSub: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 16,
  },
  verifyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  verifyBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  cardActionBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardMetaText: {
    fontSize: 12,
    marginTop: 6,
  },
  viewAllRow: {
    marginTop: 10,
    paddingTop: 8,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
