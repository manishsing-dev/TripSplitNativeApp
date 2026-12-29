import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import { BottomSheet } from './BottomSheet';

interface CompactFilterToolbarProps {
  search?: React.ReactNode;
  children: React.ReactNode;
  activeCount: number;
  onReset: () => void;
  title?: string;
  /** Inline calendar/detail views can intercept closing to clear transient state. */
  onClose?: () => void;
}

/** Shared filter surface. Selections take effect immediately; Done only closes. */
export function CompactFilterToolbar({
  search,
  children,
  activeCount,
  onReset,
  title = 'Filters',
  onClose,
}: CompactFilterToolbarProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );
  const active = activeCount > 0;
  const close = () => {
    setOpen(false);
    onClose?.();
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMounted(false), 300);
  };
  const color = active ? theme.colors.accent : theme.colors.textPrimary;

  return (
    <>
      <View style={styles.row}>
        {search ? <View style={styles.search}>{search}</View> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            active ? `Filters, ${activeCount} active` : 'Filters'
          }
          accessibilityState={{ expanded: open }}
          onPress={() => {
            Keyboard.dismiss();
            if (closeTimer.current) clearTimeout(closeTimer.current);
            setMounted(true);
            setOpen(true);
          }}
          style={({ pressed }) => [
            styles.trigger,
            {
              borderColor: active ? theme.colors.accent : theme.colors.border,
              backgroundColor: theme.colors.surfaceElevated,
            },
            pressed && styles.pressed,
          ]}
        >
          <AppIcon name="sliders-horizontal" size={17} color={color} />
          <Text style={[styles.label, { color }]}>Filters</Text>
          {active && (
            <View
              style={[styles.badge, { backgroundColor: theme.colors.accent }]}
            >
              <Text
                style={[styles.badgeText, { color: theme.colors.accentOn }]}
              >
                {activeCount}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
      {mounted && (
        <BottomSheet
          visible={open}
          onClose={close}
          title={title}
          subtitle="Changes apply immediately"
          snapPoints={['85%', '92%']}
          scrollable
          testID="compact-filter-sheet"
          footer={
            <View style={styles.footer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset filters"
                disabled={!active}
                accessibilityState={{ disabled: !active }}
                onPress={onReset}
                style={[
                  styles.footerButton,
                  { borderColor: theme.colors.border },
                  !active && { opacity: 0.5 },
                ]}
              >
                <Text
                  style={[styles.label, { color: theme.colors.textPrimary }]}
                >
                  Reset
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Done filtering"
                onPress={close}
                style={[
                  styles.footerButton,
                  {
                    borderColor: theme.colors.accent,
                    backgroundColor: theme.colors.accent,
                  },
                ]}
              >
                <Text style={[styles.label, { color: theme.colors.accentOn }]}>
                  Done
                </Text>
              </Pressable>
            </View>
          }
        >
          <View style={styles.groups}>{children}</View>
        </BottomSheet>
      )}
    </>
  );
}

export function CompactFilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string; icon?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      <Text
        accessibilityRole="header"
        style={[styles.groupLabel, { color: theme.colors.textPrimary }]}
      >
        {label}
      </Text>
      <View style={styles.options}>
        {options.map(option => {
          const selected = option.id === value;
          const color = selected
            ? theme.colors.accentOn
            : theme.colors.textPrimary;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.id)}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: selected
                    ? theme.colors.accent
                    : theme.colors.surfaceElevated,
                  borderColor: selected
                    ? theme.colors.accent
                    : theme.colors.border,
                },
                pressed && styles.pressed,
              ]}
            >
              {option.icon && (
                <AppIcon name={option.icon} size={15} color={color} />
              )}
              <Text style={[styles.label, { color }]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  search: { flex: 1, minWidth: 0 },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    flexShrink: 0,
  },
  label: { fontSize: 13, fontWeight: '600' },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  pressed: { opacity: 0.76 },
  groups: { gap: 18, paddingBottom: 8 },
  group: { gap: 8 },
  groupLabel: { fontSize: 14, fontWeight: '700' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  footer: { flexDirection: 'row', gap: 10 },
  footerButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 12,
  },
});
