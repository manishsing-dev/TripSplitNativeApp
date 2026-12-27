import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../../providers/ThemeProvider';
import { Typography } from '../../../../components/ui/Typography';
import { Dialog } from '../../../../components/ui/Dialog';
import { Input } from '../../../../components/ui/Input';

export const REJECTION_PRESETS = [
  'Incomplete or unclear storefront photos',
  'Unverifiable physical address or map pin',
  'No active services or pricing configured',
  'Unreachable merchant contact number',
  'Duplicate or restricted business listing',
];

interface AdminRejectDialogProps {
  visible: boolean;
  onClose: () => void;
  reason: string;
  onReasonChange: (text: string) => void;
  onConfirm: () => void;
  isLoading: boolean;
  media?: boolean;
}

export function AdminRejectDialog({
  visible,
  onClose,
  reason,
  onReasonChange,
  onConfirm,
  isLoading,
  media = false,
}: AdminRejectDialogProps) {
  const theme = useTheme();

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title={media ? 'Reject selected media' : 'Reject / Revoke Listing'}
      description={
        media
          ? 'Describe the actual issue with this media.'
          : 'Select a quick reason or provide feedback for the merchant so they can correct their listing.'
      }
      primaryAction={{
        label: 'Confirm Rejection',
        variant: 'danger',
        loading: isLoading,
        onPress: onConfirm,
      }}
      secondaryAction={{
        label: 'Cancel',
        onPress: onClose,
      }}
    >
      <View style={{ marginTop: 10 }}>
        <Typography
          variant="caption"
          weight="bold"
          style={{ color: theme.colors.textSecondary, marginBottom: 8 }}
        >
          Quick Audit Presets
        </Typography>

        <View style={styles.presetChipsWrap}>
          {(media ? [] : REJECTION_PRESETS).map(preset => {
            const isSelected = reason === preset;
            return (
              <TouchableOpacity
                key={preset}
                activeOpacity={0.8}
                onPress={() => onReasonChange(preset)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: isSelected
                      ? 'rgba(239, 68, 68, 0.14)'
                      : theme.colors.surface,
                    borderColor: isSelected
                      ? '#EF4444'
                      : theme.colors.borderLight,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight={isSelected ? 'bold' : 'normal'}
                  style={{
                    color: isSelected ? '#EF4444' : theme.colors.textSecondary,
                    fontSize: 11,
                  }}
                >
                  {preset}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </View>

        <Input
          label="Detailed Audit Note"
          placeholder="Explain what needs correction..."
          value={reason}
          onChangeText={onReasonChange}
          multiline
          numberOfLines={3}
        />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  presetChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  presetChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
});
