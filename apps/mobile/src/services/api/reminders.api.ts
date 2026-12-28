import apiClient from './client';

export const remindersApi = {
  getMyReminders: (params?: {
    status?: string;
    type?: string;
    tripId?: string;
    targetUserId?: string;
    page?: number;
    limit?: number;
  }) => apiClient.get('/reminders', { params }),

  getIncomingReminders: () => apiClient.get('/reminders/incoming'),

  getTripReminders: (tripId: string) =>
    apiClient.get(`/reminders/trip/${tripId}`),

  create: (data: {
    targetUserId?: string;
    tripId?: string;
    type: string;
    title: string;
    message: string;
    frequency?: string;
    customDays?: number;
    nextTriggerAt?: string;
    timeZone?: string;
  }) => apiClient.post('/reminders', data),

  createSettlementReminder: (data: {
    toUserId: string;
    amount: number;
    currency?: string;
    tripId?: string;
    expenseId?: string;
    transactionId?: string;
  }) => apiClient.post('/reminders/settlement', data),

  createBudgetReminder: (data: {
    category: string;
    spentPercent: number;
    month?: Date | string;
  }) =>
    apiClient.post('/reminders/budget', {
      ...data,
      month:
        data.month instanceof Date
          ? data.month.toISOString().slice(0, 7)
          : data.month,
    }),

  complete: (reminderId: string) =>
    apiClient.patch(`/reminders/${reminderId}/complete`),

  reschedule: (
    reminderId: string,
    data: {
      nextTriggerAt: string;
      timeZone: string;
      expectedUpdatedAt?: string;
    },
  ) => apiClient.patch(`/reminders/${reminderId}/reschedule`, data),

  pause: (reminderId: string) =>
    apiClient.patch(`/reminders/${reminderId}/pause`),

  resume: (reminderId: string) =>
    apiClient.patch(`/reminders/${reminderId}/resume`),

  cancel: (reminderId: string, reason?: string) =>
    apiClient.delete(`/reminders/${reminderId}`, { params: { reason } }),

  pingUser: (data: {
    targetUserId: string;
    amount?: number;
    tripName?: string;
    tripId?: string;
    transactionId?: string;
    currency?: string;
    message?: string;
    expenseTitle?: string;
  }) => apiClient.post('/reminders/ping', data),
};
