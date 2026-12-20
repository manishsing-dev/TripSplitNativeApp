import React from 'react';
import { StyleSheet, Platform } from 'react-native';
import { Theme } from '../../../../theme';

// ─── STYLES ──────────────────────────────────────────────────────
export const contactListStyles = (isDesktop: boolean) => ({
  flexDirection: isDesktop ? ('row' as const) : ('column' as const),
  flexWrap: isDesktop ? ('wrap' as const) : ('nowrap' as const),
  gap: 8,
});

export function headerStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    left: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flex: 1,
    },
    iconBox: {
      width: 26,
      height: 26,
      borderRadius: 7,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    countPill: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    countText: {
      fontSize: 10,
      fontWeight: '700',
    },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 7,
      borderWidth: 1,
    },
    actionLabel: {
      fontSize: 11,
      fontWeight: '600',
    },
  });
}

export function contactStyles(theme: Theme) {
  return StyleSheet.create({
    card: {
      borderRadius: 12,
      borderWidth: 1,
      padding: 12,
      gap: 10,
    },
    mainRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    avatar: {
      width: 34,
      height: 34,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    infoCol: {
      flex: 1,
      gap: 2,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    nameText: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    primaryPill: {
      backgroundColor: 'rgba(37, 99, 235, 0.12)',
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    primaryText: {
      fontSize: 9,
      fontWeight: '800',
      color: theme.colors.accent,
      letterSpacing: 0.3,
    },
    typeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    typeText: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.4,
    },
    relationText: {
      fontSize: 11,
      fontWeight: '500',
    },
    actionGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    iconBtn: {
      padding: 5,
      borderRadius: 6,
    },
    detailsStrip: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      paddingTop: 8,
      borderTopWidth: 1,
    },
    linkPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: theme.isDark
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(0, 0, 0, 0.03)',
    },
    linkText: {
      fontSize: 11,
      fontWeight: '500',
    },
  });
}

export function taskStyles(theme: Theme) {
  return StyleSheet.create({
    wrapper: {
      borderRadius: 12,
      borderWidth: 1,
      overflow: 'hidden',
    },
    progressStrip: {
      padding: 12,
      gap: 6,
      borderBottomWidth: 1,
    },
    progressLabel: {
      fontSize: 11,
      fontWeight: '600',
    },
    progressPill: {
      paddingHorizontal: 7,
      paddingVertical: 1.5,
      borderRadius: 999,
      backgroundColor: 'rgba(234, 88, 12, 0.12)',
    },
    progressPillText: {
      fontSize: 10,
      fontWeight: '800',
      color: '#EA580C',
    },
    progressTrack: {
      height: 4,
      borderRadius: 2,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 2,
    },
    list: {
      paddingHorizontal: 12,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 9,
      gap: 10,
    },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
    },
    taskText: {
      fontSize: 13,
      fontWeight: '500',
      lineHeight: 18,
    },
    dueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    dueText: {
      fontSize: 10,
      fontWeight: '500',
    },
    priorityPill: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: 4,
      borderWidth: 1,
    },
    priorityText: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.3,
    },
    actionBtn: {
      padding: 6,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
    },
    topActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3.5,
      borderRadius: 6,
      borderWidth: 1,
    },
    topActionText: {
      fontSize: 10,
      fontWeight: '700',
    },
    catHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderBottomWidth: 1,
    },
    catIconBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    catTitle: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    catCountPill: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: 999,
    },
    catCountText: {
      fontSize: 10,
      fontWeight: '700',
    },
    qtyPill: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    qtyText: {
      fontSize: 10,
      fontWeight: '700',
    },
  });
}

export function layoutStyles(theme: Theme) {
  return StyleSheet.create({
    root: { flex: 1 },
    centerContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 40,
    },
    loadingText: { fontSize: 13, fontWeight: '500', marginTop: 12 },
    tabBarWrapper: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 10,
    },
    scrollContent: {
      paddingBottom: 100,
    },

    // Desktop Split Pane
    desktopContainer: {
      flexDirection: 'row',
      gap: 20,
      alignItems: 'flex-start',
      width: '100%',
      minWidth: 0,
    },
    desktopMainCol: {
      flex: 1,
      width: '100%',
      minWidth: 0,
    },
    desktopSideCol: {
      width: 300,
      flexShrink: 0,
      gap: 14,
      position: Platform.OS === 'web' ? ('sticky' as any) : 'relative',
      top: Platform.OS === 'web' ? 16 : 0,
    },

    // Launch Banner
    launchBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      gap: 12,
    },
    launchIcon: {
      width: 32,
      height: 32,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    launchTitle: {
      fontSize: 13,
      fontWeight: '700',
    },
    launchSub: {
      fontSize: 11,
      fontWeight: '400',
    },
    launchBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 7,
    },
    launchBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#FFFFFF',
    },

    // Notepad
    notepadCard: {
      borderRadius: 12,
      borderWidth: 1,
      padding: 12,
      gap: 6,
    },
    notesInput: {
      minHeight: 90,
      fontSize: 13,
      lineHeight: 20,
      textAlignVertical: 'top',
    },
    notesFooter: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    notesAutoSave: {
      fontSize: 10,
      fontWeight: '500',
    },
    sideNotepadTitle: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    sideNotesInput: {
      minHeight: 70,
      fontSize: 12,
      lineHeight: 18,
      textAlignVertical: 'top',
    },

    // Reminders
    emptyReminders: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
    },
    emptyRemindersText: {
      fontSize: 11,
      fontWeight: '500',
      flex: 1,
    },
    reminderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: 10,
      borderWidth: 1,
    },
    reminderTitle: {
      fontSize: 12,
      fontWeight: '600',
    },
    reminderMsg: {
      fontSize: 10,
      fontWeight: '400',
    },
    activeBadge: {
      backgroundColor: 'rgba(16, 185, 129, 0.12)',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    activeBadgeText: {
      fontSize: 9,
      fontWeight: '800',
      color: '#10B981',
    },

    // Itinerary Header
    itineraryHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 10,
    },
    itineraryTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flex: 1,
    },
    tabIconBox: {
      width: 26,
      height: 26,
      borderRadius: 7,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itineraryTitle: {
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    dayCountPill: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    dayCountText: {
      fontSize: 10,
      fontWeight: '800',
    },
    aiPlanBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 7,
      borderWidth: 1,
    },
    aiPlanText: {
      fontSize: 11,
      fontWeight: '700',
    },
    addDayBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 7,
    },
    addDayBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#FFFFFF',
    },

    // Day Chips
    dayChip: {
      paddingHorizontal: 10,
      paddingVertical: 4.5,
      borderRadius: 7,
      borderWidth: 1,
    },
    dayChipText: {
      fontSize: 11,
      fontWeight: '600',
    },
  });
}

export function modalStyles(theme: Theme) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    container: {
      width: '100%',
      maxWidth: 380,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center',
      gap: 12,
      borderWidth: 1,
      borderColor: theme.isDark
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(0, 0, 0, 0.08)',
    },
    iconCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    title: {
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
      letterSpacing: -0.3,
    },
    subtitle: {
      fontSize: 13,
      fontWeight: '400',
      textAlign: 'center',
      lineHeight: 19,
    },
    btnRow: {
      flexDirection: 'row',
      gap: 8,
      width: '100%',
      marginTop: 8,
    },
    cancelBtn: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 8,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelBtnText: {
      fontSize: 13,
      fontWeight: '600',
    },
    confirmBtn: {
      flex: 1,
      flexDirection: 'row',
      paddingVertical: 9,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    confirmBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });
}
