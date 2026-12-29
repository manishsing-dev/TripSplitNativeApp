// components/common/CustomDatePickerModal.tsx
import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
} from 'date-fns';

import { useTheme } from '../../providers/ThemeProvider';
import { haptics } from '../../utils/haptics';

import { BottomSheet } from '../ui/BottomSheet';
import { Typography } from '../ui/Typography';
import AppIcon from './AppIcon';

import type { Theme } from '../../theme';

interface CustomDatePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectDate: (date: Date) => void;
  currentDate?: Date | null;
  title?: string;
}

export function CustomDatePickerModal({
  visible,
  onClose,
  onSelectDate,
  currentDate,
  title = 'Select a date',
}: CustomDatePickerModalProps) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={title}
      snapPoints={['58%', '72%']}
      scrollable={false}
      testID="custom-date-picker-sheet"
    >
      <DatePickerCalendar
        visible={visible}
        currentDate={currentDate}
        onSelectDate={onSelectDate}
      />
    </BottomSheet>
  );
}

/** Calendar content is reusable inside an already-open sheet. */
export function DatePickerCalendar({
  visible = true,
  currentDate,
  onSelectDate,
}: Pick<CustomDatePickerModalProps, 'currentDate' | 'onSelectDate'> & {
  visible?: boolean;
}) {
  const theme = useTheme();
  const [selectedDate, setSelectedDate] = useState(currentDate || new Date());
  const [activeMonth, setActiveMonth] = useState(
    startOfMonth(currentDate || new Date()),
  );

  useEffect(() => {
    const newDate = currentDate || new Date();
    setSelectedDate(newDate);
    setActiveMonth(startOfMonth(newDate));
  }, [currentDate, visible]);

  const handleDateSelect = (date: Date) => {
    haptics.light();
    onSelectDate(date);
  };

  const goToPreviousMonth = () => {
    haptics.light();
    setActiveMonth(subMonths(activeMonth, 1));
  };

  const goToNextMonth = () => {
    haptics.light();
    setActiveMonth(addMonths(activeMonth, 1));
  };

  // Days of week
  const daysOfWeek = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  // Calendar grid
  const monthStart = startOfMonth(activeMonth);
  const monthEnd = endOfMonth(activeMonth);
  const startDate = startOfWeek(monthStart);
  const endDate = endOfWeek(monthEnd);
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  return (
    <View style={{ paddingBottom: 12 }}>
      {/* Month Navigation */}
      <View style={navStyles(theme).header}>
        <Pressable
          onPress={goToPreviousMonth}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
        >
          <View style={navStyles(theme).navBtn}>
            <AppIcon
              name="chevron-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </View>
        </Pressable>
        <Typography variant="body" weight="bold" color="textPrimary">
          {format(activeMonth, 'MMMM yyyy')}
        </Typography>
        <Pressable
          onPress={goToNextMonth}
          accessibilityRole="button"
          accessibilityLabel="Next month"
        >
          <View style={navStyles(theme).navBtn}>
            <AppIcon
              name="chevron-right"
              size={20}
              color={theme.colors.textPrimary}
            />
          </View>
        </Pressable>
      </View>

      {/* Days of Week */}
      <View style={navStyles(theme).daysOfWeekRow}>
        {daysOfWeek.map(day => (
          <Typography
            key={day}
            variant="caption"
            weight="bold"
            color="textSecondary"
            align="center"
            style={{ flex: 1, textTransform: 'uppercase' }}
          >
            {day}
          </Typography>
        ))}
      </View>

      {/* Calendar Grid */}
      <View>
        {weeks.map((week, i) => (
          <View key={i} style={navStyles(theme).weekRow}>
            {week.map(day => {
              const isCurrentMonth = isSameMonth(day, activeMonth);
              const isSelected = isSameDay(day, selectedDate);

              return (
                <Pressable
                  key={day.toString()}
                  onPress={() => handleDateSelect(day)}
                  accessibilityRole="button"
                  accessibilityLabel={format(day, 'EEEE, MMMM d, yyyy')}
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    navStyles(theme).dayCell,
                    isSelected && navStyles(theme).dayCellSelected,
                  ]}
                >
                  <Typography
                    variant="bodySm"
                    weight="semibold"
                    color={
                      isSelected
                        ? 'accentOn'
                        : isCurrentMonth
                          ? 'textPrimary'
                          : 'textTertiary'
                    }
                    align="center"
                  >
                    {format(day, 'd')}
                  </Typography>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

function navStyles(theme: Theme) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 20,
    },
    navBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    daysOfWeekRow: {
      flexDirection: 'row',
      marginBottom: 12,
    },
    weekRow: {
      flexDirection: 'row',
    },
    dayCell: {
      flex: 1,
      aspectRatio: 1,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 99,
      margin: 2,
    },
    dayCellSelected: {
      backgroundColor: theme.colors.accent,
    },
  });
}
