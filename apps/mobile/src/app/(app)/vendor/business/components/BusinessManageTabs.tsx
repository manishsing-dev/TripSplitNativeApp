import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../../../providers/ThemeProvider';
import {
  BottomSheet,
  ChecklistRow,
  SegmentedTabs,
  SegmentedTabItem,
} from '../../../../../components/ui';

export type VendorManageTabKey =
  | 'OVERVIEW'
  | 'PROFILE'
  | 'SERVICES'
  | 'PHOTOS'
  | 'AVAILABILITY'
  | 'OFFERS'
  | 'REVIEWS'
  | 'BOOKINGS'
  | 'LEADS'
  | 'TEAM'
  | 'SUPPORT'
  | 'SETTINGS';

interface BusinessManageTabsProps {
  activeTab: VendorManageTabKey;
  onSelectTab: (tab: VendorManageTabKey) => void;
  counts: {
    services?: number;
    offers?: number;
    photos?: number;
    reviews?: number;
    bookings?: number;
    reservations?: number;
    leads?: number;
  };
  onPreviewAsTraveler?: () => void;
}

export function BusinessManageTabs({
  activeTab,
  onSelectTab,
  counts,
  onPreviewAsTraveler,
}: BusinessManageTabsProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryTabs: SegmentedTabItem<VendorManageTabKey>[] = [
    { key: 'OVERVIEW', label: 'Overview' },
    { key: 'BOOKINGS', label: 'Bookings', count: counts.bookings },
    { key: 'PROFILE', label: 'Profile' },
    { key: 'SERVICES', label: 'Services', count: counts.services },
    { key: 'PHOTOS', label: 'Photos', count: counts.photos },
    { key: 'AVAILABILITY', label: 'Availability' },
    { key: 'OFFERS', label: 'Offers', count: counts.offers },
    { key: 'REVIEWS', label: 'Reviews', count: counts.reviews },
    { key: 'SETTINGS', label: 'Settings' },
  ];

  const moreSections: Array<{
    key: VendorManageTabKey;
    label: string;
    subtitle: string;
  }> = [
    {
      key: 'LEADS',
      label: 'Traveler Activity & Leads',
      subtitle: `${counts.leads ?? 0} call, WhatsApp & direction clicks`,
    },
    {
      key: 'TEAM',
      label: 'Team & Staff Roles',
      subtitle: 'Invite managers & front-desk staff with scoped permissions',
    },
    {
      key: 'SUPPORT',
      label: 'Support & Disputes',
      subtitle: 'Open tickets for KYC, payouts, services, or booking issues',
    },
    {
      key: 'AVAILABILITY',
      label: 'Availability, Pricing & Time Slots',
      subtitle: 'Block dates, seasonal rates & time-slot seat capacity',
    },
    {
      key: 'SETTINGS',
      label: 'Verification & Business Settings',
      subtitle: 'KYC expiry upload, pause business & operational status',
    },
  ];

  return (
    <>
      <View style={styles.container}>
        <SegmentedTabs<VendorManageTabKey>
          tabs={primaryTabs}
          activeKey={activeTab}
          onChange={onSelectTab}
          moreLabel="More"
          onMorePress={() => setMoreOpen(true)}
        />
      </View>

      <BottomSheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More Sections"
        subtitle="Jump straight to any business tool"
        snapPoints={['65%', '85%']}
        scrollable
        testID="business-manage-more-sheet"
      >
        <View style={styles.sheetList}>
          {moreSections.map((sec, idx) => (
            <ChecklistRow
              key={sec.key}
              completed={activeTab === sec.key}
              label={sec.label}
              subtitle={sec.subtitle}
              actionLabel={activeTab === sec.key ? 'Active' : 'Open'}
              onPress={() => {
                setMoreOpen(false);
                onSelectTab(sec.key);
              }}
              showDivider={
                idx < moreSections.length - 1 || !!onPreviewAsTraveler
              }
            />
          ))}

          {onPreviewAsTraveler && (
            <ChecklistRow
              label="Preview as Traveler"
              subtitle="See how travelers view your public business page"
              actionLabel="Open"
              onPress={() => {
                setMoreOpen(false);
                onPreviewAsTraveler();
              }}
              showDivider
            />
          )}

          <ChecklistRow
            label="Organization & Brand Profile"
            subtitle="Edit parent legal entity, slug & linked portfolio"
            actionLabel="Manage"
            onPress={() => {
              setMoreOpen(false);
              router.push('/(app)/vendor/organization' as any);
            }}
            showDivider
          />

          <ChecklistRow
            label="Payouts & Wallet Ledger"
            subtitle="Review recorded balances and payout history"
            actionLabel="Open"
            onPress={() => {
              setMoreOpen(false);
              router.push('/(app)/vendor/payouts' as any);
            }}
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 8,
  },
  sheetList: {
    marginTop: 4,
    paddingBottom: 12,
  },
});
