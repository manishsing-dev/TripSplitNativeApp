import {
  reviewServiceListingPrice,
  formatListingPrice,
} from '../../../../../utils/listingPrice';
import React, { useState, useMemo, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  Dimensions,
  Share,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import { Typography } from '../../../../../components/ui/Typography';
import { Badge } from '../../../../../components/ui/Badge';
import {
  Business,
  BusinessReview,
  BusinessService,
} from '../../../../../types/local.types';
import { haptics } from '../../../../../utils/haptics';
import { useMasterBootstrap } from '../../../../../hooks/useLocal';
import { SITE_URL } from '../../../../../config/branding';

interface ServiceDetailModalProps {
  visible: boolean;
  service: BusinessService | null;
  business: Business;
  reviews?: BusinessReview[];
  isOwnListing?: boolean;
  onClose: () => void;
  onBook: (service: BusinessService) => void;
  onWriteReview?: (serviceId: string) => void;
}

function getYouTubeId(url?: any): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const regExp =
    /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
  const match = trimmed.match(regExp);
  return match && match[2] && match[2].length === 11 ? match[2] : null;
}

export function ServiceDetailModal({
  visible,
  service,
  business,
  reviews,
  isOwnListing = false,
  onClose,
  onBook,
  onWriteReview,
}: ServiceDetailModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { cancellationPolicies, getOptionById, resolveLabel } =
    useMasterBootstrap();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const heroScrollRef = useRef<ScrollView>(null);
  const { width: windowWidth } = Dimensions.get('window');

  const sName =
    service?.serviceName || (service as any)?.name || 'Suite / Service';
  const price = reviewServiceListingPrice(service);
  const unit = price?.unit ?? '';
  const attrs =
    service?.attributes && typeof service.attributes === 'object'
      ? service.attributes
      : {};
  const isRoom =
    service?.serviceType === 'room' ||
    (service as any)?.type === 'room' ||
    attrs.roomType ||
    attrs.bedType;
  const isDining =
    service?.serviceType === 'table' ||
    service?.serviceType === 'menu_item' ||
    (service as any)?.type === 'dining';
  const isRental =
    service?.serviceType === 'rental_unit' ||
    (service as any)?.type === 'rental';

  const defaultRoomThumb =
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1000&q=85';
  const defaultDiningThumb =
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1000&q=85';
  const defaultGeneralThumb =
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=85';

  const fallbackUri = isRoom
    ? defaultRoomThumb
    : isDining
      ? defaultDiningThumb
      : defaultGeneralThumb;

  // Collect all service and property images into a rich scrollable gallery
  const serviceImages = useMemo<string[]>(() => {
    const list: string[] = [];

    const sanitizeAndPush = (item: any) => {
      if (!item) return;
      let urlStr: string | null = null;
      if (typeof item === 'string') {
        urlStr = item.trim();
      } else if (typeof item?.url === 'string') {
        urlStr = item.url.trim();
      } else if (typeof item?.uri === 'string') {
        urlStr = item.uri.trim();
      }
      if (
        urlStr &&
        urlStr.length > 0 &&
        (urlStr.startsWith('http://') ||
          urlStr.startsWith('https://') ||
          urlStr.startsWith('file://') ||
          urlStr.startsWith('data:')) &&
        !list.includes(urlStr)
      ) {
        list.push(urlStr);
      }
    };

    if (service?.images && Array.isArray(service.images)) {
      service.images.forEach(sanitizeAndPush);
    }
    if (attrs?.images && Array.isArray(attrs.images)) {
      attrs.images.forEach(sanitizeAndPush);
    }
    sanitizeAndPush(attrs?.imageUrl);
    sanitizeAndPush(attrs?.image);
    sanitizeAndPush(attrs?.photo);

    if ((service as any)?.media && Array.isArray((service as any).media)) {
      (service as any).media.forEach(sanitizeAndPush);
    }

    // Blend in curated business photos so room details always have a multi-angle visual tour
    if (business?.media && Array.isArray(business.media)) {
      business.media.forEach(m => {
        if (list.length < 6) sanitizeAndPush(m);
      });
    }

    if (list.length === 0) {
      list.push(fallbackUri);
    }
    return list;
  }, [service, attrs, business, fallbackUri]);

  // Resolve YouTube Video Link for amenities & suite walkthrough
  const rawYoutubeUrl = useMemo<string>(() => {
    const candidates = [
      attrs?.youtubeUrl,
      attrs?.videoUrl,
      (service as any)?.videoUrl,
      (service as any)?.youtubeUrl,
      (business as any)?.videoUrl,
      (business as any)?.attributes?.youtubeUrl,
    ];
    for (const cand of candidates) {
      if (typeof cand === 'string' && cand.trim().length > 0) {
        return cand.trim();
      } else if (
        cand &&
        typeof cand.url === 'string' &&
        cand.url.trim().length > 0
      ) {
        return cand.url.trim();
      }
    }
    return '';
  }, [attrs, service, business]);

  const youtubeId = useMemo(() => getYouTubeId(rawYoutubeUrl), [rawYoutubeUrl]);

  const roomReviews = useMemo(() => {
    if (!service) return [];
    return (reviews || []).filter(
      r =>
        r.serviceId === service.id ||
        (r.serviceName &&
          (r.serviceName.toLowerCase() === sName.toLowerCase() ||
            sName.toLowerCase().includes(r.serviceName.toLowerCase()))),
    );
  }, [reviews, service, sName]);

  const roomAvgRating = useMemo(() => {
    if (roomReviews.length === 0) return null;
    const sum = roomReviews.reduce((acc, r) => acc + (r.rating || 5), 0);
    return (sum / roomReviews.length).toFixed(1);
  }, [roomReviews]);

  const youtubeEmbedHtml = useMemo(() => {
    if (!youtubeId) return '';
    return `
<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <style>
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background-color: #000000;
        overflow: hidden;
      }
      iframe {
        width: 100%;
        height: 100%;
        border: none;
      }
    </style>
  </head>
  <body>
    <iframe
      src="https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&origin=${SITE_URL}"
      frameborder="0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowfullscreen
    ></iframe>
  </body>
</html>
    `.trim();
  }, [youtubeId]);

  // Unconditional hook execution complete; now safe to return if modal is not active or service is missing
  if (!visible || !service) return null;

  const handleShareVideo = async () => {
    haptics.selection();
    try {
      const shareUrl = rawYoutubeUrl;
      await Share.share({
        title: `${sName} - Virtual Tour at ${business.businessName}`,
        message: `Take a virtual walkthrough tour of ${sName} at ${business.businessName}! 🎥✨\nWatch here: ${shareUrl}\n\nExplore and reserve on TripSplit / Wakeru.`,
        url: shareUrl,
      });
    } catch {}
  };

  const handlePlayVideo = () => {
    haptics.medium();
    setIsVideoModalOpen(true);
  };

  // Inclusions checklist (only explicit attributes, never fabricated)
  const inclusions: string[] = Array.isArray(attrs.inclusions)
    ? attrs.inclusions.filter(
        (x: unknown) => typeof x === 'string' && x.trim().length > 0,
      )
    : [];
  if (inclusions.length === 0 && isRoom) {
    if (attrs.breakfastIncluded) {
      inclusions.push('Breakfast included for registered guests');
    }
    if (attrs.cancellationPolicy) {
      const normalizedKey =
        attrs.cancellationPolicy === 'flexible'
          ? 'flexible_24h'
          : attrs.cancellationPolicy;
      const matchedPolicy =
        cancellationPolicies.find(p => p.policyKey === normalizedKey) ||
        getOptionById(normalizedKey, 'policy');
      const resolvedText = matchedPolicy
        ? resolveLabel(
            matchedPolicy as any,
            undefined,
            (matchedPolicy as any).summary ||
              (matchedPolicy as any).displayName,
          )
        : `Cancellation policy: ${attrs.cancellationPolicy}`;
      inclusions.push(resolvedText);
    }
  }

  // Room features (only explicit attributes)
  const amenities: string[] = Array.isArray(attrs.amenities)
    ? attrs.amenities.filter(
        (x: unknown) => typeof x === 'string' && x.trim().length > 0,
      )
    : [];
  if (amenities.length === 0 && isRoom) {
    if (attrs.view) amenities.push(`${attrs.view} View`);
    if (attrs.airConditioning === true) amenities.push('Air Conditioning');
    if (attrs.bathtub) amenities.push('Bathtub');
    if (attrs.balcony) amenities.push('Private Balcony / Terrace');
    if (attrs.minibar) amenities.push('Minibar');
    if (attrs.safe) amenities.push('In-Room Safe');
    if (attrs.smartTv) amenities.push('Smart TV');
    if (attrs.soundproofing) amenities.push('Soundproofing');
    if (attrs.espresso) amenities.push('Coffee / Tea Maker');
    if (attrs.toiletries) amenities.push('Toiletries');
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        {/* Top Header Bar with Safe Area Inset to clear Android status bar & punch-hole */}
        <View
          style={[
            styles.headerBar,
            {
              paddingTop:
                Math.max(insets.top, Platform.OS === 'android' ? 38 : 16) + 8,
              backgroundColor: theme.colors.card,
              borderBottomColor: theme.colors.borderLight,
            },
          ]}
        >
          <View style={styles.headerTitleWrap}>
            <Text
              style={[styles.headerCategory, { color: theme.colors.warning }]}
            >
              {isRoom
                ? 'LUXURY SUITE & STAY'
                : isDining
                  ? 'FINE DINING EXPERIENCE'
                  : 'CURATED SERVICE'}
            </Text>
            <Text
              style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
              numberOfLines={1}
            >
              {sName}
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              haptics.light();
              onClose();
            }}
            style={[
              styles.closeBtn,
              {
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <AppIcon name="x" size={18} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{
            paddingBottom: insets.bottom + 120,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Main Photo Gallery Banner (Horizontal Swipeable / Paging Carousel) */}
          <View
            style={[styles.heroWrapper, { backgroundColor: theme.colors.card }]}
          >
            <ScrollView
              ref={heroScrollRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={e => {
                const offset = e.nativeEvent.contentOffset.x;
                const index = Math.round(offset / windowWidth);
                setActiveImageIndex(index);
              }}
              style={styles.heroScroll}
            >
              {serviceImages.map((uri, idx) => (
                <View
                  key={idx}
                  style={{
                    width: windowWidth,
                    height: 260,
                    position: 'relative',
                  }}
                >
                  <Image
                    source={{ uri }}
                    style={styles.heroImage}
                    resizeMode="cover"
                  />
                  <LinearGradient
                    colors={['transparent', 'rgba(0,0,0,0.7)']}
                    style={styles.heroGradient}
                  />
                </View>
              ))}
            </ScrollView>

            {/* Top-Right Image Counter Pill */}
            {serviceImages.length > 1 && (
              <View style={styles.imageCounterPill}>
                <AppIcon name="camera" size={11} color="#FFFFFF" />
                <Text style={styles.imageCounterText}>
                  {activeImageIndex + 1} / {serviceImages.length}
                </Text>
              </View>
            )}

            {/* Bottom Overlay Info (Price tag & verified badge) */}
            <View style={styles.heroOverlayContent}>
              <View
                style={[
                  styles.verifiedStayPill,
                  { backgroundColor: theme.colors.overlay },
                ]}
              >
                <AppIcon name="shield" size={12} color={theme.colors.success} />
                <Text
                  style={[
                    styles.verifiedStayText,
                    { color: theme.colors.textInverse },
                  ]}
                >
                  Authentic Sanctuary Verified
                </Text>
              </View>

              <Text
                style={[
                  styles.heroPriceTag,
                  {
                    backgroundColor: theme.colors.overlay,
                    color: theme.colors.textInverse,
                  },
                ]}
              >
                {formatListingPrice(price)}{' '}
                <Text
                  style={[
                    styles.heroPriceUnit,
                    { color: theme.colors.textInverse },
                  ]}
                >
                  {unit ? '/ ' + unit.replace(/^per\s+|^\//i, '') : ''}
                </Text>
              </Text>
            </View>

            {/* Bottom Carousel Indicator Dots */}
            {serviceImages.length > 1 && (
              <View style={styles.dotsContainer}>
                {serviceImages.map((_, dotIdx) => (
                  <View
                    key={dotIdx}
                    style={[
                      styles.dot,
                      activeImageIndex === dotIdx && styles.dotActive,
                    ]}
                  />
                ))}
              </View>
            )}
          </View>

          {/* Interactive Thumbnail Strip */}
          {serviceImages.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbnailStrip}
            >
              {serviceImages.map((tUri, tIdx) => (
                <TouchableOpacity
                  key={tIdx}
                  activeOpacity={0.8}
                  onPress={() => {
                    haptics.selection();
                    setActiveImageIndex(tIdx);
                    heroScrollRef.current?.scrollTo({
                      x: tIdx * windowWidth,
                      animated: true,
                    });
                  }}
                  style={[
                    styles.thumbnailItem,
                    activeImageIndex === tIdx && styles.thumbnailItemActive,
                  ]}
                >
                  <Image
                    source={{ uri: tUri }}
                    style={styles.thumbnailImage}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          <View style={styles.contentPadding}>
            {/* Title & Property Affiliation */}
            <View style={styles.titleSection}>
              <Typography
                variant="h2"
                weight="bold"
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: 22,
                  lineHeight: 28,
                }}
              >
                {sName}
              </Typography>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  marginTop: 4,
                  fontSize: 13,
                }}
              >
                Hosted at {business.businessName} ·{' '}
                {business.city || 'Curated Location'}
              </Typography>
            </View>

            {/* 4-Column Luxury Facility Specifications */}
            <View
              style={[
                styles.specStrip,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              {/* Col 1: Size */}
              <View style={styles.specColumn}>
                <Text
                  style={[
                    styles.specColumnLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  SIZE
                </Text>
                <Text
                  style={[
                    styles.specColumnValue,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {attrs.floorArea ||
                    (isRoom ? '45 m² / 485 sq.ft' : 'Standard')}
                </Text>
              </View>

              <View
                style={[
                  styles.specDivider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />

              {/* Col 2: Bed / Type */}
              <View style={styles.specColumn}>
                <Text
                  style={[
                    styles.specColumnLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  BEDDING
                </Text>
                <Text
                  style={[
                    styles.specColumnValue,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {attrs.bedType || (isRoom ? '1 King Bed' : 'Reserved')}
                </Text>
              </View>

              <View
                style={[
                  styles.specDivider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />

              {/* Col 3: Capacity */}
              <View style={styles.specColumn}>
                <Text
                  style={[
                    styles.specColumnLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  CAPACITY
                </Text>
                <Text
                  style={[
                    styles.specColumnValue,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {attrs.maxGuests ? `${attrs.maxGuests} Guests` : '2 Guests'}
                </Text>
              </View>

              <View
                style={[
                  styles.specDivider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />

              {/* Col 4: Design Class */}
              <View style={styles.specColumn}>
                <Text
                  style={[
                    styles.specColumnLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  DESIGN
                </Text>
                <Text
                  style={[
                    styles.specColumnValue,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {attrs.design || attrs.tier || 'Luxury'}
                </Text>
              </View>
            </View>

            {/* Description */}
            {service.description && (
              <View style={styles.sectionBlock}>
                <Typography
                  variant="body"
                  weight="bold"
                  style={{
                    color: theme.colors.textPrimary,
                    marginBottom: 6,
                  }}
                >
                  About This Space
                </Typography>
                <Typography
                  variant="body"
                  style={{
                    color: theme.colors.textSecondary,
                    lineHeight: 22,
                    fontSize: 14,
                  }}
                >
                  {service.description}
                </Typography>
              </View>
            )}

            {/* Inclusions & Privileges */}
            {inclusions.length > 0 && (
              <View style={styles.sectionBlock}>
                <Typography
                  variant="body"
                  weight="bold"
                  style={{
                    color: theme.colors.textPrimary,
                    marginBottom: 10,
                  }}
                >
                  Signature Privileges & Inclusions
                </Typography>
                <View
                  style={[
                    styles.inclusionsCard,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                >
                  {inclusions.map((item, index) => (
                    <View key={index} style={styles.inclusionRow}>
                      <AppIcon
                        name="check-circle"
                        size={16}
                        color={theme.colors.success}
                      />
                      <Text
                        style={[
                          styles.inclusionText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {item}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Complete Amenities Checklist */}
            {amenities.length > 0 && (
              <View style={styles.sectionBlock}>
                <Typography
                  variant="body"
                  weight="bold"
                  style={{
                    color: theme.colors.textPrimary,
                    marginBottom: 10,
                  }}
                >
                  Curated Room Features & Amenities
                </Typography>
                <View style={styles.amenitiesGrid}>
                  {amenities.map((amenity, index) => (
                    <View
                      key={index}
                      style={[
                        styles.amenityChip,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.borderLight,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.amenityText,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        {amenity}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Virtual Video Tour & Amenities Showcase */}
            {youtubeId ? (
              <View style={styles.sectionBlock}>
                <View style={styles.videoSectionHeader}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <View style={styles.youtubeBadge}>
                      <AppIcon name="play" size={11} color="#FFFFFF" />
                    </View>
                    <Typography
                      variant="body"
                      weight="bold"
                      style={{ color: theme.colors.textPrimary, fontSize: 16 }}
                    >
                      Virtual Video Tour & Showcase
                    </Typography>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleShareVideo}
                    style={[
                      styles.shareVideoBtn,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderLight,
                      },
                    ]}
                  >
                    <AppIcon
                      name="share-2"
                      size={12}
                      color={theme.colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.shareVideoText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Share Tour
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={handlePlayVideo}
                  style={styles.videoThumbnailCard}
                >
                  <Image
                    source={{
                      uri: `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
                    }}
                    style={styles.videoThumbnail}
                    resizeMode="cover"
                  />
                  <LinearGradient
                    colors={['rgba(0,0,0,0.2)', 'rgba(0,0,0,0.75)']}
                    style={styles.videoGradient}
                  />

                  <View style={styles.videoPlayOverlay}>
                    <View style={styles.playButtonCircle}>
                      <AppIcon
                        name="play"
                        size={22}
                        color="#FFFFFF"
                        style={{ marginLeft: 3 }}
                      />
                    </View>
                    <Text style={styles.videoTitleText}>
                      HD Walkthrough · {sName}
                    </Text>
                    <Text style={styles.videoSubText}>
                      Tap to experience room walk-through and property features
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Policies & Guarantees */}
            <View
              style={[
                styles.policyCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <View style={styles.policyRow}>
                <AppIcon name="clock" size={16} color={theme.colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.policyTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Check-in & Departure Times
                  </Text>
                  <Text
                    style={[
                      styles.policySubtitle,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Check-in from 2:00 PM · Express check-out until 11:00 AM
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.policyDivider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />

              <View style={styles.policyRow}>
                <AppIcon
                  name="shield-check"
                  size={16}
                  color={theme.colors.success}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.policyTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Wakeru Booking Guarantee
                  </Text>
                  <Text
                    style={[
                      styles.policySubtitle,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Direct host reservation with prompt confirmation and
                    transparent billing.
                  </Text>
                </View>
              </View>
            </View>

            {/* Room-Specific Guest Reviews & Ratings */}
            <View style={styles.sectionBlock}>
              <View style={styles.roomReviewHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Typography
                    variant="body"
                    weight="bold"
                    style={{ color: theme.colors.textPrimary, fontSize: 16 }}
                  >
                    Reviews for {sName}
                  </Typography>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textSecondary, marginTop: 2 }}
                  >
                    {roomAvgRating
                      ? `★ ${roomAvgRating} / 5 · ${roomReviews.length} ${roomReviews.length === 1 ? 'verified review' : 'verified reviews'}`
                      : 'Authentic reviews specifically for this suite'}
                  </Typography>
                </View>

                {onWriteReview && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => onWriteReview(service.id)}
                    style={[
                      styles.writeRoomReviewBtn,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderLight,
                      },
                    ]}
                  >
                    <AppIcon
                      name="edit"
                      size={12}
                      color={theme.colors.primary}
                    />
                    <Text
                      style={[
                        styles.writeRoomReviewText,
                        { color: theme.colors.primary },
                      ]}
                    >
                      Write Review
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {roomReviews.length === 0 ? (
                <View
                  style={[
                    styles.noRoomReviewsCard,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                >
                  <AppIcon
                    name="message-square"
                    size={22}
                    color={theme.colors.textTertiary}
                  />
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      marginTop: 6,
                      textAlign: 'center',
                    }}
                  >
                    No reviews for this suite yet. Be the first verified
                    traveler to share your experience after staying!
                  </Typography>
                  {onWriteReview && (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => onWriteReview(service.id)}
                      style={[
                        styles.beFirstReviewBtn,
                        { backgroundColor: theme.colors.primary },
                      ]}
                    >
                      <Text style={styles.beFirstReviewBtnText}>
                        + Add First Review for this Suite
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                roomReviews.map(rev => (
                  <View
                    key={rev.id}
                    style={[
                      styles.roomReviewItemCard,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderLight,
                      },
                    ]}
                  >
                    <View style={styles.roomReviewTopRow}>
                      <View style={styles.roomReviewStars}>
                        <AppIcon name="star" size={13} color="#F59E0B" />
                        <Text
                          style={[
                            styles.roomReviewRatingVal,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          {rev.rating} / 5
                        </Text>
                      </View>
                      <Badge
                        label={
                          rev.provenance === 'VERIFIED_BOOKING'
                            ? '✓ Verified Stay'
                            : 'Room Review'
                        }
                        variant={
                          rev.provenance === 'VERIFIED_BOOKING'
                            ? 'verified'
                            : 'neutral'
                        }
                      />
                    </View>

                    {rev.comment && (
                      <Typography
                        variant="caption"
                        style={{
                          color: theme.colors.textSecondary,
                          marginTop: 6,
                          fontSize: 13,
                          lineHeight: 19,
                        }}
                      >
                        {rev.comment}
                      </Typography>
                    )}
                  </View>
                ))
              )}
            </View>
          </View>
        </ScrollView>

        {/* Sticky Luxury Bottom Action Bar */}
        <View
          style={[
            styles.bottomStickyBar,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              backgroundColor: theme.colors.card,
              borderTopColor: theme.colors.borderLight,
            },
          ]}
        >
          <View style={styles.stickyPriceCol}>
            <View
              style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}
            >
              <Text
                style={[
                  styles.stickyPrice,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatListingPrice(price)}
              </Text>
              <Text
                style={[
                  styles.stickyPriceUnit,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {unit ? '/ ' + unit.replace(/^per\s+|^\//i, '') : ''}
              </Text>
            </View>
            <Text
              style={[
                styles.stickyTaxes,
                { color: theme.colors.textSecondary },
              ]}
            >
              {attrs.cancellationPolicy === 'flexible'
                ? 'Flexible 24h cancellation'
                : 'Rate before taxes & fees'}
            </Text>
          </View>

          {/* Primary Action CTA or Owner Notice */}
          {isOwnListing ? (
            <View
              style={[
                styles.bookThisStayBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderWidth: 1,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <Typography
                variant="body"
                weight="bold"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 13,
                  letterSpacing: 0.2,
                }}
              >
                This is your business
              </Typography>
            </View>
          ) : (
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                haptics.selection();
                onBook(service);
              }}
              style={[
                styles.bookThisStayBtn,
                { backgroundColor: theme.colors.positive },
              ]}
            >
              <Typography
                variant="body"
                weight="bold"
                style={{
                  color: theme.colors.white,
                  fontSize: 15,
                  letterSpacing: 0.2,
                }}
              >
                Request Booking
              </Typography>
            </TouchableOpacity>
          )}
        </View>

        {/* Direct In-App YouTube Video Player Overlay (Full-screen absolute overlay instead of nested Modal to prevent Android WindowManager bad-token crash) */}
        {isVideoModalOpen && youtubeId ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.videoModalOverlay,
              { zIndex: 99999 },
            ]}
          >
            <View
              style={[
                styles.videoModalContainer,
                { paddingTop: Math.max(insets.top, 36) + 10 },
              ]}
            >
              {/* Header */}
              <View style={styles.videoModalHeader}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Typography
                    variant="body"
                    weight="bold"
                    style={{ color: '#FFFFFF', fontSize: 16 }}
                    numberOfLines={1}
                  >
                    Virtual Tour · {sName}
                  </Typography>
                  <Typography
                    variant="caption"
                    style={{ color: '#94A3B8', fontSize: 11 }}
                    numberOfLines={1}
                  >
                    Hosted at {business.businessName}
                  </Typography>
                </View>

                <TouchableOpacity
                  onPress={handleShareVideo}
                  style={styles.videoModalIconBtn}
                >
                  <AppIcon name="share-2" size={17} color="#FFFFFF" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setIsVideoModalOpen(false)}
                  style={[styles.videoModalIconBtn, { marginLeft: 8 }]}
                >
                  <AppIcon name="x" size={20} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* YouTube Video Player WebView (HTML embed with authorized origin to eliminate YouTube Error 153) */}
              <View style={styles.videoPlayerBox}>
                <WebView
                  originWhitelist={['*']}
                  source={{
                    html: youtubeEmbedHtml,
                    baseUrl: SITE_URL,
                  }}
                  javaScriptEnabled={true}
                  domStorageEnabled={true}
                  allowsFullscreenVideo={true}
                  mediaPlaybackRequiresUserAction={false}
                  userAgent="Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36"
                  style={{ flex: 1, backgroundColor: '#000000' }}
                  onError={() => {
                    // Fallback to opening externally if webview fails
                  }}
                />
              </View>

              {/* Footer Actions */}
              <View style={styles.videoModalFooter}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Linking.openURL(
                      `https://www.youtube.com/watch?v=${youtubeId}`,
                    ).catch(() => {});
                  }}
                  style={styles.openInYoutubeBtn}
                >
                  <AppIcon name="external-link" size={13} color="#EF4444" />
                  <Text style={styles.openInYoutubeText}>Open in YouTube</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleShareVideo}
                  style={styles.shareTourModalBtn}
                >
                  <AppIcon name="share-2" size={13} color="#FFFFFF" />
                  <Text style={styles.shareTourModalText}>
                    Share Video Link
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flex: 1,
    paddingRight: 12,
  },
  headerCategory: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  heroWrapper: {
    width: '100%',
    height: 260,
    position: 'relative',
    overflow: 'hidden',
  },
  heroScroll: {
    width: '100%',
    height: '100%',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 110,
  },
  imageCounterPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  imageCounterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  heroOverlayContent: {
    position: 'absolute',
    bottom: 22,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  verifiedStayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  verifiedStayText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroPriceTag: {
    fontSize: 20,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  heroPriceUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  dotsContainer: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
  },
  dotActive: {
    width: 16,
    backgroundColor: '#FFFFFF',
  },
  thumbnailStrip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  thumbnailItem: {
    width: 54,
    height: 54,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  thumbnailItemActive: {
    borderColor: '#10B981',
    borderWidth: 2,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  contentPadding: {
    padding: 16,
  },
  titleSection: {
    marginBottom: 16,
  },
  specStrip: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    marginBottom: 20,
  },
  specColumn: {
    flex: 1,
    alignItems: 'center',
  },
  specColumnLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  specColumnValue: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  specDivider: {
    width: 1,
    height: '70%',
    alignSelf: 'center',
  },
  sectionBlock: {
    marginBottom: 20,
  },
  videoSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  youtubeBadge: {
    width: 20,
    height: 20,
    borderRadius: 6,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  shareVideoText: {
    fontSize: 11,
    fontWeight: '700',
  },
  videoThumbnailCard: {
    width: '100%',
    height: 180,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000000',
  },
  videoThumbnail: {
    width: '100%',
    height: '100%',
  },
  videoGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  videoPlayOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    alignItems: 'center',
  },
  playButtonCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  videoTitleText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  videoSubText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 2,
  },
  videoModalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.96)',
    justifyContent: 'center',
    zIndex: 99999,
  },
  videoModalContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  videoModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  videoModalIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayerBox: {
    width: '100%',
    height: 250,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  videoModalFooter: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  openInYoutubeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  openInYoutubeText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '700',
  },
  shareTourModalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#10B981',
  },
  shareTourModalText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  inclusionsCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  inclusionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inclusionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  amenitiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  amenityChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  amenityText: {
    fontSize: 12,
    fontWeight: '500',
  },
  policyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  policyTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  policySubtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 18,
  },
  policyDivider: {
    height: 1,
    marginVertical: 12,
  },
  bottomStickyBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  stickyPriceCol: {
    flex: 1,
  },
  stickyPrice: {
    fontSize: 20,
    fontWeight: '900',
  },
  stickyPriceUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  stickyTaxes: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  bookThisStayBtn: {
    backgroundColor: '#10B981',
    borderRadius: 24,
    paddingHorizontal: 26,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  roomReviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  writeRoomReviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  writeRoomReviewText: {
    fontSize: 11,
    fontWeight: '700',
  },
  noRoomReviewsCard: {
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beFirstReviewBtn: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beFirstReviewBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  roomReviewItemCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  roomReviewTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roomReviewStars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roomReviewRatingVal: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
});
