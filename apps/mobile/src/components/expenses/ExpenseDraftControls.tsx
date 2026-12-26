import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  type TextInputProps,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { CalculatedSplit } from '@tripsplit/domain';
import AppIcon from '../common/AppIcon';
import { GlassCard } from '../ui/GlassCard';
import { useTheme } from '../../providers/ThemeProvider';
import { getCurrencyConfig } from '../../utils/money/money';
import { parseShareWeight } from '../../utils/expenseFormValidation';

const styles = StyleSheet.create({
  // Step Indicator
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  stepDotContainer: { alignItems: 'center' },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotActive: {},
  stepDotCompleted: {},
  stepNumber: { fontSize: 11, fontWeight: '800' },
  stepNumberActive: { color: '#FFF' },
  stepName: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stepNameActive: {},
  stepConnector: {
    flex: 1,
    maxWidth: 40,
    height: 2,
    marginHorizontal: 8,
    marginBottom: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  stepConnectorActive: {},

  // Split Preview
  splitPreviewCardWrapper: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    marginTop: 8,
  },
  splitPreviewCard: { padding: 20 },
  splitPreviewTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 16,
  },
  splitPreviewList: { gap: 4 },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  splitUser: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  splitAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitInitial: { fontSize: 13, fontWeight: '800' },
  splitName: { fontSize: 14, fontWeight: '600' },
  splitPercent: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  splitAmounts: { alignItems: 'flex-end' },
  splitAmount: { fontSize: 14, fontWeight: '800' },
  splitAmountBase: { fontSize: 11, fontWeight: '600', marginTop: 2 },
});

// Preserve intermediate values such as "0.00" while entering the next digit.
export function ExactAmountInput({
  amount,
  currency,
  onAmount,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText'> & {
  amount: number;
  currency: string;
  onAmount: (value: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const digits = getCurrencyConfig(currency).decimals;
  return (
    <TextInput
      {...props}
      value={editing ?? String(amount ?? 0)}
      onBlur={() => setEditing(null)}
      onChangeText={text => {
        if (
          !/^\d*(?:\.\d*)?$/.test(text) ||
          (text.includes('.') &&
            (!digits || text.split('.')[1].length > digits))
        )
          return;
        if (
          text !== '.' &&
          (!Number.isFinite(Number(text)) || Number(text) > 1e12)
        )
          return;
        setEditing(text);
        onAmount(Number(text || 0) || 0);
      }}
    />
  );
}

export function ShareWeightInput({
  weight,
  onWeight,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText'> & {
  weight: number;
  onWeight: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (Number.isFinite(weight) ? String(weight) : '');
  const valid = parseShareWeight(text) !== null;
  const theme = useTheme();
  return (
    <View>
      <TextInput
        {...props}
        value={text}
        keyboardType="decimal-pad"
        onChangeText={raw => {
          setDraft(raw);
          onWeight(parseShareWeight(raw) ?? Number.NaN);
        }}
      />
      {!valid && (
        <Text
          accessibilityRole="alert"
          style={{ color: theme.colors.danger, maxWidth: 120 }}
        >
          Positive weight, up to 3 decimals
        </Text>
      )}
    </View>
  );
}

export function StepIndicator({ currentStep }: { currentStep: number }) {
  const theme = useTheme();
  const steps = ['Details', 'Split', 'Review'];

  return (
    <View style={styles.stepRow}>
      {steps.map((step, index) => {
        const isActive = index === currentStep;
        const isCompleted = index < currentStep;

        return (
          <React.Fragment key={step}>
            <View style={styles.stepDotContainer}>
              <View
                style={[
                  styles.stepDot,
                  isActive && [
                    styles.stepDotActive,
                    { backgroundColor: theme.colors.primary },
                  ],
                  isCompleted && [
                    styles.stepDotCompleted,
                    { backgroundColor: theme.colors.success },
                  ],
                ]}
              >
                {isCompleted ? (
                  <AppIcon name="check" size={12} color="#FFF" />
                ) : (
                  <Text
                    style={[
                      styles.stepNumber,
                      isActive && styles.stepNumberActive,
                    ]}
                  >
                    {index + 1}
                  </Text>
                )}
              </View>
              <Text
                style={[
                  styles.stepName,
                  isActive && [
                    styles.stepNameActive,
                    { color: theme.colors.textPrimary },
                  ],
                ]}
              >
                {step}
              </Text>
            </View>
            {index < steps.length - 1 && (
              <View
                style={[
                  styles.stepConnector,
                  isCompleted && [
                    styles.stepConnectorActive,
                    { backgroundColor: theme.colors.success },
                  ],
                ]}
              />
            )}
          </React.Fragment>
        );
      })}
    </View>
  );
}

export function SplitPreview({
  splits,
  currency,
  baseCurrency,
}: {
  splits: CalculatedSplit[];
  currency: string;
  baseCurrency: string;
}) {
  const theme = useTheme();

  return (
    <Animated.View entering={FadeInDown.duration(400).springify()}>
      <GlassCard
        style={styles.splitPreviewCardWrapper}
        intensity={theme.isDark ? 15 : 8}
      >
        <View style={styles.splitPreviewCard}>
          <Text
            style={[
              styles.splitPreviewTitle,
              { color: theme.colors.textSecondary },
            ]}
          >
            Split Breakdown
          </Text>
          <View style={styles.splitPreviewList}>
            {splits.map((split, index) => (
              <View
                key={index}
                style={[
                  styles.splitRow,
                  index === splits.length - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <View style={styles.splitUser}>
                  <View
                    style={[
                      styles.splitAvatar,
                      { backgroundColor: theme.colors.primaryBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.splitInitial,
                        { color: theme.colors.primary },
                      ]}
                    >
                      {split.displayName?.charAt(0)?.toUpperCase() || '?'}
                    </Text>
                  </View>
                  <View>
                    <Text
                      style={[
                        styles.splitName,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {split.displayName}
                    </Text>
                    {split.percentage !== undefined && split.percentage > 0 && (
                      <Text
                        style={[
                          styles.splitPercent,
                          { color: theme.colors.textTertiary },
                        ]}
                      >
                        {split.percentage}% share
                      </Text>
                    )}
                    {split.shares !== undefined && split.shares > 0 && (
                      <Text
                        style={[
                          styles.splitPercent,
                          { color: theme.colors.textTertiary },
                        ]}
                      >
                        {split.shares} shares
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.splitAmounts}>
                  <Text
                    style={[
                      styles.splitAmount,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {split.amountLocal?.toLocaleString()} {currency}
                  </Text>
                  {currency !== baseCurrency && (
                    <Text
                      style={[
                        styles.splitAmountBase,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      ≈ {split.amountBase?.toLocaleString()} {baseCurrency}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        </View>
      </GlassCard>
    </Animated.View>
  );
}

// ============================================================
