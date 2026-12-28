import React from 'react';
import { View, Text, Pressable, Linking } from 'react-native';
import Animated, {
  FadeInDown,
  LinearTransition,
} from 'react-native-reanimated';
import { TabItem } from '../PremiumSegmentedTabs';
import { FieldConfig } from '../WizardForms';
import { useTheme } from '../../../../providers/ThemeProvider';
import { Theme } from '../../../../theme';
import { IContact } from '../../../../types/travelPlan.types';
import {
  contactPhoneHref,
  contactEmailHref,
} from '../../../../utils/plannerContactLinks';
import { haptics } from '../../../../utils/haptics';
import AppIcon from '../../../common/AppIcon';
import { Card } from '../../../ui';
import { headerStyles, contactStyles } from './plannerStyles';

// ─── Tabs Definition ─────────────────────────────────────────────
export const TABS: TabItem[] = [
  { id: 'Overview', label: 'Summary', icon: 'layout-dashboard' },
  { id: 'Itinerary', label: 'Itinerary', icon: 'calendar-days' },
  { id: 'Bookings', label: 'Bookings', icon: 'ticket' },
  { id: 'Packing', label: 'Packing & Tasks', icon: 'check-square' },
  { id: 'Documents', label: 'Docs', icon: 'file-text' },
  { id: 'Contacts', label: 'Contacts', icon: 'phone' },
];

export interface WizardConfig {
  title: string;
  icon: string;
  iconColor: string;
  fields: FieldConfig[];
  onSave: (values: Record<string, string>) => void;
  initialValues?: Record<string, string>;
}

export const BOOKING_CHOOSER_OPTIONS: Array<{
  id: string;
  label: string;
  subtitle: string;
  icon: string;
  accent: string;
  kind: 'flight' | 'hotel' | 'transport';
  transportType?: string;
}> = [
  {
    id: 'flight',
    label: 'Flight',
    subtitle: 'Boarding pass & gate',
    icon: 'plane-takeoff',
    accent: '#0284C7',
    kind: 'flight',
  },
  {
    id: 'hotel',
    label: 'Hotel / Stay',
    subtitle: 'Hotel, hostel or villa',
    icon: 'bed-double',
    accent: '#D97706',
    kind: 'hotel',
  },
  {
    id: 'train',
    label: 'Train',
    subtitle: 'Rail ticket & PNR',
    icon: 'train-front',
    accent: '#0F766E',
    kind: 'transport',
    transportType: 'train',
  },
  {
    id: 'bus',
    label: 'Bus',
    subtitle: 'Coach or shuttle pass',
    icon: 'bus',
    accent: '#4F46E5',
    kind: 'transport',
    transportType: 'bus',
  },
  {
    id: 'cab',
    label: 'Cab / Taxi',
    subtitle: 'Pickup & ride transfer',
    icon: 'car-taxi-front',
    accent: '#D97706',
    kind: 'transport',
    transportType: 'cab',
  },
  {
    id: 'ferry',
    label: 'Ferry',
    subtitle: 'Boat or sea crossing',
    icon: 'ship',
    accent: '#0284C7',
    kind: 'transport',
    transportType: 'ferry',
  },
  {
    id: 'car-rental',
    label: 'Car Rental',
    subtitle: 'Rental vehicle pass',
    icon: 'key-round',
    accent: '#059669',
    kind: 'transport',
    transportType: 'car-rental',
  },
  {
    id: 'other',
    label: 'Other Travel',
    subtitle: 'Metro or custom pass',
    icon: 'compass',
    accent: '#475569',
    kind: 'transport',
    transportType: 'other',
  },
];

// ─── Contact Helpers ──────────────────────────────────────────────
export function getContactColor(type: string, theme: Theme): string {
  const map: Record<string, string> = {
    emergency: '#EF4444',
    insurance: '#06B6D4',
    hotel: '#F59E0B',
    embassy: '#8B5CF6',
    localEmergency: '#10B981',
  };
  return map[type] || theme.colors.textSecondary;
}

export function getContactIcon(type: string): string {
  const map: Record<string, string> = {
    emergency: 'circle-alert',
    insurance: 'shield',
    hotel: 'home',
    embassy: 'flag',
    localEmergency: 'phone',
  };
  return map[type] || 'user';
}

export function getContactTypeLabel(type: string): string {
  const map: Record<string, string> = {
    emergency: 'Emergency',
    insurance: 'Insurance',
    hotel: 'Hotel',
    embassy: 'Embassy',
    localEmergency: 'Local Emergency',
  };
  return map[type] || type;
}

export function getCategoryConfig(category: string): {
  color: string;
  icon: string;
} {
  const map: Record<string, { color: string; icon: string }> = {
    Clothing: { color: '#06B6D4', icon: 'shirt' },
    Toiletries: { color: '#06B6D4', icon: 'sparkles' },
    Electronics: { color: '#8B5CF6', icon: 'smartphone' },
    Documents: { color: '#F59E0B', icon: 'file-text' },
    Health: { color: '#10B981', icon: 'heart-pulse' },
    'Health & Safety': { color: '#10B981', icon: 'heart-pulse' },
    General: { color: '#64748B', icon: 'package' },
    'Luxury Extras': { color: '#EC4899', icon: 'gem' },
    'Backpacking Gear': { color: '#F97316', icon: 'compass' },
    'Business Essentials': { color: '#6366F1', icon: 'briefcase' },
  };
  return map[category] || { color: '#64748B', icon: 'package' };
}

// ─── Premium Compact Section Header ──────────────────────────────
export function SectionHeader({
  title,
  icon,
  iconColor,
  count,
  action,
}: {
  title: string;
  icon: string;
  iconColor: string;
  count?: number;
  action?: { label: string; onPress: () => void; icon?: string };
}) {
  const theme = useTheme();

  return (
    <View style={headerStyles(theme).container}>
      <View style={headerStyles(theme).left}>
        <View
          style={[
            headerStyles(theme).iconBox,
            {
              backgroundColor: `${iconColor}14`,
              borderColor: `${iconColor}24`,
            },
          ]}
        >
          <AppIcon name={icon as any} size={14} color={iconColor} />
        </View>
        <Text
          style={[
            headerStyles(theme).title,
            { color: theme.colors.textPrimary },
          ]}
        >
          {title}
        </Text>
        {count !== undefined && (
          <View
            style={[
              headerStyles(theme).countPill,
              { backgroundColor: `${iconColor}12` },
            ]}
          >
            <Text style={[headerStyles(theme).countText, { color: iconColor }]}>
              {count}
            </Text>
          </View>
        )}
      </View>
      {action && (
        <Pressable
          onPress={() => {
            haptics.light();
            action.onPress();
          }}
          style={({ pressed }) => [
            headerStyles(theme).actionBtn,
            {
              borderColor: `${iconColor}30`,
              backgroundColor: `${iconColor}10`,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppIcon
            name={(action.icon || 'plus') as any}
            size={12}
            color={iconColor}
          />
          <Text style={[headerStyles(theme).actionLabel, { color: iconColor }]}>
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// ─── Booking Section Wrapper ─────────────────────────────────────
export function BookingSection({
  title,
  icon,
  color,
  count,
  onAdd,
  children,
}: {
  title: string;
  icon: string;
  color: string;
  count: number;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader
        title={title}
        icon={icon}
        iconColor={color}
        count={count}
        action={{ label: 'Add', onPress: onAdd }}
      />
      {children}
    </View>
  );
}

// ─── Compact Notion-Style Contact Card ───────────────────────────
export function ContactCard({
  contact,
  onEdit,
  onDelete,
  onSetPrimary,
  showSetPrimary,
}: {
  contact: IContact;
  onEdit: () => void;
  onDelete: () => void;
  onSetPrimary: () => void;
  showSetPrimary: boolean;
}) {
  const theme = useTheme();
  const color = getContactColor(contact.type, theme);

  const phoneHref = contactPhoneHref(contact.phone);
  const emailHref = contactEmailHref(contact.email);
  const handleCall = () => {
    if (phoneHref) Linking.openURL(phoneHref).catch(() => {});
  };

  const handleEmail = () => {
    if (emailHref) Linking.openURL(emailHref).catch(() => {});
  };

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(20)}
      layout={LinearTransition.springify()}
    >
      <View
        style={[
          contactStyles(theme).card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderLeftWidth: 3,
            borderLeftColor: color,
          },
        ]}
      >
        <View style={contactStyles(theme).mainRow}>
          {/* Avatar Icon */}
          <View
            style={[
              contactStyles(theme).avatar,
              { backgroundColor: `${color}14`, borderColor: `${color}28` },
            ]}
          >
            <AppIcon
              name={getContactIcon(contact.type) as any}
              size={15}
              color={color}
            />
          </View>

          {/* Contact Details */}
          <View style={contactStyles(theme).infoCol}>
            <View style={contactStyles(theme).nameRow}>
              <Text
                style={[
                  contactStyles(theme).nameText,
                  { color: theme.colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {contact.name}
              </Text>
              {contact.isPrimary && (
                <View style={contactStyles(theme).primaryPill}>
                  <Text style={contactStyles(theme).primaryText}>PRIMARY</Text>
                </View>
              )}
            </View>

            <View style={contactStyles(theme).typeRow}>
              <Text style={[contactStyles(theme).typeText, { color }]}>
                {getContactTypeLabel(contact.type).toUpperCase()}
              </Text>
              {contact.relation ? (
                <Text
                  style={[
                    contactStyles(theme).relationText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  · {contact.relation}
                </Text>
              ) : null}
              {contact.provider ? (
                <Text
                  style={[
                    contactStyles(theme).relationText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  · {contact.provider}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Micro Actions */}
          <View style={contactStyles(theme).actionGroup}>
            {showSetPrimary && (
              <Pressable
                onPress={() => {
                  haptics.light();
                  onSetPrimary();
                }}
                style={contactStyles(theme).iconBtn}
                hitSlop={6}
              >
                <AppIcon
                  name="star"
                  size={13}
                  color={theme.colors.textTertiary}
                />
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                haptics.light();
                onEdit();
              }}
              style={contactStyles(theme).iconBtn}
              hitSlop={6}
            >
              <AppIcon
                name="edit-2"
                size={13}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.light();
                onDelete();
              }}
              style={contactStyles(theme).iconBtn}
              hitSlop={6}
            >
              <AppIcon name="trash-2" size={13} color={theme.colors.danger} />
            </Pressable>
          </View>
        </View>

        {/* Contact Links Strip */}
        {(phoneHref || emailHref || contact.address || contact.policyNo) && (
          <View
            style={[
              contactStyles(theme).detailsStrip,
              {
                borderTopColor: theme.isDark
                  ? 'rgba(255, 255, 255, 0.05)'
                  : 'rgba(0, 0, 0, 0.04)',
              },
            ]}
          >
            {!!phoneHref && (
              <Pressable
                onPress={handleCall}
                style={contactStyles(theme).linkPill}
              >
                <AppIcon
                  name="phone"
                  size={11}
                  color={theme.colors.textSecondary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {contact.phone}
                </Text>
              </Pressable>
            )}

            {!!emailHref && (
              <Pressable
                onPress={handleEmail}
                style={contactStyles(theme).linkPill}
              >
                <AppIcon
                  name="mail"
                  size={11}
                  color={theme.colors.textSecondary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {contact.email}
                </Text>
              </Pressable>
            )}

            {!!contact.policyNo && (
              <View style={contactStyles(theme).linkPill}>
                <AppIcon
                  name="file-text"
                  size={11}
                  color={theme.colors.textTertiary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Policy: {contact.policyNo}
                </Text>
              </View>
            )}

            {!!contact.address && (
              <View style={contactStyles(theme).linkPill}>
                <AppIcon
                  name="map-pin"
                  size={11}
                  color={theme.colors.textTertiary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textTertiary },
                  ]}
                  numberOfLines={1}
                >
                  {contact.address}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </Animated.View>
  );
}
