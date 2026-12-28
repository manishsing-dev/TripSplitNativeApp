// src/utils/reminder.utils.ts
import { isToday, isTomorrow, isThisWeek, isPast, parseISO } from 'date-fns';

export interface ReminderAPIModel {
  dueDate?: string;
  userId?: string;
  timeZone?: string;
  metadata?: Record<string, unknown>;
  _id: string;
  title: string;
  message: string;
  type: 'payment' | 'settlement' | 'budget' | 'custom';
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  frequency: 'once' | 'daily' | 'weekly' | 'monthly' | 'custom_days';
  nextTriggerAt?: string;
  lastTriggeredAt?: string;
  createdAt: string;
  updatedAt: string;
  targetUserId?: string;
  targetUserName?: string;
  tripId?: string;
  tripName?: string;
  escalationLevel: number;
  escalationInterval: number;
  channels?: string[];
  triggerCount: number;
  amount?: number;
  currency?: string;
  cancelledAt?: string;
  customDays?: number;
}

export function extractAmount(
  message?: string,
  title?: string,
  rawAmount?: number | string,
): string | null {
  if (rawAmount !== undefined && rawAmount !== null && rawAmount !== '') {
    const num = Number(rawAmount);
    if (!isNaN(num) && num > 0) {
      return num.toLocaleString('en-IN');
    }
  }
  const combined = `${title || ''} ${message || ''}`.trim();
  if (!combined) return null;

  // Match currency symbols like ₹, Rs, Rs., INR before or after amount
  const match = combined.match(
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:₹|rs\.?|inr|\/-)/i,
  );
  if (match) {
    return match[1] || match[2] || null;
  }

  // Look for numbers preceded by settlement keywords like pay, owe, due, amount, for, split
  const keywordMatch = combined.match(
    /(?:pay|settle|due|owe|for|split)\s+(?:of\s+)?(?:about\s+)?₹?\s*([\d,]+(?:\.\d+)?)/i,
  );
  if (keywordMatch) {
    return keywordMatch[1];
  }

  return null;
}

export function getInitials(name?: string): string {
  if (!name) return '?';
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export type TimelineGroup =
  | 'Overdue'
  | 'Today'
  | 'Tomorrow'
  | 'This Week'
  | 'Later'
  | 'Completed'
  | 'Paused'
  | 'Cancelled';

export function getTimelineGroup(reminder: ReminderAPIModel): TimelineGroup {
  if (reminder.status === 'completed') return 'Completed';
  if (reminder.status === 'cancelled') return 'Cancelled';
  if (reminder.status === 'paused') return 'Paused';

  if (!reminder.nextTriggerAt) return 'Later';
  const nextDate = parseISO(reminder.nextTriggerAt);

  if (isPast(nextDate) && !isToday(nextDate)) return 'Overdue';
  if (isToday(nextDate)) return 'Today';
  if (isTomorrow(nextDate)) return 'Tomorrow';
  if (isThisWeek(nextDate)) return 'This Week';
  return 'Later';
}

export function groupRemindersByTimeline(reminders: ReminderAPIModel[]) {
  const groups: Record<TimelineGroup, ReminderAPIModel[]> = {
    Overdue: [],
    Today: [],
    Tomorrow: [],
    'This Week': [],
    Later: [],
    Completed: [],
    Paused: [],
    Cancelled: [],
  };

  reminders.forEach(r => {
    const group = getTimelineGroup(r);
    if (groups[group]) {
      groups[group].push(r);
    }
  });

  return groups;
}

export function calculateCompletionRate(reminders: ReminderAPIModel[]): number {
  if (!reminders.length) return 0;
  const completed = reminders.filter(r => r.status === 'completed').length;
  return Math.round((completed / reminders.length) * 100);
}
