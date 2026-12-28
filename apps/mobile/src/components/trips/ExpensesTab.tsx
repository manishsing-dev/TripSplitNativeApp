// components/trips/ExpensesTab.tsx
import React, { useState, useMemo, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';

// Hooks & Stores
import { useInfiniteTripExpenses, useTrip } from '../../hooks';
import { useTheme } from '../../providers/ThemeProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { haptics } from '../../utils/haptics';
import { useAuthStore } from '../../stores/auth.store';

// UI Components
import GlobalLoader from '../common/GlobalLoader';
import AppIcon from '../common/AppIcon';
import { Card } from '../ui/Card';
import { Typography } from '../ui/Typography';
import { InteractiveWrapper } from '../ui/InteractiveWrapper';

import { generateDashboardUI } from './Expenses/ExpenseMappers';
import { SortOption } from './Expenses/ExpenseMappers';
import { TripFinancialHero } from './Expenses/TripFinancialHero';
import { SettlementOverview } from './Expenses/SettlementOverview';
import { GroupFinancialTimeline } from './Expenses/GroupFinancialTimeline';
import { CategoryFilters } from './Expenses/CategoryFilters';
import { CategoryAnalytics } from './Expenses/CategoryAnalytics';
import { ExpenseTimeline } from './Expenses/ExpenseTimeline';
import type { Theme } from '../../theme';

function ListFooter({
  isFetchingNextPage,
  hasNextPage,
  total,
  onLoadMore,
}: {
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  total: number;
  onLoadMore?: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();

  if (isFetchingNextPage) {
    return (
      <View style={styles.footerLoader}>
        <GlobalLoader
          variant="inline"
          size="small"
          color={theme.colors.accent}
        />
        <Typography variant="caption" weight="bold" color="textSecondary">
          Loading more…
        </Typography>
      </View>
    );
  }
  if (hasNextPage && onLoadMore) {
    return (
      <InteractiveWrapper onPress={onLoadMore}>
        <View
          style={[
            styles.footerEnd,
            {
              paddingVertical: 12,
              backgroundColor: theme.colors.surface,
              borderRadius: 12,
              marginTop: 12,
            },
          ]}
        >
          <AppIcon name="arrow-down" size={14} color={theme.colors.accent} />
          <Typography
            variant="caption"
            weight="bold"
            color="primary"
            style={{ letterSpacing: 0.5, marginLeft: 6 }}
          >
            Load more expenses
          </Typography>
        </View>
      </InteractiveWrapper>
    );
  }
  if (!hasNextPage && total > 0) {
    return (
      <View style={styles.footerEnd}>
        <AppIcon name="circle-check" size={14} color={theme.colors.success} />
        <Typography
          variant="caption"
          weight="bold"
          color="textTertiary"
          style={{ letterSpacing: 0.5, marginLeft: 6 }}
        >
          All {total} expenses loaded
        </Typography>
      </View>
    );
  }
  return null;
}

export default function ExpensesTab({ tripId }: { tripId: string }) {
  const theme = useTheme();
  const styles = useStyles();
  const { isMobile } = useResponsive();
  const [category, setCategory] = useState('all');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const currentUser = useAuthStore(state => state.user);

  const { data: trip } = useTrip(tripId);

  const queryFilter = useMemo(
    () => ({
      ...(category !== 'all' && category !== 'archived' ? { category } : {}),
      ...(category === 'archived' ? { isArchived: true } : {}),
    }),
    [category],
  );

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteTripExpenses(tripId, queryFilter);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const expenses = useMemo(() => {
    if (!data?.pages) return [];
    const seen = new Set<string>();
    const uniqueList: any[] = [];

    for (const page of data.pages) {
      const pageExpenses = (page as any)?.expenses;
      if (Array.isArray(pageExpenses)) {
        for (const exp of pageExpenses) {
          if (!exp) continue;
          const key = String(exp._id || exp.id || exp.clientOperationId || '');
          if (key && !seen.has(key)) {
            seen.add(key);
            uniqueList.push(exp);
          } else if (!key) {
            uniqueList.push(exp);
          }
        }
      }
    }
    return uniqueList;
  }, [data]);

  const userIdentifiers = useMemo(() => {
    const ids = [currentUser?._id, currentUser?.firebaseUid].filter(
      Boolean,
    ) as string[];
    const myMember = trip?.members?.find(
      (m: any) =>
        (currentUser?._id && m.userId === currentUser._id) ||
        (currentUser?.firebaseUid && m.userId === currentUser.firebaseUid) ||
        (currentUser?.email &&
          m.email &&
          m.email.toLowerCase() === currentUser.email.toLowerCase()),
    );
    if (myMember?.userId && !ids.includes(myMember.userId)) {
      ids.push(myMember.userId);
    }
    return ids;
  }, [currentUser, trip?.members]);

  const dashboard = useMemo(() => {
    return generateDashboardUI(expenses, trip, userIdentifiers, sortBy);
  }, [expenses, trip, userIdentifiers, sortBy]);

  const total: number =
    data?.pages?.[data.pages.length - 1]?.pagination?.total ?? 0;

  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (isLoading && !isRefetching) {
    return (
      <View
        style={[styles.loadingContainer, { backgroundColor: 'transparent' }]}
      >
        <GlobalLoader
          variant="inline"
          size="large"
          color={theme.colors.accent}
        />
        <Typography
          variant="bodySm"
          weight="bold"
          color="textSecondary"
          style={{ letterSpacing: 0.5 }}
        >
          Analyzing finances…
        </Typography>
      </View>
    );
  }

  const renderHeader = () => (
    <View style={styles.headerSection}>
      <TripFinancialHero hero={dashboard.hero} />
      <SettlementOverview settlement={dashboard.settlement} />
      <GroupFinancialTimeline tripId={tripId} />
      {category === 'all' && dashboard.analytics.length > 0 && (
        <CategoryAnalytics analytics={dashboard.analytics} />
      )}
      <CategoryFilters
        selectedCategory={category}
        onSelectCategory={setCategory}
        sortBy={sortBy}
        onSelectSort={setSortBy}
      />
    </View>
  );

  const renderEmptyState = () => (
    <Animated.View
      entering={FadeInDown.duration(500).springify()}
      style={styles.emptyContainer}
    >
      <Card variant="outlined" padding={24} style={styles.emptyCard}>
        <View
          style={[
            styles.emptyIconWrap,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderWidth: 1,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <AppIcon name="credit-card" size={32} color={theme.colors.accent} />
        </View>
        <Typography
          variant="h3"
          weight="extrabold"
          color="textPrimary"
          style={{ marginBottom: theme.spacing[2], letterSpacing: -0.5 }}
        >
          No Expenses Found
        </Typography>
        <Typography
          variant="body"
          color="textSecondary"
          align="center"
          style={{ marginBottom: theme.spacing[8], lineHeight: 24 }}
        >
          {category === 'all'
            ? "You haven't added any expenses yet."
            : `No expenses found in the ${category} category.`}
        </Typography>
        {category === 'all' && (
          <InteractiveWrapper
            onPress={() => {
              haptics.medium();
              router.push(`/(app)/trips/${tripId}/add-expense`);
            }}
            hoverElevation
          >
            <View
              style={[
                styles.emptyAddBtn,
                { backgroundColor: theme.colors.accent },
              ]}
            >
              <AppIcon
                name="plus"
                size={16}
                color={theme.colors.accentOn}
                style={{ marginRight: 6 }}
              />
              <Typography
                variant="bodySm"
                weight="extrabold"
                color="accentOn"
                style={{ letterSpacing: 0.5 }}
              >
                Add Your First Expense
              </Typography>
            </View>
          </InteractiveWrapper>
        )}
      </Card>
    </Animated.View>
  );

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <View style={styles.listContent}>
        {renderHeader()}
        {dashboard.isEmpty ? (
          renderEmptyState()
        ) : (
          <ExpenseTimeline groups={dashboard.groups} />
        )}
        <ListFooter
          isFetchingNextPage={isFetchingNextPage}
          hasNextPage={!!hasNextPage}
          total={total}
          onLoadMore={handleEndReached}
        />
      </View>
    </View>
  );
}

const useStyles = () => {
  const theme: Theme = useTheme();
  const { isMobile } = useResponsive();

  return StyleSheet.create({
    container: { flex: 1 },
    listContent: {
      paddingHorizontal: isMobile ? theme.spacing[4] : theme.spacing[6],
      paddingTop: theme.spacing[6],
      paddingBottom: 100,
      width: '100%',
      maxWidth: 800,
      alignSelf: 'center',
    },
    headerSection: {
      marginBottom: theme.spacing[2],
    },

    // Loading & Empty States
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: theme.spacing[4],
      paddingVertical: 100,
    },
    emptyContainer: {
      paddingVertical: theme.spacing[10],
    },
    emptyCard: {
      alignItems: 'center',
      paddingVertical: theme.spacing[14],
      paddingHorizontal: theme.spacing[6],
      borderRadius: theme.borderRadius['4xl'],
      borderWidth: 1,
      borderColor: theme.glass.borderTopColor,
    },
    emptyIconWrap: {
      width: 80,
      height: 80,
      borderRadius: 40,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing[5],
    },
    emptyAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[2],
      paddingHorizontal: theme.spacing[7],
      paddingVertical: theme.spacing[4],
      borderRadius: theme.borderRadius.full,
      ...theme.shadows.md,
    },

    // Pagination Footer
    footerLoader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing[3],
      paddingVertical: theme.spacing[8],
    },
    footerEnd: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing[2],
      paddingVertical: theme.spacing[8],
    },
  });
};
