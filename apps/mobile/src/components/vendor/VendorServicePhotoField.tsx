import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../providers/ThemeProvider';
import { usersApi } from '../../services/api/users.api';
import { getSessionEpoch, getSyncAccountId } from '../../db/sessionEpoch';
import { resolveMediaUri } from '../../utils/formatters';

export function VendorServicePhotoField({
  value,
  onChange,
  disabled = false,
}: {
  value?: string;
  onChange: (url: string) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const choose = async () => {
    if (busy.current || disabled || !getSyncAccountId()) return;
    const epoch = getSessionEpoch();
    busy.current = true;
    setUploading(true);
    setError('');
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: true,
      });
      if (
        selection.canceled ||
        !selection.assets?.[0]?.uri ||
        epoch !== getSessionEpoch()
      )
        return;
      const response = await usersApi.uploadProfilePicture(
        selection.assets[0].uri,
      );
      if (!mounted.current || epoch !== getSessionEpoch()) return;
      const url = resolveMediaUri(
        response.data?.photoURL || response.data?.url,
      );
      if (!url || !/^https?:\/\//i.test(url))
        throw new Error('Unverified photo response');
      onChange(url);
    } catch {
      if (mounted.current && epoch === getSessionEpoch())
        setError(
          'Could not confirm the photo upload. Keep the current photo or try again.',
        );
    } finally {
      busy.current = false;
      if (mounted.current && epoch === getSessionEpoch()) setUploading(false);
    }
  };
  return (
    <View style={{ gap: 8, marginVertical: 12 }}>
      <Text style={{ color: theme.colors.textSecondary, fontWeight: '600' }}>
        Original service photo (optional)
      </Text>
      {value ? (
        <Image
          accessibilityLabel="Service photo"
          source={{ uri: value }}
          style={{ height: 120, borderRadius: 12 }}
          resizeMode="cover"
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: uploading || disabled }}
        disabled={uploading || disabled}
        onPress={choose}
        style={{
          borderColor: theme.colors.border,
          borderWidth: 1,
          borderRadius: 10,
          minHeight: 44,
          justifyContent: 'center',
          padding: 10,
        }}
      >
        <Text style={{ color: theme.colors.textPrimary }}>
          {uploading
            ? 'Uploading…'
            : value
              ? 'Replace original photo'
              : 'Choose original photo'}
        </Text>
      </Pressable>
      {value ? (
        <Pressable
          accessibilityRole="button"
          disabled={uploading || disabled}
          onPress={() => onChange('')}
        >
          <Text
            style={{ color: theme.colors.textSecondary, paddingVertical: 12 }}
          >
            Remove photo from draft
          </Text>
        </Pressable>
      ) : null}
      {error ? (
        <Text
          accessibilityRole="alert"
          style={{ color: theme.colors.textPrimary }}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}
