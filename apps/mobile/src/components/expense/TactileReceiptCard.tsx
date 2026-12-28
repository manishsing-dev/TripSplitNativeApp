// src/components/expense/TactileReceiptCard.tsx
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import { Typography } from '../ui/Typography';
import { Badge } from '../ui/Badge';
import { haptics } from '../../utils/haptics';
import type { ReceiptItemAllocation } from '../../utils/receiptItemAllocation';
import { formatAmount } from '../../utils/formatters';

export interface ReceiptLineItem {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  assignedMemberIds: string[];
}

export interface ReceiptMember {
  id: string;
  name: string;
  avatarUrl?: string;
  color?: string;
}

export interface TactileReceiptCardProps {
  merchantName: string;
  dateStr?: string;
  items: ReceiptLineItem[];
  taxAmount?: number;
  tipAmount?: number;
  totalAmount: number;
  currency?: string;
  members: ReceiptMember[];
  onToggleItemMember: (itemId: string, memberId: string) => void;
  onSplitAllEvenly: () => void;
  confidence?: 'HIGH' | 'MEDIUM' | 'LOW';
  itemAllocation: ReceiptItemAllocation;
  itemizedSelected: boolean;
}

const MEMBER_COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
];

export function TactileReceiptCard({
  merchantName,
  dateStr = new Date().toLocaleDateString(),
  items = [],
  taxAmount = 0,
  tipAmount = 0,
  totalAmount,
  currency = 'INR',
  members = [],
  onToggleItemMember,
  onSplitAllEvenly,
  confidence = 'HIGH',
  itemAllocation,
  itemizedSelected,
}: TactileReceiptCardProps) {
  const theme = useTheme();

  // Color lookup for member avatars
  const memberColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    members.forEach((m, idx) => {
      map[m.id] = m.color || MEMBER_COLORS[idx % MEMBER_COLORS.length];
    });
    return map;
  }, [members]);

  // The preview and exact split payload use the identical minor-unit allocation.
  const memberShares = itemAllocation.ok
    ? new Map(
        itemAllocation.shares.map(share => [share.userId, share.amountLocal]),
      )
    : new Map<string, number>();

  return (
    <View style={styles.container}>
      {/* Decorative Serrated Top Edge */}
      <View style={styles.serratedEdge}>
        {Array.from({ length: 22 }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.serratedTooth,
              { backgroundColor: theme.colors.surfaceElevated },
            ]}
          />
        ))}
      </View>

      {/* Main Thermal Receipt Body */}
      <View
        style={[
          styles.receiptBody,
          {
            backgroundColor: theme.colors.surfaceElevated,
            shadowColor: '#000',
            borderColor: theme.colors.border,
          },
        ]}
      >
        {/* Receipt Header */}
        <View style={styles.receiptHeader}>
          <Text
            style={[
              styles.receiptStarHeader,
              { color: theme.colors.textSecondary },
            ]}
          >
            ★ ★ ★ GUEST CHECK ★ ★ ★
          </Text>

          <Typography
            variant="h2"
            weight="bold"
            style={[styles.merchantTitle, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {merchantName || 'LOCAL VENUE'}
          </Typography>

          <View style={styles.receiptSubHeader}>
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary }}
            >
              📅 {dateStr}
            </Typography>
            <View style={styles.confidencePill}>
              <View
                style={[
                  styles.confidenceDot,
                  {
                    backgroundColor:
                      confidence === 'HIGH'
                        ? '#10B981'
                        : confidence === 'MEDIUM'
                          ? '#F59E0B'
                          : '#EF4444',
                  },
                ]}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color:
                    confidence === 'HIGH'
                      ? '#10B981'
                      : confidence === 'MEDIUM'
                        ? '#F59E0B'
                        : '#EF4444',
                  fontSize: 10,
                  marginLeft: 4,
                }}
              >
                AI OCR {confidence}
              </Typography>
            </View>
          </View>
        </View>

        {/* Dashed Separator */}
        <View style={styles.dashedDivider} />

        {/* Quick Action: Split All Evenly */}
        <View style={styles.quickActionRow}>
          <Typography
            variant="caption"
            weight="bold"
            style={{ color: theme.colors.textSecondary }}
          >
            TAP AVATARS TO ASSIGN ITEMS
          </Typography>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              haptics.selection();
              onSplitAllEvenly();
            }}
            style={[
              styles.splitAllBtn,
              {
                backgroundColor: theme.colors.surface,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text style={{ fontSize: 12 }}>⚡</Text>
            <Typography
              variant="caption"
              weight="bold"
              style={{ color: theme.colors.accent, marginLeft: 4 }}
            >
              Split All Evenly
            </Typography>
          </TouchableOpacity>
        </View>

        {/* Line Items List */}
        {items.length > 0 ? (
          <View style={styles.itemsList}>
            {items.map(item => (
              <View key={item.id} style={styles.itemRowWrapper}>
                {/* Item Name & Price */}
                <View style={styles.itemHeaderLine}>
                  <Typography
                    variant="body"
                    weight="medium"
                    style={[
                      styles.itemName,
                      { color: theme.colors.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Typography>
                  <Typography
                    variant="body"
                    weight="bold"
                    style={[
                      styles.itemPrice,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {formatAmount(item.price, currency)}
                  </Typography>
                </View>

                {/* Face-Tap Avatars Bar */}
                <View style={styles.avatarTapBar}>
                  {members.map(member => {
                    const isAssigned = item.assignedMemberIds.includes(
                      member.id,
                    );
                    const color =
                      memberColorMap[member.id] || theme.colors.accent;

                    return (
                      <TouchableOpacity
                        key={member.id}
                        activeOpacity={0.75}
                        onPress={() => {
                          haptics.selection();
                          onToggleItemMember(item.id, member.id);
                        }}
                        style={[
                          styles.avatarPill,
                          isAssigned
                            ? { backgroundColor: color, borderColor: color }
                            : {
                                backgroundColor: theme.colors.surface,
                                borderColor: theme.colors.border,
                              },
                        ]}
                      >
                        <Text
                          style={[
                            styles.avatarInitial,
                            {
                              color: isAssigned
                                ? '#FFFFFF'
                                : theme.colors.textSecondary,
                            },
                          ]}
                        >
                          {member.name.charAt(0).toUpperCase()}
                        </Text>
                        <Typography
                          variant="caption"
                          weight={isAssigned ? 'bold' : 'normal'}
                          style={{
                            color: isAssigned
                              ? '#FFFFFF'
                              : theme.colors.textSecondary,
                            fontSize: 11,
                            marginLeft: 4,
                          }}
                        >
                          {member.name.split(' ')[0]}
                        </Typography>
                        {isAssigned && (
                          <Text
                            style={{
                              fontSize: 10,
                              color: '#fff',
                              marginLeft: 3,
                            }}
                          >
                            ✓
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.noItemsBox}>
            <Typography
              variant="body"
              style={{ color: theme.colors.textSecondary, textAlign: 'center' }}
            >
              Full Bill Total Detected: {formatAmount(totalAmount, currency)}
            </Typography>
            <Typography
              variant="caption"
              style={{
                color: theme.colors.textTertiary,
                textAlign: 'center',
                marginTop: 4,
              }}
            >
              Split equally among all {members.length} trip members.
            </Typography>
          </View>
        )}

        {/* Dashed Separator */}
        <View style={styles.dashedDivider} />

        {/* Bill Calculations */}
        <View style={styles.totalsSection}>
          {taxAmount > 0 && (
            <View style={styles.calcRow}>
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary }}
              >
                Tax & GST
              </Typography>
              <Typography
                variant="caption"
                weight="medium"
                style={{ color: theme.colors.textPrimary }}
              >
                {formatAmount(taxAmount, currency)}
              </Typography>
            </View>
          )}

          {tipAmount > 0 && (
            <View style={styles.calcRow}>
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary }}
              >
                Optional tip
              </Typography>
              <Typography
                variant="caption"
                weight="medium"
                style={{ color: theme.colors.textPrimary }}
              >
                {formatAmount(tipAmount, currency)}
              </Typography>
            </View>
          )}

          <View style={styles.finalTotalRow}>
            <Typography
              variant="h3"
              weight="bold"
              style={{ color: theme.colors.textPrimary }}
            >
              TOTAL BILL
            </Typography>
            <Typography
              variant="h2"
              weight="bold"
              style={{ color: theme.colors.accent }}
            >
              {formatAmount(totalAmount, currency)}
            </Typography>
          </View>
        </View>

        {/* Member Settlement Breakdown Pill Strip */}
        <View style={styles.settlementSection}>
          <Typography
            variant="caption"
            weight="bold"
            style={{ color: theme.colors.textSecondary, marginBottom: 8 }}
          >
            {itemizedSelected
              ? 'ITEM SPLIT · EXACT AMOUNTS'
              : 'ITEM SPLIT PREVIEW · SELECT BY ITEM TO USE'}
          </Typography>

          {!itemAllocation.ok ? (
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary }}
            >
              {itemAllocation.reason}
            </Typography>
          ) : (
            <View style={styles.sharesGrid}>
              {members.map(member => {
                const share = memberShares.get(member.id) ?? 0;
                const color = memberColorMap[member.id] || theme.colors.accent;

                return (
                  <View
                    key={member.id}
                    style={[
                      styles.shareChip,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: color,
                      },
                    ]}
                  >
                    <View
                      style={[styles.shareColorBar, { backgroundColor: color }]}
                    />
                    <View
                      style={{
                        flex: 1,
                        paddingVertical: 6,
                        paddingHorizontal: 8,
                      }}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.textPrimary }}
                        numberOfLines={1}
                      >
                        {member.name.split(' ')[0]}
                      </Typography>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color }}
                      >
                        {formatAmount(share, currency)}
                      </Typography>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* Decorative Serrated Bottom Edge */}
      <View style={styles.serratedEdgeBottom}>
        {Array.from({ length: 22 }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.serratedToothBottom,
              { backgroundColor: theme.colors.surfaceElevated },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 12,
  },
  serratedEdge: {
    flexDirection: 'row',
    width: '100%',
    height: 10,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  serratedTooth: {
    width: 14,
    height: 14,
    transform: [{ rotate: '45deg' }, { translateY: 7 }],
  },
  serratedEdgeBottom: {
    flexDirection: 'row',
    width: '100%',
    height: 10,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  serratedToothBottom: {
    width: 14,
    height: 14,
    transform: [{ rotate: '45deg' }, { translateY: -7 }],
  },
  receiptBody: {
    width: '100%',
    padding: 20,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
  },
  receiptHeader: {
    alignItems: 'center',
    marginBottom: 12,
  },
  receiptStarHeader: {
    fontSize: 10,
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginBottom: 6,
  },
  merchantTitle: {
    textAlign: 'center',
    fontSize: 22,
    letterSpacing: 0.5,
  },
  receiptSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 8,
  },
  confidencePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  confidenceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dashedDivider: {
    width: '100%',
    height: 1,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.4)',
    marginVertical: 14,
  },
  quickActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  splitAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  itemsList: {
    gap: 14,
  },
  itemRowWrapper: {
    paddingVertical: 4,
  },
  itemHeaderLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  itemName: {
    flex: 1,
    fontSize: 15,
  },
  itemPrice: {
    fontSize: 15,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginLeft: 8,
  },
  avatarTapBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  avatarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  avatarInitial: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  noItemsBox: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  totalsSection: {
    gap: 6,
  },
  calcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  finalTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  settlementSection: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.2)',
  },
  sharesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  shareChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    minWidth: '46%',
    flex: 1,
    overflow: 'hidden',
  },
  shareColorBar: {
    width: 5,
    height: '100%',
  },
});
