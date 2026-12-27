import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { BusinessThemeScope } from '@tripsplit/design-system';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  useUpdateVendorOrganization,
  useVendorOrganization,
} from '../../../hooks/useLocal';
import { usersApi } from '../../../services/api/users.api';
import {
  Card,
  ChecklistRow,
  EmptyState,
  RetryErrorState,
  SectionHeader,
  Skeleton,
  StatCard,
  StatusChip,
} from '../../../components/ui';
import AppIcon from '../../../components/common/AppIcon';
import { appAlert } from '../../../utils/dialog';
import { normalizeApiError } from '../../../utils/error';
import { haptics } from '../../../utils/haptics';
import { showToast } from '../../../utils/toast';
import type { Business } from '../../../types/local.types';

export default function VendorOrganizationScreen() {
  return (
    <BusinessThemeScope>
      <VendorOrganizationInner />
    </BusinessThemeScope>
  );
}

function VendorOrganizationInner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {
    data: org,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useVendorOrganization();
  const updateMutation = useUpdateVendorOrganization();

  const [legalName, setLegalName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [yearsActive, setYearsActive] = useState('1');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  useEffect(() => {
    if (!org) return;
    setLegalName(org.legalName || '');
    setDisplayName(org.displayName || '');
    setBio(org.bio || '');
    setLogoUrl(org.logoUrl || '');
    setYearsActive(org.yearsActive != null ? String(org.yearsActive) : '1');
  }, [org]);

  const handlePickLogo = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setIsUploadingLogo(true);
        const res = await usersApi.uploadProfilePicture(result.assets[0].uri);
        const uploadedUrl = res.data?.photoURL || res.data?.url;
        if (uploadedUrl) {
          setLogoUrl(uploadedUrl);
          showToast.success('Brand logo uploaded');
        }
      }
    } catch (err: any) {
      appAlert('Upload Failed', normalizeApiError(err).message);
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    if (!displayName.trim() && !legalName.trim()) {
      appAlert(
        'Organization Name Required',
        'Enter your public display name or registered legal name.',
      );
      return;
    }

    const parsedYears = parseInt(yearsActive, 10);
    haptics.medium();
    try {
      await updateMutation.mutateAsync({
        legalName: (legalName.trim() || displayName.trim()).slice(0, 120),
        displayName: (displayName.trim() || legalName.trim()).slice(0, 120),
        bio: bio.trim() || null,
        logoUrl: logoUrl.trim() || null,
        yearsActive:
          Number.isFinite(parsedYears) && parsedYears >= 0 ? parsedYears : 1,
      });
      haptics.success();
      showToast.success('Organization profile saved');
    } catch (err: any) {
      appAlert('Save Failed', normalizeApiError(err).message);
    }
  };

  const linkedBusinesses: Business[] = Array.isArray(org?.businesses)
    ? org.businesses
    : [];

  const isVerified =
    String(org?.legalStatus || '').toUpperCase() === 'VERIFIED' ||
    String(org?.kycState || '').toUpperCase() === 'APPROVED_LIVE';

  const inputStyle = [
    styles.input,
    {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      color: theme.colors.textPrimary,
    },
  ];

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 12) + 6,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            haptics.light();
            router.back();
          }}
          hitSlop={10}
          style={[
            styles.backBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <AppIcon
            name="arrow-left"
            size={18}
            color={theme.colors.textPrimary}
          />
        </Pressable>

        <View style={styles.headerTextCol}>
          <Text
            style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            Brand & Organization
          </Text>
          <Text
            style={[styles.headerSub, { color: theme.colors.textSecondary }]}
            numberOfLines={1}
          >
            Parent operator profile & portfolio metrics
          </Text>
        </View>

        <StatusChip
          variant={isVerified ? 'verified' : 'under_review'}
          label={isVerified ? 'Verified' : org?.legalStatus || 'Draft'}
        />
      </View>

      {isLoading && !org ? (
        <View style={styles.content}>
          <Skeleton height={110} borderRadius={16} />
          <Skeleton height={260} borderRadius={16} />
        </View>
      ) : error && !org ? (
        <View style={styles.errorWrap}>
          <RetryErrorState
            title="Could not load organization"
            message={normalizeApiError(error).message}
            onRetry={() => refetch()}
            isRetrying={isRefetching}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24) + 32 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={theme.colors.businessAccent}
              colors={[theme.colors.businessAccent]}
            />
          }
        >
          {/* SLA & Reliability Telemetry */}
          <View style={styles.kpiRow}>
            <StatCard
              icon="shield"
              title="Reliability"
              amount={
                typeof org?.reliabilityScore === 'number' &&
                Number.isFinite(org.reliabilityScore)
                  ? `${Math.round(org.reliabilityScore)}%`
                  : '—'
              }
              currency=""
              subtitle={
                typeof org?.reliabilityScore === 'number' &&
                Number.isFinite(org.reliabilityScore)
                  ? 'Fulfillment score'
                  : 'Score unavailable'
              }
              variant={
                (org?.reliabilityScore ?? -1) >= 85 ? 'success' : 'warning'
              }
              style={{ flex: 1 }}
            />
            <StatCard
              icon="star"
              title="Org Rating"
              amount={
                org?.aggregateRating
                  ? `${org.aggregateRating.toFixed(1)} ★`
                  : 'New'
              }
              currency=""
              subtitle={`${org?.totalVerifiedReviews ?? 0} verified review(s)`}
              style={{ flex: 1 }}
            />
          </View>

          {/* Public Storefront Portfolio Preview Link */}
          {org?.slug ? (
            <Card variant="outlined" padding={14}>
              <ChecklistRow
                completed={isVerified}
                label={`Public Operator Page: /org/${org.slug}`}
                subtitle={`${linkedBusinesses.length} linked propert${
                  linkedBusinesses.length === 1 ? 'y' : 'ies'
                } · Region ${org.regionCode || 'IN'}`}
                actionLabel="Preview"
                onPress={() => {
                  haptics.light();
                  router.push(`/(app)/explore/org/${org.slug}` as any);
                }}
              />
            </Card>
          ) : null}

          {/* Organization Profile Editor */}
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="Operator Brand Details"
              subtitle="Shown across all properties in your organization"
            />

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                PUBLIC DISPLAY NAME *
              </Text>
              <TextInput
                style={inputStyle}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="e.g. Himalayan Eco Retreats"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                REGISTERED LEGAL ENTITY NAME
              </Text>
              <TextInput
                style={inputStyle}
                value={legalName}
                onChangeText={setLegalName}
                placeholder="e.g. Himalayan Hospitality Pvt. Ltd."
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                YEARS OPERATING
              </Text>
              <TextInput
                style={inputStyle}
                value={yearsActive}
                onChangeText={setYearsActive}
                keyboardType="number-pad"
                placeholder="3"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.logoHeader}>
                <Text
                  style={[styles.label, { color: theme.colors.textSecondary }]}
                >
                  BRAND LOGO URL
                </Text>
                <Pressable
                  onPress={handlePickLogo}
                  disabled={isUploadingLogo}
                  style={styles.uploadLinkBtn}
                >
                  <AppIcon
                    name="upload"
                    size={12}
                    color={theme.colors.businessAccent}
                  />
                  <Text
                    style={[
                      styles.uploadLinkText,
                      { color: theme.colors.businessAccent },
                    ]}
                  >
                    {isUploadingLogo ? 'Uploading...' : 'Upload Image'}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                style={inputStyle}
                value={logoUrl}
                onChangeText={setLogoUrl}
                autoCapitalize="none"
                placeholder="https://..."
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                ORGANIZATION BIO
              </Text>
              <TextInput
                style={[inputStyle, styles.textarea]}
                value={bio}
                onChangeText={setBio}
                multiline
                placeholder="Tell travelers about your brand story, standards, and hospitality."
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <Pressable
              onPress={handleSave}
              disabled={updateMutation.isPending}
              style={({ pressed }) => [
                styles.saveBtn,
                { backgroundColor: theme.colors.businessAccent },
                pressed && { opacity: 0.85 },
              ]}
            >
              {updateMutation.isPending ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.businessAccentOn}
                />
              ) : (
                <Text
                  style={[
                    styles.saveBtnText,
                    { color: theme.colors.businessAccentOn },
                  ]}
                >
                  Save Organization Profile
                </Text>
              )}
            </Pressable>
          </Card>

          {/* Linked Properties */}
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="Linked Properties & Listings"
              subtitle="Managed under this operator organization"
              actionLabel="+ Add"
              onActionPress={() =>
                router.push('/(app)/vendor/business/create' as any)
              }
            />

            {linkedBusinesses.length === 0 ? (
              <EmptyState
                icon="business"
                title="No linked businesses yet"
                description="Create your first property or experience listing to link it here."
                actionLabel="Add Business"
                onAction={() =>
                  router.push('/(app)/vendor/business/create' as any)
                }
              />
            ) : (
              linkedBusinesses.map((biz, idx) => (
                <ChecklistRow
                  key={biz.id}
                  completed={
                    String(biz.verificationStatus || '').toUpperCase() ===
                      'VERIFIED' ||
                    String(biz.kycState || '').toUpperCase() === 'APPROVED_LIVE'
                  }
                  label={biz.businessName}
                  subtitle={`${(biz.category || 'business').replace(
                    /_/g,
                    ' ',
                  )} · ${biz.city || 'Location unset'}`}
                  actionLabel="Manage"
                  onPress={() =>
                    router.push(`/(app)/vendor/business/${biz.id}` as any)
                  }
                  showDivider={idx < linkedBusinesses.length - 1}
                />
              ))
            )}
          </Card>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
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
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  errorWrap: {
    flex: 1,
    padding: 16,
    justifyContent: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldGroup: {
    marginBottom: 12,
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  logoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  uploadLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  uploadLinkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  textarea: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  saveBtn: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
