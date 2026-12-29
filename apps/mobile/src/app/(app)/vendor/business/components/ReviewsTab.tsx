import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../../../../../components/ui/CompactFilterToolbar';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import {
  Card,
  EmptyState,
  SectionHeader,
  StatusChip,
} from '../../../../../components/ui';
import { BusinessReview } from '../../../../../types/local.types';
import { formatDate } from '../../../../../utils/formatters';
import { haptics } from '../../../../../utils/haptics';

interface ReviewsTabProps {
  reviews: BusinessReview[];
  onReply: (review: BusinessReview) => void;
}

type ReviewFilterKey = 'ALL' | 'UNREPLIED' | 'REPLIED' | 'VERIFIED';

function getReplyText(rev: BusinessReview): string {
  if (typeof rev.vendorReply === 'string') return rev.vendorReply;
  return (rev.vendorReply as any)?.replyText || '';
}

export function ReviewsTab({ reviews, onReply }: ReviewsTabProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<ReviewFilterKey>('ALL');

  const safeReviews: BusinessReview[] = useMemo(() => {
    if (Array.isArray(reviews)) return reviews.filter(Boolean);
    const raw = reviews as any;
    if (Array.isArray(raw?.reviews)) return raw.reviews.filter(Boolean);
    if (Array.isArray(raw?.data)) return raw.data.filter(Boolean);
    return [];
  }, [reviews]);

  const metrics = useMemo(() => {
    const total = safeReviews.length;
    const sum = safeReviews.reduce(
      (acc, r) => acc + (Number(r.rating) || 0),
      0,
    );
    const avg = total > 0 ? (sum / total).toFixed(1) : '—';
    const verified = safeReviews.filter(
      r => String(r.provenance || '').toUpperCase() === 'VERIFIED_BOOKING',
    ).length;
    const replied = safeReviews.filter(
      r => getReplyText(r).trim().length > 0,
    ).length;
    const unreplied = total - replied;
    const responseRate = total > 0 ? Math.round((replied / total) * 100) : 0;
    return { total, avg, verified, replied, unreplied, responseRate };
  }, [safeReviews]);

  const filteredReviews = useMemo(() => {
    return safeReviews.filter(r => {
      const reply = getReplyText(r).trim();
      const isVerified =
        String(r.provenance || '').toUpperCase() === 'VERIFIED_BOOKING';
      if (filter === 'UNREPLIED') return reply.length === 0;
      if (filter === 'REPLIED') return reply.length > 0;
      if (filter === 'VERIFIED') return isVerified;
      return true;
    });
  }, [safeReviews, filter]);

  return (
    <View style={styles.container}>
      {/* Summary Header Card */}
      <Card variant="outlined" padding={16}>
        <SectionHeader
          title="Guest Reviews & Reputation"
          subtitle="Reply quickly to boost traveler confidence"
        />

        <View style={styles.summaryRow}>
          <View style={styles.avgBox}>
            <View style={styles.avgTopRow}>
              <AppIcon name="star" size={20} color={theme.colors.warning} />
              <Text
                style={[styles.avgValue, { color: theme.colors.textPrimary }]}
              >
                {metrics.avg}
              </Text>
            </View>
            <Text
              style={[styles.avgLabel, { color: theme.colors.textSecondary }]}
            >
              {metrics.total} review{metrics.total === 1 ? '' : 's'}
            </Text>
          </View>

          <View
            style={[styles.divider, { backgroundColor: theme.colors.border }]}
          />

          <View style={styles.statsCol}>
            <View style={styles.statLine}>
              <Text
                style={[styles.statKey, { color: theme.colors.textSecondary }]}
              >
                Verified stays
              </Text>
              <Text
                style={[styles.statVal, { color: theme.colors.textPrimary }]}
              >
                {metrics.verified}
              </Text>
            </View>
            <View style={styles.statLine}>
              <Text
                style={[styles.statKey, { color: theme.colors.textSecondary }]}
              >
                Needs reply
              </Text>
              <Text
                style={[
                  styles.statVal,
                  {
                    color:
                      metrics.unreplied > 0
                        ? theme.colors.warning
                        : theme.colors.positive,
                  },
                ]}
              >
                {metrics.unreplied}
              </Text>
            </View>
            <View style={styles.statLine}>
              <Text
                style={[styles.statKey, { color: theme.colors.textSecondary }]}
              >
                Response rate
              </Text>
              <Text
                style={[styles.statVal, { color: theme.colors.businessAccent }]}
              >
                {metrics.responseRate}%
              </Text>
            </View>
          </View>
        </View>
      </Card>

      {safeReviews.length > 0 && (
        <CompactFilterToolbar
          activeCount={filter === 'ALL' ? 0 : 1}
          onReset={() => setFilter('ALL')}
          title="Review filters"
        >
          <CompactFilterGroup<ReviewFilterKey>
            label="Review status"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'ALL', label: `All (${metrics.total})` },
              { id: 'UNREPLIED', label: `Needs Reply (${metrics.unreplied})` },
              { id: 'REPLIED', label: `Replied (${metrics.replied})` },
              { id: 'VERIFIED', label: `Verified (${metrics.verified})` },
            ]}
          />
        </CompactFilterToolbar>
      )}

      {/* Reviews List */}
      {filteredReviews.length === 0 ? (
        <EmptyState
          icon="message-square"
          title={
            safeReviews.length === 0
              ? 'No guest reviews yet'
              : 'No reviews match this filter'
          }
          description={
            safeReviews.length === 0
              ? 'Reviews appear here automatically after travelers complete stays or visits.'
              : 'Switch filters above to view other traveler reviews.'
          }
          actionLabel={filter !== 'ALL' ? 'Show All Reviews' : undefined}
          onAction={filter !== 'ALL' ? () => setFilter('ALL') : undefined}
        />
      ) : (
        filteredReviews.map((rev, idx) => {
          const replyText = getReplyText(rev).trim();
          const isVerified =
            String(rev.provenance || '').toUpperCase() === 'VERIFIED_BOOKING';

          return (
            <Card key={rev.id || idx} variant="outlined" padding={16}>
              <View style={styles.cardHeader}>
                <View style={styles.ratingRow}>
                  <AppIcon name="star" size={15} color={theme.colors.warning} />
                  <Text
                    style={[
                      styles.ratingText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {Number(rev.rating).toFixed(1)}
                  </Text>
                  {rev.createdAt ? (
                    <Text
                      style={[
                        styles.dateText,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      · {formatDate(rev.createdAt)}
                    </Text>
                  ) : null}
                </View>

                <StatusChip
                  variant={isVerified ? 'verified' : 'neutral'}
                  label={isVerified ? 'Verified Stay' : 'Direct Review'}
                />
              </View>

              {rev.title ? (
                <Text
                  style={[
                    styles.reviewTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {rev.title}
                </Text>
              ) : null}

              {rev.comment ? (
                <Text
                  style={[
                    styles.commentText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  “{rev.comment}”
                </Text>
              ) : null}

              {replyText ? (
                <View
                  style={[
                    styles.replyBox,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <View style={styles.replyHeader}>
                    <AppIcon
                      name="corner-down-right"
                      size={13}
                      color={theme.colors.businessAccent}
                    />
                    <Text
                      style={[
                        styles.replyTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Your Reply
                    </Text>
                    <Pressable
                      onPress={() => {
                        haptics.light();
                        onReply(rev);
                      }}
                      hitSlop={8}
                    >
                      <Text
                        style={[
                          styles.editReplyLink,
                          { color: theme.colors.businessAccent },
                        ]}
                      >
                        Edit
                      </Text>
                    </Pressable>
                  </View>
                  <Text
                    style={[
                      styles.replyText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {replyText}
                  </Text>
                </View>
              ) : (
                <Pressable
                  onPress={() => {
                    haptics.light();
                    onReply(rev);
                  }}
                  style={[
                    styles.replyBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.businessAccent,
                    },
                  ]}
                >
                  <AppIcon
                    name="corner-down-right"
                    size={13}
                    color={theme.colors.businessAccent}
                  />
                  <Text
                    style={[
                      styles.replyBtnText,
                      { color: theme.colors.businessAccent },
                    ]}
                  >
                    Post Official Reply
                  </Text>
                </Pressable>
              )}
            </Card>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avgBox: {
    alignItems: 'center',
    minWidth: 80,
  },
  avgTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avgValue: {
    fontSize: 28,
    fontWeight: '800',
  },
  avgLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    width: 1,
    height: 52,
  },
  statsCol: {
    flex: 1,
    gap: 6,
  },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statKey: {
    fontSize: 13,
  },
  statVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  ratingText: {
    fontSize: 14,
    fontWeight: '800',
  },
  dateText: {
    fontSize: 12,
  },
  reviewTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 8,
  },
  commentText: {
    fontSize: 14,
    marginTop: 6,
    lineHeight: 20,
  },
  replyBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  replyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  replyTitle: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  editReplyLink: {
    fontSize: 12,
    fontWeight: '700',
  },
  replyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  replyBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
  },
  replyBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
