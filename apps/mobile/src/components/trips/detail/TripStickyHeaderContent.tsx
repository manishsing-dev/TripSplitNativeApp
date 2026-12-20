import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Pressable } from 'react-native';
import { router } from 'expo-router';
import { showToast } from '../../../utils/toast';
import { AvatarGroup } from '../../ui/AvatarGroup';
import { type TripDetails } from './useTripDetails';

export const TripStickyHeaderContent = ({
  styles,
  theme,
  activeMembers,
  memberUrls,
  memberNames,
  isTripAdmin,
  id,
}: Pick<
  TripDetails,
  | 'styles'
  | 'theme'
  | 'activeMembers'
  | 'memberUrls'
  | 'memberNames'
  | 'isTripAdmin'
  | 'id'
>) => (
  <View style={styles.headerTopRow}>
    <Pressable
      onPress={() => router.back()}
      style={[styles.iconBtn, { backgroundColor: theme.colors.surface }]}
    >
      <AppIcon name="arrow-left" size={18} color={theme.colors.textPrimary} />
    </Pressable>
    <View style={styles.headerRight}>
      {activeMembers.length > 0 && (
        <AvatarGroup urls={memberUrls} names={memberNames} max={3} size={28} />
      )}
      <Pressable
        onPress={() => {
          if (!isTripAdmin) {
            showToast.info(
              'Admin Only',
              'Only trip admins can access trip settings.',
            );
            return;
          }
          router.push(`/(app)/trips/${id}/settings`);
        }}
        style={[
          styles.iconBtn,
          { marginLeft: 12, backgroundColor: theme.colors.surface },
          !isTripAdmin && { opacity: 0.45 },
        ]}
        accessibilityLabel="Trip Settings"
      >
        <AppIcon
          name="settings"
          size={18}
          color={
            isTripAdmin ? theme.colors.textPrimary : theme.colors.textTertiary
          }
        />
      </Pressable>
    </View>
  </View>
);
