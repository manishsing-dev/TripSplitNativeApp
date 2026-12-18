// src/components/trips/planner/BookingCards.tsx
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { format, isValid } from 'date-fns';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  IFlightDetail,
  IAccommodationDetail,
  ITransportDetail,
} from '../../../types/travelPlan.types';
import AppIcon from '../../common/AppIcon';
import { formatCompactCurrency } from '../../../formatters/currency';
import { haptics } from '../../../utils/haptics';
import type { Theme } from '../../../theme';

export interface QrPassTarget {
  title: string;
  subtitle: string;
  code: string;
  accentColor: string;
}

export interface TransportVisualMeta {
  typeKey: string;
  label: string;
  ticketHeader: string;
  icon: string;
  accent: string;
  gradient: [string, string, string];
  subtitle: string;
}

export const TRANSPORT_VISUAL_MAP: Record<string, TransportVisualMeta> = {
  train: {
    typeKey: 'train',
    label: 'Train',
    ticketHeader: 'TRAIN TICKET',
    icon: 'train-front',
    accent: '#0F766E',
    gradient: ['#134E4A', '#0F766E', '#14B8A6'],
    subtitle: 'Rail ticket, PNR & coach route',
  },
  bus: {
    typeKey: 'bus',
    label: 'Bus',
    ticketHeader: 'BUS PASS',
    icon: 'bus',
    accent: '#4F46E5',
    gradient: ['#312E81', '#4F46E5', '#818CF8'],
    subtitle: 'Intercity coach or shuttle',
  },
  cab: {
    typeKey: 'cab',
    label: 'Cab',
    ticketHeader: 'CAB DISPATCH',
    icon: 'car-taxi-front',
    accent: '#D97706',
    gradient: ['#92400E', '#D97706', '#F59E0B'],
    subtitle: 'Airport transfer or city cab',
  },
  taxi: {
    typeKey: 'taxi',
    label: 'Taxi',
    ticketHeader: 'TAXI PASS',
    icon: 'car-taxi-front',
    accent: '#D97706',
    gradient: ['#92400E', '#D97706', '#F59E0B'],
    subtitle: 'City taxi or metered ride',
  },
  ferry: {
    typeKey: 'ferry',
    label: 'Ferry',
    ticketHeader: 'FERRY BOARDING',
    icon: 'ship',
    accent: '#0284C7',
    gradient: ['#0C4A6E', '#0284C7', '#38BDF8'],
    subtitle: 'Boat, cruise or sea crossing',
  },
  'car rental': {
    typeKey: 'car rental',
    label: 'Car Rental',
    ticketHeader: 'RENTAL VOUCHER',
    icon: 'key-round',
    accent: '#059669',
    gradient: ['#064E3B', '#059669', '#34D399'],
    subtitle: 'Self-drive rental pickup',
  },
  'car-rental': {
    typeKey: 'car rental',
    label: 'Car Rental',
    ticketHeader: 'RENTAL VOUCHER',
    icon: 'key-round',
    accent: '#059669',
    gradient: ['#064E3B', '#059669', '#34D399'],
    subtitle: 'Self-drive rental pickup',
  },
  flight: {
    typeKey: 'flight',
    label: 'Air Hopper',
    ticketHeader: 'AIR TRANSFER',
    icon: 'plane',
    accent: '#0284C7',
    gradient: ['#0369A1', '#0EA5E9', '#38BDF8'],
    subtitle: 'Seaplane or short air hop',
  },
  other: {
    typeKey: 'other',
    label: 'Other Travel',
    ticketHeader: 'TRAVEL PASS',
    icon: 'compass',
    accent: '#475569',
    gradient: ['#1E293B', '#475569', '#64748B'],
    subtitle: 'Metro, cable car or custom',
  },
};

export function getTransportMeta(type?: string): TransportVisualMeta {
  const normalized = (type || 'other').trim().toLowerCase();
  return TRANSPORT_VISUAL_MAP[normalized] || TRANSPORT_VISUAL_MAP.other;
}

// ─── Date / Time / Code Helpers ──────────────────────────────────────────────
function formatSafeTime(timeStr?: string): string {
  if (!timeStr) return 'Time TBD';
  if (timeStr.includes('T')) {
    try {
      const d = new Date(timeStr);
      if (!isNaN(d.getTime())) return format(d, 'hh:mm a');
    } catch {}
  }
  if (/^\d{1,2}:\d{2}$/.test(timeStr.trim())) {
    const [h, m] = timeStr.trim().split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
  }
  return timeStr;
}

function formatSafeDate(dateStr?: string): string {
  if (!dateStr) return 'Date TBD';
  try {
    const d = new Date(dateStr);
    if (isValid(d)) return format(d, 'EEE, MMM d');
  } catch {}
  return dateStr;
}

function extractRouteCode(place?: string, fallback = 'TRV'): string {
  const cleaned = (place || '').trim();
  if (!cleaned) return fallback;
  const parenMatch = cleaned.match(/\(([A-Za-z]{3})\)/);
  if (parenMatch) return parenMatch[1].toUpperCase();
  if (/^[A-Za-z]{3}$/.test(cleaned)) return cleaned.toUpperCase();
  const letters = cleaned.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (letters.length >= 3) return letters.slice(0, 3);
  return (letters || fallback).padEnd(3, 'X').slice(0, 3);
}

function getNightsCount(checkIn?: string, checkOut?: string): number | null {
  if (!checkIn || !checkOut) return null;
  const d1 = new Date(checkIn);
  const d2 = new Date(checkOut);
  if (!isValid(d1) || !isValid(d2) || d2 <= d1) return null;
  return Math.max(1, Math.round((d2.getTime() - d1.getTime()) / 86_400_000));
}

// ─── Shared Ticket SVG Graphics ──────────────────────────────────────────────
const QR_GRID_SIZE = 21;

export function TicketQrSvg({
  code,
  size = 60,
}: {
  code: string;
  size?: number;
}) {
  const matrix = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: QR_GRID_SIZE }, () =>
      Array<boolean>(QR_GRID_SIZE).fill(false),
    );
    const stampFinder = (sx: number, sy: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          grid[sy + r][sx + c] =
            r === 0 ||
            r === 6 ||
            c === 0 ||
            c === 6 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        }
      }
    };
    stampFinder(0, 0);
    stampFinder(QR_GRID_SIZE - 7, 0);
    stampFinder(0, QR_GRID_SIZE - 7);
    for (let i = 8; i < QR_GRID_SIZE - 8; i += 1) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }
    let hash = 2166136261;
    const seed = code || 'TRIPSPLIT-PASS';
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < QR_GRID_SIZE; r += 1) {
      for (let c = 0; c < QR_GRID_SIZE; c += 1) {
        const inFinder =
          (r < 8 && c < 8) ||
          (r < 8 && c >= QR_GRID_SIZE - 8) ||
          (r >= QR_GRID_SIZE - 8 && c < 8);
        if (!inFinder && r !== 6 && c !== 6) {
          hash = (Math.imul(hash, 1664525) + 1013904223) | 0;
          grid[r][c] = (hash & 1) === 1;
        }
      }
    }
    return grid;
  }, [code]);

  const cell = size / QR_GRID_SIZE;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <G>
        {matrix.map((row, r) =>
          row.map((on, c) =>
            on ? (
              <Rect
                key={`${r}-${c}`}
                x={c * cell}
                y={r * cell}
                width={cell + 0.15}
                height={cell + 0.15}
                fill="#0F172A"
              />
            ) : null,
          ),
        )}
      </G>
    </Svg>
  );
}

export function TicketBarcodeSvg({
  code,
  color = '#0F172A',
  width = 185,
  height = 30,
}: {
  code: string;
  color?: string;
  width?: number;
  height?: number;
}) {
  const bars = useMemo(() => {
    let hash = 5381;
    const seed = code || 'TS-PASS';
    for (let i = 0; i < seed.length; i += 1) {
      hash = (Math.imul(hash, 33) ^ seed.charCodeAt(i)) | 0;
    }
    const items: Array<{ x: number; w: number }> = [];
    let x = 1;
    while (x < width - 2) {
      hash = (Math.imul(hash, 1664525) + 1013904223) | 0;
      const w = (Math.abs(hash) % 3) + 1;
      const gap = (Math.abs(hash >> 4) % 3) + 1.4;
      if (x + w <= width - 1) {
        items.push({ x, w });
      }
      x += w + gap;
    }
    return items;
  }, [code, width]);

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <G>
        {bars.map((b, idx) => (
          <Rect
            key={idx}
            x={b.x}
            y={0}
            width={b.w}
            height={height}
            fill={color}
          />
        ))}
      </G>
    </Svg>
  );
}

function TicketPerforationDivider({ theme }: { theme: Theme }) {
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.perforationRow}>
      <View
        style={[
          styles.cutoutLeft,
          {
            backgroundColor: theme.colors.background,
            borderColor: theme.colors.border,
          },
        ]}
      />
      <View
        style={[styles.dashedLine, { borderColor: theme.colors.borderStrong }]}
      />
      <View
        style={[
          styles.cutoutRight,
          {
            backgroundColor: theme.colors.background,
            borderColor: theme.colors.border,
          },
        ]}
      />
    </View>
  );
}

function HeaderActions({
  theme,
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
}: {
  theme: Theme;
  onEdit: () => void;
  onDelete: () => void;
  editLabel: string;
  deleteLabel: string;
}) {
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.headerActions}>
      <Pressable
        onPress={() => {
          haptics.light();
          onEdit();
        }}
        style={({ pressed }) => [
          styles.glassIconBtn,
          pressed && styles.pressedState,
        ]}
        hitSlop={8}
        accessibilityLabel={editLabel}
      >
        <AppIcon name="edit-2" size={13} color="#FFFFFF" />
      </Pressable>

      <Pressable
        onPress={() => {
          haptics.light();
          onDelete();
        }}
        style={({ pressed }) => [
          styles.glassIconBtn,
          styles.glassDeleteBtn,
          pressed && styles.pressedState,
        ]}
        hitSlop={8}
        accessibilityLabel={deleteLabel}
      >
        <AppIcon name="trash-2" size={13} color="#FEE2E2" />
      </Pressable>
    </View>
  );
}

// ============================================================================
// 1. FLIGHT BOARDING PASS CARD (Inspired by Sample Mobile Boarding Pass)
// ============================================================================
export function FlightCard({
  flight,
  onEdit,
  onDelete,
  onShowQr,
}: {
  flight: IFlightDetail;
  onEdit: () => void;
  onDelete: () => void;
  onShowQr?: (target: QrPassTarget) => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const fromCode = extractRouteCode(flight.from, 'DEP');
  const toCode = extractRouteCode(flight.to, 'ARR');
  const statusStr = (flight.status || 'confirmed').toLowerCase();
  const isConfirmed = statusStr === 'confirmed';
  const isCancelled = statusStr === 'cancelled';
  const refCode =
    flight.bookingRef ||
    flight.confirmationNo ||
    flight.flightNo ||
    'BOARDING-PASS';

  return (
    <View style={styles.ticketCard}>
      {/* Sky-Blue Aviation Header Banner */}
      <LinearGradient
        colors={['#0369A1', '#0EA5E9', '#38BDF8']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.headerGradient}
      >
        {/* Subtle Wing & Cloud Vector Graphic */}
        <View style={styles.skyDecor} pointerEvents="none">
          <Svg width={150} height={64} viewBox="0 0 150 64">
            <Path
              d="M20 56 C55 34, 98 18, 146 6 L132 34 C94 42, 56 50, 20 56 Z"
              fill="#FFFFFF"
              fillOpacity={0.22}
            />
            <Circle cx={34} cy={18} r={10} fill="#FFFFFF" fillOpacity={0.22} />
            <Circle cx={48} cy={21} r={12} fill="#FFFFFF" fillOpacity={0.18} />
          </Svg>
        </View>

        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIconCircle}>
              <AppIcon name="plane-takeoff" size={16} color="#FFFFFF" />
            </View>
            <View style={styles.titleColumn}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {flight.airline || 'Flight Boarding Pass'}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {[flight.flightNo || 'Direct', flight.type || 'departure']
                  .join(' · ')
                  .toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.headerRightGroup}>
            <View
              style={[
                styles.headerStatusPill,
                isCancelled
                  ? { backgroundColor: 'rgba(239,68,68,0.32)' }
                  : isConfirmed
                    ? { backgroundColor: 'rgba(16,185,129,0.28)' }
                    : { backgroundColor: 'rgba(245,158,11,0.3)' },
              ]}
            >
              <Text style={styles.headerStatusText}>
                {isCancelled
                  ? 'Cancelled'
                  : isConfirmed
                    ? 'Confirmed'
                    : 'Pending'}
              </Text>
            </View>
            <HeaderActions
              theme={theme}
              onEdit={onEdit}
              onDelete={onDelete}
              editLabel="Edit flight reservation"
              deleteLabel="Delete flight reservation"
            />
          </View>
        </View>
      </LinearGradient>

      {/* Main Route Hero */}
      <View style={styles.ticketBody}>
        <View style={styles.flightRouteRow}>
          <View style={styles.airportBlock}>
            <Text style={styles.airportCode}>{fromCode}</Text>
            <Text style={styles.airportCity} numberOfLines={1}>
              {flight.from || 'Origin'}
            </Text>
          </View>

          <View style={styles.flightArcCenter}>
            <Svg width={86} height={24} viewBox="0 0 86 24">
              <Path
                d="M4 19 Q43 2 82 19"
                fill="none"
                stroke="#0EA5E9"
                strokeWidth={1.6}
                strokeDasharray="3,3"
              />
            </Svg>
            <View style={styles.arcPlanePin}>
              <AppIcon name="plane" size={13} color="#0284C7" />
            </View>
            <Text style={styles.durationText} numberOfLines={1}>
              {flight.duration || 'Non-stop'}
            </Text>
          </View>

          <View style={[styles.airportBlock, { alignItems: 'flex-end' }]}>
            <Text style={styles.airportCode}>{toCode}</Text>
            <Text style={styles.airportCity} numberOfLines={1}>
              {flight.to || 'Destination'}
            </Text>
          </View>
        </View>

        {/* Boarding Spec Strip */}
        <View style={styles.specStrip}>
          <View style={styles.specCell}>
            <Text style={styles.specLabel}>DATE</Text>
            <Text style={styles.specValue} numberOfLines={1}>
              {formatSafeDate(flight.date)}
            </Text>
          </View>
          <View style={styles.specCell}>
            <Text style={styles.specLabel}>TIME</Text>
            <Text style={styles.specValue} numberOfLines={1}>
              {formatSafeTime(flight.time)}
            </Text>
          </View>
          <View style={styles.specCell}>
            <Text style={styles.specLabel}>TERM / GATE</Text>
            <Text style={styles.specValue} numberOfLines={1}>
              {[
                flight.terminal ? `T${flight.terminal}` : '',
                flight.gate ? `G${flight.gate}` : '',
              ]
                .filter(Boolean)
                .join(' · ') || 'TBD'}
            </Text>
          </View>
          <View style={[styles.specCell, { alignItems: 'flex-end' }]}>
            <Text style={styles.specLabel}>FARE</Text>
            <Text style={styles.specValue} numberOfLines={1}>
              {flight.cost != null && flight.cost > 0
                ? formatCompactCurrency(flight.cost)
                : 'Saved'}
            </Text>
          </View>
        </View>
      </View>

      <TicketPerforationDivider theme={theme} />

      {/* Barcode & Show QR Footer Stub */}
      <View style={styles.ticketFooterStub}>
        <View style={styles.barcodeCol}>
          <TicketBarcodeSvg
            code={refCode}
            color={theme.colors.textPrimary}
            width={165}
            height={26}
          />
          <Text style={styles.barcodeRefText} numberOfLines={1}>
            {[flight.flightNo, flight.bookingRef || flight.confirmationNo]
              .filter(Boolean)
              .join(' · ') || 'ELECTRONIC BOARDING PASS'}
          </Text>
        </View>

        {onShowQr ? (
          <Pressable
            onPress={() => {
              haptics.light();
              onShowQr({
                title: `${flight.airline || 'Flight'} · ${fromCode} → ${toCode}`,
                subtitle: [
                  flight.flightNo,
                  formatSafeDate(flight.date),
                  flight.time ? formatSafeTime(flight.time) : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                code: refCode,
                accentColor: '#0284C7',
              });
            }}
            style={({ pressed }) => [
              styles.showQrPill,
              pressed && styles.pressedState,
            ]}
          >
            <View style={styles.showQrBadge}>
              <AppIcon name="qr-code" size={12} color="#0F172A" />
            </View>
            <Text style={styles.showQrText}>Show QR »</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// ============================================================================
// 2. HOTEL / STAY VOUCHER CARD
// ============================================================================
export function HotelCard({
  hotel,
  onEdit,
  onDelete,
  onShowQr,
}: {
  hotel: IAccommodationDetail;
  onEdit: () => void;
  onDelete: () => void;
  onShowQr?: (target: QrPassTarget) => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const nights = getNightsCount(hotel.checkIn, hotel.checkOut);
  const confCode = hotel.confirmationNo || hotel.hotelName || 'STAY-PASS';

  return (
    <View style={styles.ticketCard}>
      {/* Warm Hospitality Header */}
      <LinearGradient
        colors={['#92400E', '#D97706', '#F59E0B']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.headerGradient}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIconCircle}>
              <AppIcon name="bed-double" size={16} color="#FFFFFF" />
            </View>
            <View style={styles.titleColumn}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {hotel.hotelName || 'Hotel & Stay'}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {nights
                  ? `${nights} ${nights === 1 ? 'NIGHT' : 'NIGHTS'} RESERVATION`
                  : 'ACCOMMODATION VOUCHER'}
              </Text>
            </View>
          </View>

          <HeaderActions
            theme={theme}
            onEdit={onEdit}
            onDelete={onDelete}
            editLabel="Edit hotel reservation"
            deleteLabel="Delete hotel reservation"
          />
        </View>
      </LinearGradient>

      <View style={styles.ticketBody}>
        {hotel.address ? (
          <View style={styles.addressRow}>
            <AppIcon
              name="map-pin"
              size={12}
              color={theme.colors.textTertiary}
            />
            <Text style={styles.addressText} numberOfLines={1}>
              {hotel.address}
            </Text>
          </View>
        ) : null}

        <View style={styles.datesSpanRow}>
          <View style={styles.dateBlock}>
            <Text style={styles.specLabel}>CHECK-IN</Text>
            <Text style={styles.dateBlockValue}>
              {formatSafeDate(hotel.checkIn)}
            </Text>
          </View>

          <View style={styles.nightsPill}>
            <Text style={styles.nightsPillText}>
              {nights ? `${nights}N` : '→'}
            </Text>
          </View>

          <View style={[styles.dateBlock, { alignItems: 'flex-end' }]}>
            <Text style={styles.specLabel}>CHECK-OUT</Text>
            <Text style={styles.dateBlockValue}>
              {formatSafeDate(hotel.checkOut)}
            </Text>
          </View>
        </View>
      </View>

      <TicketPerforationDivider theme={theme} />

      <View style={styles.ticketFooterStub}>
        <View style={styles.footerLeftMeta}>
          {hotel.confirmationNo ? (
            <View style={styles.metaBadge}>
              <AppIcon
                name="ticket"
                size={11}
                color={theme.colors.textSecondary}
              />
              <Text style={styles.metaCodeText}>#{hotel.confirmationNo}</Text>
            </View>
          ) : null}
          {hotel.contact ? (
            <View style={styles.metaItem}>
              <AppIcon
                name="phone"
                size={11}
                color={theme.colors.textTertiary}
              />
              <Text style={styles.metaText} numberOfLines={1}>
                {hotel.contact}
              </Text>
            </View>
          ) : null}
          {hotel.cost != null && hotel.cost > 0 ? (
            <Text style={styles.costText}>
              {formatCompactCurrency(hotel.cost)}
            </Text>
          ) : null}
        </View>

        {onShowQr ? (
          <Pressable
            onPress={() => {
              haptics.light();
              onShowQr({
                title: hotel.hotelName || 'Hotel Stay',
                subtitle: `${formatSafeDate(hotel.checkIn)} – ${formatSafeDate(hotel.checkOut)}`,
                code: confCode,
                accentColor: '#D97706',
              });
            }}
            style={({ pressed }) => [
              styles.outlineQrBtn,
              pressed && styles.pressedState,
            ]}
          >
            <AppIcon
              name="qr-code"
              size={13}
              color={theme.colors.textPrimary}
            />
            <Text style={styles.outlineQrText}>Pass</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// ============================================================================
// 3. TRAIN & OTHER TRAVEL TICKET CARD (Inspired by Sample Rail Ticket)
// ============================================================================
export function TransportCard({
  transport,
  onEdit,
  onDelete,
  onShowQr,
}: {
  transport: ITransportDetail;
  onEdit: () => void;
  onDelete: () => void;
  onShowQr?: (target: QrPassTarget) => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const meta = getTransportMeta(transport.type);
  const isTrain = meta.typeKey === 'train';
  const fromCode = extractRouteCode(transport.from, 'ORG');
  const toCode = extractRouteCode(transport.to, 'DST');
  const refCode =
    transport.pnr ||
    transport.bookingRef ||
    transport.operator ||
    `${meta.label.toUpperCase()}-PASS`;

  return (
    <View style={styles.ticketCard}>
      {/* Per-Type Header Banner */}
      <LinearGradient
        colors={meta.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.headerGradient}
      >
        {isTrain ? (
          <Text style={styles.trainStarsBand} numberOfLines={1}>
            ★ ★ ★ ★ ★ ★ ★ ★ ★ ★ ★ ★
          </Text>
        ) : null}

        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIconCircle}>
              <AppIcon name={meta.icon} size={16} color="#FFFFFF" />
            </View>
            <View style={styles.titleColumn}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {meta.ticketHeader}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {transport.operator || meta.label}
              </Text>
            </View>
          </View>

          <HeaderActions
            theme={theme}
            onEdit={onEdit}
            onDelete={onDelete}
            editLabel="Edit transport reservation"
            deleteLabel="Delete transport reservation"
          />
        </View>
      </LinearGradient>

      {/* Split QR + Route Layout (Inspired by Sample Train Ticket) */}
      <View style={styles.ticketBody}>
        <View style={styles.transitSplitRow}>
          <Pressable
            onPress={() => {
              if (!onShowQr) return;
              haptics.light();
              onShowQr({
                title: `${meta.ticketHeader} · ${transport.from || 'Origin'} → ${transport.to || 'Destination'}`,
                subtitle: [
                  transport.operator || meta.label,
                  formatSafeDate(transport.date),
                  transport.time ? formatSafeTime(transport.time) : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                code: refCode,
                accentColor: meta.accent,
              });
            }}
            style={({ pressed }) => [
              styles.miniQrBox,
              pressed && styles.pressedState,
            ]}
          >
            <TicketQrSvg code={refCode} size={52} />
            <Text style={styles.miniQrLabel} numberOfLines={1}>
              {transport.pnr ? transport.pnr.slice(0, 8) : 'TAP QR'}
            </Text>
          </Pressable>

          <View style={styles.transitRouteCol}>
            <View style={styles.transitRouteTop}>
              <View style={styles.airportBlock}>
                <Text style={styles.transitCode}>{fromCode}</Text>
                <Text style={styles.airportCity} numberOfLines={1}>
                  {transport.from || 'Origin'}
                </Text>
              </View>

              <View style={styles.transitMidArrow}>
                <AppIcon name={meta.icon} size={14} color={meta.accent} />
                <Text
                  style={[styles.transitArrowGlyph, { color: meta.accent }]}
                >
                  →
                </Text>
              </View>

              <View style={[styles.airportBlock, { alignItems: 'flex-end' }]}>
                <Text style={styles.transitCode}>{toCode}</Text>
                <Text style={styles.airportCity} numberOfLines={1}>
                  {transport.to || 'Destination'}
                </Text>
              </View>
            </View>

            <View style={styles.transitMetaStrip}>
              <View style={styles.metaItem}>
                <AppIcon
                  name="calendar"
                  size={11}
                  color={theme.colors.textTertiary}
                />
                <Text style={styles.metaText}>
                  {formatSafeDate(transport.date)}
                </Text>
              </View>
              {transport.time ? (
                <View style={styles.metaItem}>
                  <AppIcon
                    name="clock"
                    size={11}
                    color={theme.colors.textTertiary}
                  />
                  <Text style={styles.metaText}>
                    {formatSafeTime(transport.time)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </View>

      <TicketPerforationDivider theme={theme} />

      <View style={styles.ticketFooterStub}>
        <View style={styles.footerLeftMeta}>
          <View style={[styles.typePill, { backgroundColor: meta.accent }]}>
            <AppIcon name={meta.icon} size={10} color="#FFFFFF" />
            <Text style={styles.typePillText}>{meta.label.toUpperCase()}</Text>
          </View>
          {transport.pnr ? (
            <View style={styles.metaBadge}>
              <Text style={styles.metaCodeText}>PNR {transport.pnr}</Text>
            </View>
          ) : null}
          {transport.notes ? (
            <Text style={styles.metaText} numberOfLines={1}>
              {transport.notes}
            </Text>
          ) : null}
        </View>

        {transport.cost != null && transport.cost > 0 ? (
          <Text style={styles.costText}>
            {formatCompactCurrency(transport.cost)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const createStyles = (theme: Theme) =>
  StyleSheet.create({
    ticketCard: {
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.card,
      overflow: 'hidden',
      ...Platform.select({
        web: {
          boxShadow: theme.isDark
            ? '0 4px 16px rgba(0,0,0,0.4)'
            : '0 4px 14px rgba(15,23,42,0.06)',
        } as any,
        default: {
          elevation: 2,
        },
      }),
    },
    headerGradient: {
      paddingHorizontal: 14,
      paddingVertical: 12,
      position: 'relative',
      overflow: 'hidden',
    },
    skyDecor: {
      position: 'absolute',
      right: -8,
      top: -4,
    },
    trainStarsBand: {
      fontSize: 8,
      letterSpacing: 3,
      color: 'rgba(204,251,241,0.75)',
      marginBottom: 4,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      minWidth: 0,
    },
    headerIconCircle: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: 'rgba(255,255,255,0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleColumn: {
      flex: 1,
      gap: 1,
      minWidth: 0,
    },
    headerTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.2,
    },
    headerSubtitle: {
      fontSize: 10.5,
      fontWeight: '700',
      color: 'rgba(255,255,255,0.85)',
      letterSpacing: 0.5,
    },
    headerRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    headerStatusPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    headerStatusText: {
      fontSize: 10,
      fontWeight: '800',
      color: '#FFFFFF',
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    glassIconBtn: {
      width: 27,
      height: 27,
      borderRadius: 13.5,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    glassDeleteBtn: {
      backgroundColor: 'rgba(220,38,38,0.35)',
    },
    pressedState: {
      opacity: 0.72,
      transform: [{ scale: 0.96 }],
    },

    ticketBody: {
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 8,
      gap: 10,
    },
    flightRouteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    airportBlock: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    airportCode: {
      fontSize: 22,
      fontWeight: '900',
      color: theme.colors.textPrimary,
      letterSpacing: 0.4,
    },
    airportCity: {
      fontSize: 11.5,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    flightArcCenter: {
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      paddingHorizontal: 4,
    },
    arcPlanePin: {
      position: 'absolute',
      top: 0,
      backgroundColor: theme.colors.card,
      paddingHorizontal: 3,
      borderRadius: 999,
    },
    durationText: {
      fontSize: 10,
      fontWeight: '600',
      color: theme.colors.textTertiary,
      marginTop: -2,
    },

    specStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 9,
      paddingHorizontal: 11,
      borderRadius: 12,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      gap: 6,
    },
    specCell: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    specLabel: {
      fontSize: 9,
      fontWeight: '700',
      color: theme.colors.textTertiary,
      letterSpacing: 0.5,
    },
    specValue: {
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },

    // Perforation tear line
    perforationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 18,
      position: 'relative',
    },
    cutoutLeft: {
      width: 16,
      height: 16,
      borderRadius: 8,
      marginLeft: -8,
      borderWidth: 1,
    },
    dashedLine: {
      flex: 1,
      borderTopWidth: 1.5,
      borderStyle: 'dashed',
      marginHorizontal: 6,
    },
    cutoutRight: {
      width: 16,
      height: 16,
      borderRadius: 8,
      marginRight: -8,
      borderWidth: 1,
    },

    ticketFooterStub: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingTop: 6,
      paddingBottom: 12,
      gap: 10,
    },
    barcodeCol: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    barcodeRefText: {
      fontSize: 10,
      fontWeight: '600',
      color: theme.colors.textTertiary,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      letterSpacing: 0.5,
    },
    showQrPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: '#0F172A',
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
    },
    showQrBadge: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: '#BAE6FD',
      alignItems: 'center',
      justifyContent: 'center',
    },
    showQrText: {
      fontSize: 11,
      fontWeight: '800',
      color: '#FFFFFF',
    },

    // Hotel stay
    addressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    addressText: {
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    datesSpanRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    dateBlock: {
      gap: 2,
    },
    dateBlockValue: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    nightsPill: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(245,158,11,0.16)',
    },
    nightsPillText: {
      fontSize: 10.5,
      fontWeight: '800',
      color: '#D97706',
    },
    outlineQrBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      backgroundColor: theme.colors.surfaceElevated,
    },
    outlineQrText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },

    // Transit split layout
    transitSplitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    miniQrBox: {
      backgroundColor: '#FFFFFF',
      padding: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      gap: 3,
    },
    miniQrLabel: {
      fontSize: 8.5,
      fontWeight: '800',
      color: '#334155',
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    transitRouteCol: {
      flex: 1,
      minWidth: 0,
      gap: 8,
    },
    transitRouteTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
    },
    transitCode: {
      fontSize: 17,
      fontWeight: '900',
      color: theme.colors.textPrimary,
    },
    transitMidArrow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 4,
    },
    transitArrowGlyph: {
      fontSize: 13,
      fontWeight: '900',
    },
    transitMetaStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 10,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      paddingTop: 6,
    },
    typePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
    },
    typePillText: {
      fontSize: 9.5,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: 0.4,
    },

    footerLeftMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    metaItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    metaBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    metaText: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    metaCodeText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    costText: {
      fontSize: 13.5,
      fontWeight: '800',
      color: theme.colors.textPrimary,
      letterSpacing: -0.2,
    },
  });
