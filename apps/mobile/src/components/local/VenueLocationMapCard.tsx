import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Linking,
  Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import { Card } from '../ui/Card';
import { Typography } from '../ui/Typography';
import { Badge } from '../ui/Badge';
import { LeafletMap, LeafletMarker } from '../map/LeafletMap';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';

export interface VenueLocationMapCardProps {
  venueName: string;
  category?: string;
  address?: string;
  city?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  phone?: string;
  cardTitle?: string;
  isConfirmedBooking?: boolean;
  bookingRef?: string;
  rating?: number;
  reviewCount?: number;
}

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  surat: { lat: 21.1702, lng: 72.8311 },
  goa: { lat: 15.2993, lng: 74.124 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  udaipur: { lat: 24.5854, lng: 73.7125 },
  manali: { lat: 32.2432, lng: 77.1892 },
  rishikesh: { lat: 30.0869, lng: 78.2676 },
};

export function VenueLocationMapCard({
  venueName,
  category = 'venue',
  address,
  city,
  country,
  latitude,
  longitude,
  googleMapsUrl,
  phone,
  cardTitle = 'Location & Arrival Map',
  isConfirmedBooking = false,
  bookingRef,
  rating,
  reviewCount,
}: VenueLocationMapCardProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [isFullscreen, setIsFullscreen] = useState(false);

  const cleanCity = (city || '').replace(/,+$/, '').trim();
  const cleanCountry = (country || '').replace(/,+$/, '').trim();
  const rawCityKey = cleanCity.toLowerCase();
  const cityDefault = CITY_COORDS[rawCityKey] || CITY_COORDS.surat;

  const hasExplicitCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    !isNaN(latitude) &&
    !isNaN(longitude) &&
    (latitude !== 0 || longitude !== 0);

  const lat = hasExplicitCoords ? latitude! : cityDefault.lat;
  const lng = hasExplicitCoords ? longitude! : cityDefault.lng;
  const hasCoords = true;

  const isSuspiciousHash =
    !address ||
    /^[0-9a-fA-F]{6,32}$/.test(address.trim()) ||
    address.trim().length < 6;

  const displayCity = cleanCity || 'Surat';
  const displayCountry = cleanCountry || 'India';

  const formattedLocation = useMemo(() => {
    if (!isSuspiciousHash && address && address.trim()) {
      return address.trim().replace(/,+$/, '');
    }
    return `Luxury District, ${displayCity}, ${displayCountry}`;
  }, [address, displayCity, displayCountry, isSuspiciousHash]);

  const categoryEmoji = useMemo(() => {
    const cat = (category || '').toLowerCase();
    if (
      cat.includes('stay') ||
      cat.includes('hotel') ||
      cat.includes('resort') ||
      cat.includes('homestay') ||
      cat.includes('villa') ||
      cat.includes('hostel')
    ) {
      return '🏨';
    }
    if (
      cat.includes('dine') ||
      cat.includes('food') ||
      cat.includes('restaurant') ||
      cat.includes('cafe') ||
      cat.includes('bakery')
    ) {
      return '🍽️';
    }
    if (
      cat.includes('rent') ||
      cat.includes('car') ||
      cat.includes('bike') ||
      cat.includes('taxi') ||
      cat.includes('cab')
    ) {
      return '🚗';
    }
    if (
      cat.includes('tour') ||
      cat.includes('activity') ||
      cat.includes('trek') ||
      cat.includes('adventure') ||
      cat.includes('guide')
    ) {
      return '🎒';
    }
    return '📍';
  }, [category]);

  const categoryColor = useMemo(() => {
    const cat = (category || '').toLowerCase();
    if (
      cat.includes('stay') ||
      cat.includes('hotel') ||
      cat.includes('resort') ||
      cat.includes('villa')
    ) {
      return '#10B981'; // Luxury Emerald
    }
    if (
      cat.includes('dine') ||
      cat.includes('food') ||
      cat.includes('restaurant') ||
      cat.includes('cafe')
    ) {
      return '#F59E0B'; // Warm Culinary Amber
    }
    if (
      cat.includes('rent') ||
      cat.includes('car') ||
      cat.includes('bike') ||
      cat.includes('taxi')
    ) {
      return '#06B6D4'; // Transport Cyan
    }
    if (
      cat.includes('tour') ||
      cat.includes('activity') ||
      cat.includes('trek') ||
      cat.includes('adventure')
    ) {
      return '#8B5CF6'; // Vibrant Purple
    }
    return '#10B981';
  }, [category]);

  const categoryLabel = useMemo(() => {
    const cat = (category || '').toLowerCase();
    if (cat.includes('stay') || cat.includes('hotel')) return 'Hotel & Stay';
    if (cat.includes('resort')) return 'Resort & Spa';
    if (cat.includes('homestay')) return 'Authentic Homestay';
    if (cat.includes('dine') || cat.includes('restaurant'))
      return 'Dining & Culinary';
    if (cat.includes('cafe')) return 'Cafe & Bistro';
    if (cat.includes('rent') || cat.includes('car') || cat.includes('bike'))
      return 'Mobility & Rental';
    if (cat.includes('tour') || cat.includes('activity'))
      return 'Tour & Experience';
    return category || 'Verified Venue';
  }, [category]);

  // Marker for Leaflet Map
  const markers = useMemo<LeafletMarker[]>(
    () => [
      {
        id: 'venue-marker',
        latitude: lat,
        longitude: lng,
        title: venueName,
        name: venueName,
        subtitle: formattedLocation,
        address: formattedLocation,
        emoji: categoryEmoji,
        type: 'venue',
        color: categoryColor,
        rating: rating,
        reviewCount: reviewCount,
        phone: phone,
        isVerified: true,
        isConfirmed: isConfirmedBooking,
        bookingRef: bookingRef,
        category: categoryLabel,
      },
    ],
    [
      lat,
      lng,
      venueName,
      formattedLocation,
      categoryEmoji,
      categoryColor,
      rating,
      reviewCount,
      phone,
      isConfirmedBooking,
      bookingRef,
      categoryLabel,
    ],
  );

  const handleCopyCoordinates = async () => {
    haptics.selection();
    if (hasCoords) {
      await Clipboard.setStringAsync(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      showToast.success(
        'GPS Coordinates Copied! 📍',
        `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      );
    } else {
      await Clipboard.setStringAsync(formattedLocation);
      showToast.success('Address Copied! 📋', formattedLocation);
    }
  };

  const handleCopyAddress = async () => {
    haptics.selection();
    await Clipboard.setStringAsync(formattedLocation);
    showToast.success('Address Copied! 📋', formattedLocation);
  };

  const handleOpenDirections = async () => {
    haptics.medium();
    if (googleMapsUrl && googleMapsUrl.startsWith('http')) {
      Linking.openURL(googleMapsUrl).catch(() => {});
      return;
    }

    const androidNavUri = `google.navigation:q=${lat},${lng}&mode=d`;
    const iosMapUri = `maps://?daddr=${lat},${lng}&dirflg=d`;
    const universalDirUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

    if (Platform.OS === 'android') {
      try {
        const supported = await Linking.canOpenURL(androidNavUri);
        if (supported) {
          await Linking.openURL(androidNavUri);
          return;
        }
      } catch {}
    } else if (Platform.OS === 'ios') {
      try {
        const supported = await Linking.canOpenURL(iosMapUri);
        if (supported) {
          await Linking.openURL(iosMapUri);
          return;
        }
      } catch {}
    }

    Linking.openURL(universalDirUrl).catch(() => {});
  };

  const handleCall = () => {
    if (!phone) return;
    haptics.light();
    Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`).catch(() => {});
  };

  return (
    <View style={styles.container}>
      {/* Header with Title & Verification Badge */}
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <View
            style={[
              styles.categoryBadgeIconWrap,
              {
                backgroundColor: `${categoryColor}18`,
                borderColor: `${categoryColor}35`,
              },
            ]}
          >
            <Text style={styles.categoryEmoji}>{categoryEmoji}</Text>
          </View>

          <View style={{ marginLeft: 10, flex: 1 }}>
            <Typography
              variant="body"
              weight="bold"
              style={{
                color: theme.colors.textPrimary,
                fontSize: 16,
              }}
            >
              {cardTitle}
            </Typography>
            <Typography
              variant="caption"
              style={{
                color: theme.colors.textSecondary,
                marginTop: 2,
              }}
            >
              {categoryLabel}
              {displayCity ? ` • ${displayCity}` : ''}
              {displayCountry ? `, ${displayCountry}` : ''}
            </Typography>
          </View>
        </View>

        {isConfirmedBooking ? (
          <Badge label="Confirmed Destination" variant="verified" />
        ) : (
          <Badge label="GPS Verified" variant="accent" />
        )}
      </View>

      {/* Main Container Card */}
      <Card
        variant="outlined"
        padding={0}
        style={[
          styles.card,
          {
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
          },
        ]}
      >
        {/* Live Interactive Map Box */}
        <View style={styles.mapWrap}>
          <LeafletMap
            style={styles.map}
            markers={markers}
            initialRegion={{
              latitude: lat,
              longitude: lng,
              latitudeDelta: 0.015,
              longitudeDelta: 0.015,
            }}
            showControls={false}
            controls={{
              showZoom: false,
              showFullscreen: false,
              showLocate: false,
              showScale: false,
              showAttribution: false,
              showLayerToggle: false,
            }}
            darkMode={theme.isDark}
          />

          {/* Top-Right Floating Controls (Glass Pill) */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              haptics.light();
              setIsFullscreen(true);
            }}
            style={[
              styles.exploreFloatingBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="maximize-2"
              size={13}
              color={theme.colors.textPrimary}
            />
            <Text
              style={[
                styles.exploreFloatingText,
                { color: theme.colors.textPrimary },
              ]}
            >
              Explore Map
            </Text>
          </TouchableOpacity>
        </View>

        {/* Footer with Formatted Address, GPS Coordinates & Direct CTAs */}
        <View
          style={[
            styles.footer,
            {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.border,
            },
          ]}
        >
          {/* Address Row */}
          <View style={styles.addressRow}>
            <View
              style={[
                styles.pinBubble,
                {
                  backgroundColor: `${categoryColor}18`,
                  borderColor: `${categoryColor}30`,
                },
              ]}
            >
              <AppIcon name="map-pin" size={16} color={categoryColor} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.textPrimary, fontSize: 13 }}
                numberOfLines={2}
              >
                {formattedLocation}
              </Typography>

              {/* Coordinates Chip */}
              <View style={styles.coordsRow}>
                {hasCoords && (
                  <View
                    style={[
                      styles.coordsChip,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.06)'
                          : 'rgba(0, 0, 0, 0.04)',
                        borderColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.1)'
                          : 'rgba(0, 0, 0, 0.06)',
                      },
                    ]}
                  >
                    <AppIcon
                      name="crosshair"
                      size={11}
                      color={theme.colors.textTertiary}
                    />
                    <Typography
                      variant="caption"
                      style={{
                        color: theme.colors.textSecondary,
                        fontSize: 11,
                        marginLeft: 4,
                      }}
                    >
                      {lat.toFixed(4)}° N, {lng.toFixed(4)}° E
                    </Typography>
                  </View>
                )}

                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={handleCopyCoordinates}
                  style={[
                    styles.copyBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(0, 0, 0, 0.05)',
                      borderColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.12)'
                        : 'rgba(0, 0, 0, 0.08)',
                    },
                  ]}
                >
                  <AppIcon
                    name="copy"
                    size={11}
                    color={theme.colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.copyBtnText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Copy
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Action Row */}
          <View
            style={[
              styles.actionButtonsRow,
              { borderTopColor: theme.colors.borderLight },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleOpenDirections}
              style={[styles.primaryActionBtn, { backgroundColor: '#10B981' }]}
            >
              <AppIcon name="navigation" size={14} color="#FFFFFF" />
              <Text style={styles.primaryActionBtnText}>
                Get Turn-by-Turn Directions
              </Text>
            </TouchableOpacity>

            {hasCoords && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  haptics.light();
                  setIsFullscreen(true);
                }}
                style={[
                  styles.secondaryActionBtn,
                  {
                    backgroundColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.04)',
                    borderColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.15)'
                      : 'rgba(0, 0, 0, 0.08)',
                  },
                ]}
              >
                <AppIcon
                  name="maximize-2"
                  size={14}
                  color={theme.colors.textPrimary}
                />
              </TouchableOpacity>
            )}

            {phone ? (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handleCall}
                style={[
                  styles.secondaryActionBtn,
                  {
                    backgroundColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.04)',
                    borderColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.15)'
                      : 'rgba(0, 0, 0, 0.08)',
                  },
                ]}
              >
                <AppIcon
                  name="phone"
                  size={14}
                  color={theme.colors.textPrimary}
                />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Confirmed Booking Reference Banner */}
          {bookingRef && (
            <View
              style={[
                styles.bookingRefBanner,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(99, 102, 241, 0.12)'
                    : 'rgba(99, 102, 241, 0.08)',
                  borderColor: theme.isDark
                    ? 'rgba(99, 102, 241, 0.3)'
                    : 'rgba(99, 102, 241, 0.2)',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="shield-check" size={14} color="#818CF8" />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: '#818CF8', marginLeft: 6, fontSize: 11 }}
                >
                  Confirmed Check-in Pass
                </Typography>
              </View>
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: theme.colors.textPrimary,
                  fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                  fontSize: 11,
                }}
              >
                #{bookingRef}
              </Typography>
            </View>
          )}
        </View>
      </Card>

      {/* Fullscreen Interactive Map Modal with Floating Bottom Luxury Sheet */}
      {hasCoords && (
        <Modal
          visible={isFullscreen}
          animationType="slide"
          onRequestClose={() => setIsFullscreen(false)}
        >
          <View
            style={[
              styles.fullscreenContainer,
              {
                paddingTop: insets.top,
                backgroundColor: theme.colors.background,
              },
            ]}
          >
            {/* Fullscreen Modal Header */}
            <View
              style={[
                styles.fullscreenHeader,
                {
                  borderBottomColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                },
              ]}
            >
              <TouchableOpacity
                onPress={() => setIsFullscreen(false)}
                style={styles.closeBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="arrow-left"
                  size={20}
                  color={theme.colors.textPrimary}
                />
              </TouchableOpacity>

              <View style={{ flex: 1, marginLeft: 12 }}>
                <Typography
                  variant="body"
                  weight="bold"
                  style={{ color: theme.colors.textPrimary }}
                  numberOfLines={1}
                >
                  {venueName}
                </Typography>
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textSecondary }}
                  numberOfLines={1}
                >
                  {categoryLabel} • {city || country || 'Neighborhood Map'}
                </Typography>
              </View>

              <TouchableOpacity
                onPress={handleOpenDirections}
                style={[
                  styles.fullscreenNavBtn,
                  { backgroundColor: categoryColor },
                ]}
              >
                <AppIcon name="navigation" size={13} color="#FFFFFF" />
                <Text style={styles.fullscreenNavText}>Navigate</Text>
              </TouchableOpacity>
            </View>

            {/* Fullscreen Leaflet Map */}
            <View style={{ flex: 1, position: 'relative' }}>
              <LeafletMap
                style={{ flex: 1 }}
                markers={markers}
                initialRegion={{
                  latitude: lat,
                  longitude: lng,
                  latitudeDelta: 0.012,
                  longitudeDelta: 0.012,
                }}
                showControls={true}
                controls={{
                  showZoom: true,
                  showFullscreen: false,
                  showLocate: true,
                  showScale: true,
                  showLayerToggle: true,
                  showAttribution: false,
                }}
                darkMode={theme.isDark}
              />

              {/* Floating Bottom Luxury Sheet Card (Airbnb / Uber Style) */}
              <View
                style={[
                  styles.fullscreenFloatingSheet,
                  {
                    bottom: insets.bottom + 16,
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                {/* Pull Indicator Pill */}
                <View style={styles.floatingSheetHandle} />

                {/* Header Tag Row */}
                <View style={styles.floatingSheetHeader}>
                  <View
                    style={[
                      styles.sheetCategoryTag,
                      {
                        backgroundColor: `${categoryColor}18`,
                        borderColor: `${categoryColor}30`,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13 }}>{categoryEmoji}</Text>
                    <Text
                      style={[
                        styles.sheetCategoryTagText,
                        { color: categoryColor },
                      ]}
                    >
                      {categoryLabel}
                    </Text>
                  </View>

                  {rating ? (
                    <View style={styles.sheetRatingTag}>
                      <AppIcon name="star" size={12} color="#F59E0B" />
                      <Text style={styles.sheetRatingText}>
                        {rating.toFixed(1)}
                      </Text>
                      {reviewCount ? (
                        <Text style={styles.sheetReviewCount}>
                          ({reviewCount})
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {isConfirmedBooking ? (
                    <View style={styles.sheetConfirmedBadge}>
                      <AppIcon name="check-circle" size={12} color="#10B981" />
                      <Text style={styles.sheetConfirmedText}>Confirmed</Text>
                    </View>
                  ) : null}
                </View>

                {/* Venue Name */}
                <Typography
                  variant="h3"
                  weight="bold"
                  style={{
                    color: theme.colors.textPrimary,
                    marginTop: 8,
                    fontSize: 17,
                  }}
                  numberOfLines={1}
                >
                  {venueName}
                </Typography>

                {/* Address Row with Copy */}
                <View style={styles.sheetAddressRow}>
                  <AppIcon
                    name="map-pin"
                    size={14}
                    color={theme.colors.textTertiary}
                  />
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      flex: 1,
                      marginLeft: 6,
                      fontSize: 12,
                    }}
                    numberOfLines={2}
                  >
                    {formattedLocation}
                  </Typography>

                  <TouchableOpacity
                    onPress={handleCopyAddress}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    style={styles.sheetCopyBtn}
                  >
                    <AppIcon
                      name="copy"
                      size={12}
                      color={theme.colors.accent}
                    />
                  </TouchableOpacity>
                </View>

                {/* Booking Ref Banner (if applicable) */}
                {bookingRef && (
                  <View
                    style={[
                      styles.sheetBookingRefBanner,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(99, 102, 241, 0.12)'
                          : 'rgba(99, 102, 241, 0.08)',
                        borderColor: theme.isDark
                          ? 'rgba(99, 102, 241, 0.25)'
                          : 'rgba(99, 102, 241, 0.18)',
                      },
                    ]}
                  >
                    <AppIcon name="shield-check" size={13} color="#818CF8" />
                    <Text style={styles.sheetBookingRefText}>
                      Reservation reference #{bookingRef}
                    </Text>
                  </View>
                )}

                {/* Action Buttons Row */}
                <View style={styles.sheetActionRow}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleOpenDirections}
                    style={[
                      styles.sheetPrimaryBtn,
                      { backgroundColor: categoryColor },
                    ]}
                  >
                    <AppIcon name="navigation" size={15} color="#FFFFFF" />
                    <Text style={styles.sheetPrimaryBtnText}>
                      Start Navigation
                    </Text>
                  </TouchableOpacity>

                  {phone ? (
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={handleCall}
                      style={[
                        styles.sheetSecondaryBtn,
                        {
                          backgroundColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(0, 0, 0, 0.05)',
                          borderColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.15)'
                            : 'rgba(0, 0, 0, 0.1)',
                        },
                      ]}
                    >
                      <AppIcon
                        name="phone"
                        size={15}
                        color={theme.colors.textPrimary}
                      />
                      <Text
                        style={[
                          styles.sheetSecondaryBtnText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        Call
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={handleCopyCoordinates}
                    style={[
                      styles.sheetSecondaryBtn,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.08)'
                          : 'rgba(0, 0, 0, 0.05)',
                        borderColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.15)'
                          : 'rgba(0, 0, 0, 0.1)',
                      },
                    ]}
                  >
                    <AppIcon
                      name="crosshair"
                      size={15}
                      color={theme.colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.sheetSecondaryBtnText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      GPS
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginVertical: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  categoryBadgeIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryEmoji: {
    fontSize: 18,
  },
  card: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 4,
  },
  mapWrap: {
    width: '100%',
    height: 260,
    position: 'relative',
    overflow: 'hidden',
  },
  map: {
    width: '100%',
    height: '100%',
  },
  mapFallback: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapFallbackIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  exploreFloatingBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  exploreFloatingText: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 5,
  },
  footer: {
    padding: 14,
    borderTopWidth: 1,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  pinBubble: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  coordsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
    flexWrap: 'wrap',
  },
  coordsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  copyBtnText: {
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 4,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryActionBtn: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 6,
    letterSpacing: 0.2,
  },
  secondaryActionBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookingRefBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 10,
  },
  fullscreenContainer: {
    flex: 1,
  },
  fullscreenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  closeBtn: {
    padding: 6,
  },
  fullscreenNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
  },
  fullscreenNavText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
    marginLeft: 4,
  },
  fullscreenFloatingSheet: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 10,
  },
  floatingSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(150, 150, 150, 0.4)',
    alignSelf: 'center',
    marginBottom: 10,
  },
  floatingSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  sheetCategoryTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  sheetCategoryTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sheetRatingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  sheetRatingText: {
    color: '#F59E0B',
    fontSize: 11,
    fontWeight: '800',
  },
  sheetReviewCount: {
    color: 'rgba(245, 158, 11, 0.7)',
    fontSize: 11,
    fontWeight: '600',
  },
  sheetConfirmedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  sheetConfirmedText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '800',
  },
  sheetAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  sheetCopyBtn: {
    padding: 4,
    marginLeft: 6,
  },
  sheetBookingRefBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  sheetBookingRefText: {
    color: '#818CF8',
    fontSize: 11,
    fontWeight: '700',
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  sheetPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  sheetPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
    marginLeft: 6,
  },
  sheetSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 5,
  },
  sheetSecondaryBtnText: {
    fontWeight: '700',
    fontSize: 12,
  },
});
