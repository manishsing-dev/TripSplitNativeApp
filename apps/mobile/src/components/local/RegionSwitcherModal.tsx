import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import {
  getRegionMeta,
  MARKETPLACE_REGIONS,
  MarketplaceRegionCode,
  useRegionStore,
} from '../../stores/region.store';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';

interface RegionSwitcherModalProps {
  visible: boolean;
  onClose: () => void;
}

export function RegionSwitcherModal({
  visible,
  onClose,
}: RegionSwitcherModalProps) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { regionCode, setRegionCode } = useRegionStore();

  const handleSelect = (code: MarketplaceRegionCode) => {
    haptics.selection();
    setRegionCode(code, queryClient);
    const meta = getRegionMeta(code);
    showToast.success(
      `Region switched to ${meta.label}`,
      `${meta.currency} active · Online payments deferred`,
    );
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.dialog,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.borderLight,
            },
          ]}
          onPress={e => e.stopPropagation()}
        >
          <View style={styles.dialogHeader}>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.dialogTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Marketplace Region
              </Text>
              <Text
                style={[
                  styles.dialogSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Sets X-Region-Code shard, currency & payment gateway
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityLabel="Close region selector"
            >
              <AppIcon name="x" size={20} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.optionsList}>
            {MARKETPLACE_REGIONS.map(region => {
              const active = region.code === regionCode;
              return (
                <TouchableOpacity
                  key={region.code}
                  activeOpacity={0.8}
                  onPress={() => handleSelect(region.code)}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: active
                        ? `${theme.colors.primary}12`
                        : theme.colors.surface,
                      borderColor: active
                        ? theme.colors.primary
                        : theme.colors.borderLight,
                    },
                  ]}
                >
                  <Text style={styles.flag}>{region.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.optionTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {region.label} ({region.code})
                    </Text>
                    <Text
                      style={[
                        styles.optionSub,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      {region.currency} · Online payments deferred
                    </Text>
                  </View>
                  {active ? (
                    <AppIcon
                      name="check-circle"
                      size={18}
                      color={theme.colors.primary}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

interface RegionSwitcherButtonProps {
  compact?: boolean;
  onPress?: () => void;
}

export function RegionSwitcherButton({
  compact = false,
  onPress,
}: RegionSwitcherButtonProps) {
  const theme = useTheme();
  const regionCode = useRegionStore(s => s.regionCode);
  const [open, setOpen] = useState(false);
  const meta = getRegionMeta(regionCode);

  const handleOpen = () => {
    haptics.light();
    if (onPress) {
      onPress();
    } else {
      setOpen(true);
    }
  };

  return (
    <>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Active region ${meta.label} (${meta.code})`}
        style={[
          styles.pillBtn,
          compact && styles.pillBtnCompact,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderLight,
          },
        ]}
      >
        <Text style={styles.pillFlag}>{meta.flag}</Text>
        <Text style={[styles.pillText, { color: theme.colors.textPrimary }]}>
          {meta.code} · {meta.symbol}
        </Text>
        <AppIcon
          name="chevron-down"
          size={12}
          color={theme.colors.textSecondary}
        />
      </TouchableOpacity>

      {!onPress && (
        <RegionSwitcherModal visible={open} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  dialogSub: {
    fontSize: 12,
    marginTop: 2,
  },
  optionsList: {
    gap: 10,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  flag: {
    fontSize: 22,
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
  },
  pillBtnCompact: {
    height: 32,
    paddingHorizontal: 8,
  },
  pillFlag: {
    fontSize: 13,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
