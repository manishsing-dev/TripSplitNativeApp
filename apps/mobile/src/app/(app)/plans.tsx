import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../../components/common/AppIcon';
import { GlassCard } from '../../components/ui/GlassCard';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import { useEntitlements, usePublicPlans } from '../../hooks/useEntitlements';
import { subscriptionApi } from '../../services/api/subscription.api';
import { appAlert, showConfirmDialog } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';

export default function PlansScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const {
    entitlements,
    planKey: currentPlanKey,
    isPaid,
    refetchEntitlements,
  } = useEntitlements();

  const { data: plans = [], isLoading: plansLoading } = usePublicPlans();
  const [billingCycle, setBillingCycle] = useState<'month' | 'year'>('month');
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');

  const [isCanceling, setIsCanceling] = useState(false);

  // Format limit helper
  const formatLimit = (limit: any) => {
    if (!limit) return '—';
    if (limit.unlimited || limit.value === null) return 'Unlimited';
    return `${limit.value} ${limit.unit || ''}`.trim();
  };

  // Helper to format date
  const formatPeriodDate = (dateStr?: string) => {
    if (!dateStr) return 'End of current cycle';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Cancel subscription handler
  const handleCancelSubscription = () => {
    haptics.warning();
    showConfirmDialog({
      title: 'Cancel Auto-Renew?',
      message: `Your ${entitlements?.plan?.name || 'Pro'} membership benefits will remain active until ${formatPeriodDate(
        entitlements?.subscription?.currentPeriodEnd,
      )}. You will not be charged again.`,
      cancelLabel: 'Keep Plan',
      confirmLabel: 'Cancel Subscription',
      destructive: true,
      onConfirm: async () => {
        setIsCanceling(true);
        try {
          await subscriptionApi.cancelSubscription();
          await refetchEntitlements();
          haptics.success();
          showToast.success(
            'Auto-Renew Cancelled',
            'Your access remains active until the end of your billing cycle.',
          );
        } catch (err: any) {
          haptics.error();
          appAlert(
            'Cancellation Error',
            err?.message || 'Unable to cancel subscription.',
          );
        } finally {
          setIsCanceling(false);
        }
      },
    });
  };

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>
      {/* Top Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Platform.OS === 'web' ? 20 : insets.top + 8,
            borderBottomColor: theme.colors.borderLight,
            backgroundColor: theme.isDark
              ? 'rgba(15, 23, 42, 0.45)'
              : 'rgba(255, 255, 255, 0.45)',
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.7 }]}
          hitSlop={10}
        >
          <AppIcon
            name="chevron-left"
            size={22}
            color={theme.colors.textPrimary}
          />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.colors.textPrimary }]}>
          Membership & Billing
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Active Subscription Management Card */}
        {entitlements && (
          <GlassCard
            style={[
              styles.currentPlanBanner,
              { borderColor: theme.colors.borderLight },
            ]}
            intensity={20}
          >
            <View style={styles.currentPlanTop}>
              <View style={styles.planBadgeWrap}>
                <View
                  style={[
                    styles.statusIndicatorDot,
                    {
                      backgroundColor: isPaid
                        ? theme.colors.primary
                        : theme.colors.success,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.currentPlanLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  CURRENT PLAN
                </Text>
              </View>

              <View
                style={[
                  styles.subscriptionStatusTag,
                  {
                    backgroundColor: entitlements.subscription
                      ?.cancelAtPeriodEnd
                      ? 'rgba(239, 68, 68, 0.12)'
                      : `${theme.colors.success}18`,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.subscriptionStatusText,
                    {
                      color: entitlements.subscription?.cancelAtPeriodEnd
                        ? '#EF4444'
                        : theme.colors.success,
                    },
                  ]}
                >
                  {entitlements.subscription?.cancelAtPeriodEnd
                    ? 'EXPIRES AT PERIOD END'
                    : 'ACTIVE'}
                </Text>
              </View>
            </View>

            <View style={styles.currentPlanDetails}>
              <Text
                style={[
                  styles.currentPlanName,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {entitlements.plan.name}
              </Text>
              {isPaid && entitlements.subscription?.currentPeriodEnd && (
                <Text
                  style={[
                    styles.currentPlanExpiry,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {entitlements.subscription.cancelAtPeriodEnd
                    ? 'Access ends on'
                    : 'Next renewal on'}
                  :{' '}
                  <Text
                    style={{
                      fontWeight: '700',
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {formatPeriodDate(
                      entitlements.subscription.currentPeriodEnd,
                    )}
                  </Text>
                </Text>
              )}
            </View>

            {/* Live Usage Bar */}
            <View style={styles.usageContainer}>
              <View style={styles.usageLabelRow}>
                <Text
                  style={[
                    styles.usageLabelText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Trip Capacity Usage
                </Text>
                <Text
                  style={[
                    styles.usageValueText,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {entitlements.usage.trips || 0} /{' '}
                  {entitlements.limits.trips?.unlimited
                    ? '∞'
                    : entitlements.limits.trips?.value || 5}
                </Text>
              </View>
              <View
                style={[
                  styles.usageProgressBarBg,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              >
                <View
                  style={[
                    styles.usageProgressBarFill,
                    {
                      backgroundColor: theme.colors.primary,
                      width: entitlements.limits.trips?.unlimited
                        ? '15%'
                        : `${Math.min(100, ((entitlements.usage.trips || 0) / (entitlements.limits.trips?.value || 5)) * 100)}%`,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Cancel Auto-Renew Button if paid and not yet canceled */}
            {isPaid && !entitlements.subscription?.cancelAtPeriodEnd && (
              <Pressable
                onPress={handleCancelSubscription}
                disabled={isCanceling}
                style={({ pressed }) => [
                  styles.cancelPlanBtn,
                  { borderColor: theme.colors.borderLight },
                  pressed && { opacity: 0.7 },
                ]}
              >
                {isCanceling ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.textSecondary}
                  />
                ) : (
                  <Text
                    style={[
                      styles.cancelPlanBtnText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Cancel Auto-Renewal
                  </Text>
                )}
              </Pressable>
            )}
          </GlassCard>
        )}

        {/* Hero & Switchers */}
        <View style={styles.heroSection}>
          <View
            style={[
              styles.heroPill,
              {
                backgroundColor: `${theme.colors.primary}18`,
                borderColor: `${theme.colors.primary}30`,
              },
            ]}
          >
            <AppIcon name="sparkles" size={13} color={theme.colors.primary} />
            <Text
              style={[styles.heroPillText, { color: theme.colors.primary }]}
            >
              POWERFUL TRAVEL ACCOUNTING
            </Text>
          </View>
          <Text style={[styles.heroTitle, { color: theme.colors.textPrimary }]}>
            Compare Membership Plans
          </Text>
          <Text style={[styles.heroSub, { color: theme.colors.textSecondary }]}>
            Online purchases are unavailable in this release. Your existing plan
            benefits remain unchanged. Prices are for comparison only.
          </Text>

          {/* Switchers Row: Billing Cycle & Currency */}
          <View style={styles.switchersRow}>
            {/* Monthly / Yearly Toggle */}
            <View
              style={[
                styles.cycleToggleContainer,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.06)'
                    : 'rgba(0,0,0,0.04)',
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setBillingCycle('month');
                }}
                style={[
                  styles.cycleTab,
                  billingCycle === 'month' && [
                    styles.cycleTabActive,
                    { backgroundColor: theme.colors.surface },
                  ],
                ]}
              >
                <Text
                  style={[
                    styles.cycleTabText,
                    {
                      color:
                        billingCycle === 'month'
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  Monthly
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.selection();
                  setBillingCycle('year');
                }}
                style={[
                  styles.cycleTab,
                  billingCycle === 'year' && [
                    styles.cycleTabActive,
                    { backgroundColor: theme.colors.surface },
                  ],
                ]}
              >
                <Text
                  style={[
                    styles.cycleTabText,
                    {
                      color:
                        billingCycle === 'year'
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  Yearly
                </Text>
              </Pressable>
            </View>

            {/* Currency Selector */}
            <View
              style={[
                styles.currencyToggleContainer,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.06)'
                    : 'rgba(0,0,0,0.04)',
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setCurrency('INR');
                }}
                style={[
                  styles.currencyTab,
                  currency === 'INR' && [
                    styles.cycleTabActive,
                    { backgroundColor: theme.colors.surface },
                  ],
                ]}
              >
                <Text
                  style={[
                    styles.currencyTabText,
                    {
                      color:
                        currency === 'INR'
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  ₹ INR
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setCurrency('USD');
                }}
                style={[
                  styles.currencyTab,
                  currency === 'USD' && [
                    styles.cycleTabActive,
                    { backgroundColor: theme.colors.surface },
                  ],
                ]}
              >
                <Text
                  style={[
                    styles.currencyTabText,
                    {
                      color:
                        currency === 'USD'
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  $ USD
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Dynamic Plan Cards Grid */}
        {plansLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text
              style={[
                styles.loadingText,
                { color: theme.colors.textSecondary },
              ]}
            >
              Loading available membership tiers...
            </Text>
          </View>
        ) : (
          <View style={styles.cardsGrid}>
            {plans.map(plan => {
              const isCurrent = plan.key === currentPlanKey;
              const isPro = plan.key === 'pro';
              const isSuper = plan.key === 'super_pro';

              // Reference pricing only; no invented currency tier or discount.
              let displayPrice = 'Price unavailable';
              let periodSuffix = '';
              const pricing = plan.pricing;
              const tier = pricing.tiers?.[currency];
              const baseMatches = pricing.currency?.toUpperCase() === currency;
              const tierMatches = tier?.currency?.toUpperCase() === currency;
              const isFree =
                pricing.billingInterval === 'free' && pricing.amount === 0;
              const amount = isFree
                ? 0
                : tierMatches
                  ? billingCycle === 'year'
                    ? tier?.yearlyAmount
                    : tier?.amount
                  : baseMatches
                    ? billingCycle === 'year'
                      ? (pricing.yearlyAmount ??
                        (pricing.billingInterval === 'year'
                          ? pricing.amount
                          : undefined))
                      : pricing.billingInterval === 'month'
                        ? pricing.amount
                        : undefined
                    : undefined;
              if (
                typeof amount === 'number' &&
                Number.isFinite(amount) &&
                amount >= 0
              ) {
                displayPrice =
                  amount === 0
                    ? 'Free'
                    : `${currency === 'INR' ? '₹' : '$'}${amount}`;
                if (amount > 0)
                  periodSuffix = billingCycle === 'year' ? '/yr' : '/mo';
              }

              return (
                <GlassCard
                  key={plan.key}
                  style={[
                    styles.planCard,
                    {
                      borderColor: isCurrent
                        ? theme.colors.primary
                        : theme.colors.borderLight,
                    },
                    isPro &&
                      !isCurrent && {
                        borderColor: `${theme.colors.primary}70`,
                      },
                    isSuper &&
                      !isCurrent && {
                        borderColor: `${theme.colors.success}60`,
                      },
                  ]}
                  intensity={theme.isDark ? 22 : 35}
                >
                  {isPro && (
                    <View
                      style={[
                        styles.popularBadge,
                        { backgroundColor: theme.colors.primary },
                      ]}
                    >
                      <Text style={styles.popularBadgeText}>MOST POPULAR</Text>
                    </View>
                  )}

                  <View style={styles.planCardHeader}>
                    <Text
                      style={[
                        styles.planCardName,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {plan.name}
                    </Text>
                    <Text
                      style={[
                        styles.planCardDesc,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      {plan.description}
                    </Text>

                    <View style={styles.priceRow}>
                      <Text
                        style={[
                          styles.priceAmount,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {displayPrice}
                      </Text>
                      {periodSuffix !== '' && (
                        <Text
                          style={[
                            styles.pricePeriod,
                            { color: theme.colors.textSecondary },
                          ]}
                        >
                          {periodSuffix}
                        </Text>
                      )}
                    </View>
                  </View>

                  <View style={styles.divider} />

                  {/* Highlights */}
                  <View style={styles.featureList}>
                    <View style={styles.featureRow}>
                      <AppIcon
                        name="map-pin"
                        size={14}
                        color={theme.colors.primary}
                      />
                      <Text
                        style={[
                          styles.featureText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {formatLimit(plan.limits?.trips)}
                      </Text>
                    </View>

                    <View style={styles.featureRow}>
                      <AppIcon
                        name="users"
                        size={14}
                        color={theme.colors.primary}
                      />
                      <Text
                        style={[
                          styles.featureText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {formatLimit(plan.limits?.peoplePerTrip)}
                      </Text>
                    </View>

                    <View style={styles.featureRow}>
                      <AppIcon
                        name="navigation"
                        size={14}
                        color={theme.colors.primary}
                      />
                      <Text
                        style={[
                          styles.featureText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {formatLimit(plan.limits?.stopsPerTrip)}
                      </Text>
                    </View>

                    <View style={styles.featureRow}>
                      <AppIcon
                        name="camera"
                        size={14}
                        color={theme.colors.success}
                      />
                      <Text
                        style={[
                          styles.featureText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {plan.limits?.monthlyReceiptOCR?.unlimited
                          ? 'Unlimited AI Receipt Scans'
                          : `${plan.limits?.monthlyReceiptOCR?.value || 3} AI Receipt Scans/mo`}
                      </Text>
                    </View>

                    {plan.features?.advanced_analytics && (
                      <View style={styles.featureRow}>
                        <AppIcon
                          name="bar-chart-2"
                          size={14}
                          color={theme.colors.success}
                        />
                        <Text
                          style={[
                            styles.featureText,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          Advanced Analytics & Insights
                        </Text>
                      </View>
                    )}

                    {plan.features?.custom_trip_cover && (
                      <View style={styles.featureRow}>
                        <AppIcon
                          name="image"
                          size={14}
                          color={theme.colors.success}
                        />
                        <Text
                          style={[
                            styles.featureText,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          Custom Trip Covers & Wallpapers
                        </Text>
                      </View>
                    )}

                    {plan.features?.priority_support && (
                      <View style={styles.featureRow}>
                        <AppIcon
                          name="award"
                          size={14}
                          color={theme.colors.warning}
                        />
                        <Text
                          style={[
                            styles.featureText,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          Priority 24/7 Dedicated Support
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Membership status, not a dead purchase action. */}
                  <View
                    style={[
                      styles.ctaBtn,
                      styles.ctaBtnCurrent,
                      { borderColor: theme.colors.borderLight },
                    ]}
                  >
                    <Text
                      style={[
                        styles.ctaBtnText,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      {isCurrent ? 'Current Plan' : 'Purchases unavailable'}
                    </Text>
                  </View>
                </GlassCard>
              );
            })}
          </View>
        )}

        {/* Feature Comparison Table */}
        <View style={styles.comparisonSection}>
          <Text
            style={[
              styles.comparisonTitle,
              { color: theme.colors.textPrimary },
            ]}
          >
            Detailed Plan Comparison
          </Text>

          <GlassCard
            style={[
              styles.tableCard,
              { borderColor: theme.colors.borderLight },
            ]}
            intensity={20}
          >
            <View
              style={[
                styles.tableRow,
                styles.tableHeaderRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[
                  styles.colFeature,
                  styles.tableHeaderText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                CAPABILITY
              </Text>
              {plans.map(p => (
                <Text
                  key={p.key}
                  style={[
                    styles.colPlan,
                    styles.tableHeaderText,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {p.name.split(' ')[0]}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.tableRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[styles.colFeature, { color: theme.colors.textPrimary }]}
              >
                Trip Capacity
              </Text>
              {plans.map(p => (
                <Text
                  key={p.key}
                  style={[
                    styles.colPlan,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {p.limits?.trips?.unlimited
                    ? '∞'
                    : (p.limits?.trips?.value ?? '—')}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.tableRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[styles.colFeature, { color: theme.colors.textPrimary }]}
              >
                People / Trip
              </Text>
              {plans.map(p => (
                <Text
                  key={p.key}
                  style={[
                    styles.colPlan,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {p.limits?.peoplePerTrip?.unlimited
                    ? '∞'
                    : (p.limits?.peoplePerTrip?.value ?? '—')}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.tableRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[styles.colFeature, { color: theme.colors.textPrimary }]}
              >
                Stops / Itinerary
              </Text>
              {plans.map(p => (
                <Text
                  key={p.key}
                  style={[
                    styles.colPlan,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {p.limits?.stopsPerTrip?.unlimited
                    ? '∞'
                    : (p.limits?.stopsPerTrip?.value ?? '—')}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.tableRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[styles.colFeature, { color: theme.colors.textPrimary }]}
              >
                AI Receipt OCR
              </Text>
              {plans.map(p => (
                <Text
                  key={p.key}
                  style={[
                    styles.colPlan,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {p.limits?.monthlyReceiptOCR?.unlimited
                    ? '∞'
                    : `${p.limits?.monthlyReceiptOCR?.value || 3}/mo`}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.tableRow,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Text
                style={[styles.colFeature, { color: theme.colors.textPrimary }]}
              >
                Deep Analytics
              </Text>
              {plans.map(p => (
                <View key={p.key} style={styles.colPlanCenter}>
                  <AppIcon
                    name={p.features?.advanced_analytics ? 'check' : 'x'}
                    size={14}
                    color={
                      p.features?.advanced_analytics
                        ? theme.colors.success
                        : theme.colors.textTertiary
                    }
                  />
                </View>
              ))}
            </View>

            <View style={styles.tableRow}>
              <Text
                style={[styles.colFeature, { color: theme.colors.textPrimary }]}
              >
                Priority Support
              </Text>
              {plans.map(p => (
                <View key={p.key} style={styles.colPlanCenter}>
                  <AppIcon
                    name={p.features?.priority_support ? 'check' : 'x'}
                    size={14}
                    color={
                      p.features?.priority_support
                        ? theme.colors.warning
                        : theme.colors.textTertiary
                    }
                  />
                </View>
              ))}
            </View>
          </GlassCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 20,
  },
  currentPlanBanner: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    gap: 12,
  },
  currentPlanTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusIndicatorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  currentPlanLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  subscriptionStatusTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  subscriptionStatusText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  currentPlanDetails: {
    gap: 2,
  },
  currentPlanName: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  currentPlanExpiry: {
    fontSize: 12.5,
    marginTop: 2,
  },
  usageContainer: {
    gap: 6,
    marginTop: 4,
  },
  usageLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  usageLabelText: {
    fontSize: 12,
    fontWeight: '600',
  },
  usageValueText: {
    fontSize: 12,
    fontWeight: '700',
  },
  usageProgressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  usageProgressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  cancelPlanBtn: {
    borderWidth: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  cancelPlanBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroSection: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.5,
    marginTop: 4,
  },
  heroSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 340,
  },
  switchersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  cycleToggleContainer: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
  },
  cycleTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  cycleTabActive: {
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0,0,0,0.06)' } as any,
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 3,
        elevation: 2,
      },
    }),
  },
  cycleTabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  currencyToggleContainer: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
  },
  currencyTab: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  currencyTabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  loadingBox: {
    padding: 40,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  cardsGrid: {
    gap: 16,
  },
  planCard: {
    borderRadius: 22,
    padding: 20,
    borderWidth: 1.5,
    gap: 16,
    overflow: 'hidden',
  },
  popularBadge: {
    position: 'absolute',
    top: 14,
    right: 14,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  popularBadgeText: {
    color: '#FFF',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  planCardHeader: {
    gap: 4,
  },
  planCardName: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  planCardDesc: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 8,
  },
  priceAmount: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  pricePeriod: {
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 3,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(150, 150, 150, 0.2)',
  },
  featureList: {
    gap: 10,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  featureText: {
    fontSize: 13,
    fontWeight: '600',
  },
  ctaBtn: {
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  ctaBtnCurrent: {
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  ctaBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  comparisonSection: {
    marginTop: 10,
    gap: 12,
  },
  comparisonTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  tableCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableHeaderRow: {
    backgroundColor: 'rgba(150, 150, 150, 0.05)',
  },
  tableHeaderText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  colFeature: {
    flex: 1.5,
    fontSize: 12.5,
    fontWeight: '600',
  },
  colPlan: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
  },
  colPlanCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
