export interface MappedRoute {
  name: string;
  params?: Record<string, any>;
}

export function mapPathToRoute(
  path: string,
  params?: Record<string, any>,
): MappedRoute {
  const cleanPath = (path.split('?')[0] || '').replace(/^\/|\/$/g, '');
  const queryParams: Record<string, any> = { ...params };

  if (path.includes('?')) {
    const queryString = path.split('?')[1] || '';
    const searchParams = new URLSearchParams(queryString);
    searchParams.forEach((val, key) => {
      queryParams[key] = val;
    });
  }

  // Tabs — accept both (app)/(tabs)/X and (app)/X shorthand forms
  if (
    cleanPath === '(app)/(tabs)/home' ||
    cleanPath === '(app)/home' ||
    cleanPath === 'home' ||
    cleanPath === ''
  ) {
    return { name: 'Tabs', params: { screen: 'TripsTab', ...queryParams } };
  }
  if (
    cleanPath === '(app)/(tabs)/dashboard' ||
    cleanPath === '(app)/dashboard' ||
    cleanPath === 'dashboard'
  ) {
    return { name: 'Tabs', params: { screen: 'Home', ...queryParams } };
  }
  if (cleanPath === '(app)/(tabs)/trips') {
    return { name: 'Tabs', params: { screen: 'TripsTab', ...queryParams } };
  }
  if (
    cleanPath === '(app)/trips' ||
    cleanPath === 'trips' ||
    cleanPath === '(app)/trips/index' ||
    cleanPath === 'trips/index' ||
    cleanPath === '(app)/trips/all' ||
    cleanPath === 'trips/all'
  ) {
    return {
      name: 'AllTrips',
      params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
    };
  }
  if (
    cleanPath === '(app)/(tabs)/expenses' ||
    cleanPath === '(app)/expenses' ||
    cleanPath === 'expenses'
  ) {
    return { name: 'Tabs', params: { screen: 'ExpensesTab', ...queryParams } };
  }
  if (
    cleanPath === '(app)/(tabs)/finance' ||
    cleanPath === '(app)/finance' ||
    cleanPath === 'finance'
  ) {
    return { name: 'Tabs', params: { screen: 'FinanceTab', ...queryParams } };
  }
  if (cleanPath === '(app)/(tabs)/notifications') {
    return {
      name: 'Tabs',
      params: { screen: 'NotificationsTab', ...queryParams },
    };
  }
  if (cleanPath === '(app)/notifications' || cleanPath === 'notifications') {
    return {
      name: 'Notifications',
      params: queryParams,
    };
  }
  // ⚠️  (app)/profile  →  ProfileTab  (this was the missing mapping causing the crash)
  if (
    cleanPath === '(app)/(tabs)/profile' ||
    cleanPath === '(app)/profile' ||
    cleanPath === 'profile'
  ) {
    return { name: 'Tabs', params: { screen: 'ProfileTab', ...queryParams } };
  }
  if (cleanPath === '(app)/(tabs)/create' || cleanPath === 'create') {
    return { name: 'CreateTrip', params: queryParams };
  }

  // Auth routes
  if (cleanPath === '(auth)/login' || cleanPath === 'login')
    return { name: 'Login', params: queryParams };
  if (cleanPath === '(auth)/register' || cleanPath === 'register')
    return { name: 'Register', params: queryParams };
  if (cleanPath === '(auth)/forgot-password' || cleanPath === 'forgot-password')
    return { name: 'ForgotPassword', params: queryParams };
  if (cleanPath === '(auth)/set-password' || cleanPath === 'set-password')
    return { name: 'SetPassword', params: queryParams };
  if (cleanPath === '(auth)/two-factor' || cleanPath === 'two-factor')
    return { name: 'TwoFactorChallenge', params: queryParams };
  if (cleanPath === '(auth)/onboarding' || cleanPath === 'onboarding')
    return { name: 'Onboarding', params: queryParams };
  if (cleanPath === '(auth)/verify-email' || cleanPath === 'verify-email')
    return { name: 'VerifyEmail', params: queryParams };

  // Common root screens
  if (cleanPath === 'create-trip' || cleanPath === '(app)/create-trip')
    return { name: 'CreateTrip', params: queryParams };
  if (cleanPath === 'friends' || cleanPath === '(app)/friends')
    return { name: 'Friends', params: queryParams };
  if (cleanPath === 'analytics' || cleanPath === '(app)/analytics')
    return { name: 'Analytics', params: queryParams };
  if (cleanPath === 'achievements' || cleanPath === '(app)/achievements')
    return { name: 'Achievements', params: queryParams };
  if (cleanPath === 'appearance' || cleanPath === '(app)/appearance')
    return { name: 'Appearance', params: queryParams };
  if (cleanPath === 'insights' || cleanPath === '(app)/insights')
    return { name: 'Insights', params: queryParams };
  if (cleanPath === 'invitations' || cleanPath === '(app)/invitations')
    return { name: 'Invitations', params: queryParams };
  if (cleanPath === 'privacy' || cleanPath === '(app)/privacy')
    return { name: 'Privacy', params: queryParams };
  if (
    cleanPath === 'profile/two-factor' ||
    cleanPath === '(app)/profile/two-factor' ||
    cleanPath === 'two-factor-settings'
  )
    return { name: 'TwoFactorSettings', params: queryParams };
  if (cleanPath === 'search' || cleanPath === '(app)/search')
    return { name: 'TravelSearch', params: {} };
  if (cleanPath === 'quick-actions' || cleanPath === '(app)/quick-actions')
    return { name: 'QuickActions', params: queryParams };
  if (cleanPath === 'reminders' || cleanPath === '(app)/reminders')
    return { name: 'Reminders', params: queryParams };
  if (cleanPath === 'requests' || cleanPath === '(app)/requests')
    return { name: 'Requests', params: queryParams };
  if (cleanPath === 'receipts/upload' || cleanPath === '(app)/receipts/upload')
    return { name: 'ReceiptUpload', params: queryParams };

  // Settlements
  if (
    cleanPath === 'settlements' ||
    cleanPath === '(app)/settlements' ||
    cleanPath === 'settlements/create' ||
    cleanPath === '(app)/settlements/create'
  )
    return { name: 'SettlementsList', params: queryParams };
  const settlementMatch = cleanPath.match(
    /^(?:\(app\)\/)?settlements\/([^/]+)$/,
  );
  if (settlementMatch) {
    return {
      name: 'SettlementDetails',
      params: { tripId: settlementMatch[1], ...queryParams },
    };
  }

  // Finance sub-routes
  if (cleanPath === 'finance/add' || cleanPath === '(app)/finance/add')
    return { name: 'FinanceAdd', params: queryParams };
  if (cleanPath === 'finance/budget' || cleanPath === '(app)/finance/budget')
    return { name: 'FinanceBudget', params: queryParams };
  if (
    cleanPath === 'finance/timeline' ||
    cleanPath === '(app)/finance/timeline'
  )
    return { name: 'FinanceTimeline', params: queryParams };
  if (
    cleanPath === 'finance/transactions' ||
    cleanPath === '(app)/finance/transactions'
  )
    return { name: 'FinanceTransactions', params: queryParams };
  if (
    cleanPath === 'finance/transaction/create' ||
    cleanPath === '(app)/finance/transaction/create'
  )
    return { name: 'TransactionCreate', params: queryParams };

  const transEditMatch = cleanPath.match(
    /^(?:\(app\)\/)?finance\/transaction\/edit\/([^/]+)$/,
  );
  if (transEditMatch) {
    return {
      name: 'TransactionEdit',
      params: { id: transEditMatch[1], ...queryParams },
    };
  }
  const transDetailMatch = cleanPath.match(
    /^(?:\(app\)\/)?finance\/transaction\/([^/]+)$/,
  );
  if (transDetailMatch) {
    return {
      name: 'TransactionDetails',
      params: { id: transDetailMatch[1], ...queryParams },
    };
  }

  // Profile sub-routes
  if (cleanPath === 'profile/banking' || cleanPath === '(app)/profile/banking')
    return { name: 'Banking', params: queryParams };
  if (
    cleanPath === 'profile/change-password' ||
    cleanPath === '(app)/profile/change-password'
  )
    return { name: 'ChangePassword', params: queryParams };
  if (
    cleanPath === 'profile/dashboard' ||
    cleanPath === '(app)/profile/dashboard'
  )
    return { name: 'ProfileDashboard', params: queryParams };
  if (cleanPath === 'profile/edit' || cleanPath === '(app)/profile/edit')
    return { name: 'ProfileEdit', params: queryParams };
  if (
    cleanPath === 'profile/feedback' ||
    cleanPath === '(app)/profile/feedback'
  )
    return { name: 'Feedback', params: queryParams };
  if (cleanPath === 'profile/reviews' || cleanPath === '(app)/profile/reviews')
    return { name: 'Reviews', params: queryParams };
  if (
    cleanPath === 'profile/review-detail' ||
    cleanPath === '(app)/profile/review-detail'
  )
    return { name: 'ReviewDetail', params: queryParams };
  if (
    cleanPath === 'profile/sessions' ||
    cleanPath === '(app)/profile/sessions'
  )
    return { name: 'Sessions', params: queryParams };
  if (
    cleanPath === 'profile/danger-zone' ||
    cleanPath === '(app)/profile/danger-zone'
  )
    return { name: 'Privacy', params: queryParams };

  // Person & Chat fallback
  const personMatch = cleanPath.match(
    /^(?:\(app\)\/)?(?:person|chat)\/([^/]+)$/,
  );
  if (personMatch) {
    return {
      name: 'PersonProfile',
      params: { userId: personMatch[1], ...queryParams },
    };
  }

  // Expenses
  if (
    cleanPath === 'expenses/create' ||
    cleanPath === '(app)/expenses/create' ||
    cleanPath === 'expenses/new' ||
    cleanPath === '(app)/expenses/new'
  )
    return { name: 'ExpenseCreate', params: queryParams };
  const expMatch = cleanPath.match(/^(?:\(app\)\/)?expenses\/([^/]+)$/);
  if (expMatch) {
    return {
      name: 'ExpenseDetails',
      params: { id: expMatch[1], ...queryParams },
    };
  }

  // Community Trip Blueprints
  if (
    cleanPath === 'community' ||
    cleanPath === '(app)/community' ||
    cleanPath === 'community/index' ||
    cleanPath === '(app)/community/index'
  ) {
    return { name: 'CommunityPlans', params: queryParams };
  }
  const blueprintDetailMatch = cleanPath.match(
    /^(?:\(app\)\/)?(?:community|blueprint)\/([^/]+)$/,
  );
  if (blueprintDetailMatch) {
    return {
      name: 'CommunityBlueprintDetail',
      params: { slug: blueprintDetailMatch[1], ...queryParams },
    };
  }

  // Trips sub-routes
  if (cleanPath === 'trips/join' || cleanPath === '(app)/trips/join')
    return { name: 'TripJoin', params: queryParams };

  const tripAddExpMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/(?:add-expense|expenses\/new)$/,
  );
  if (tripAddExpMatch)
    return {
      name: 'AddExpense',
      params: { id: tripAddExpMatch[1], ...queryParams },
    };

  const tripEditExpMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/edit-expense$/,
  );
  if (tripEditExpMatch)
    return {
      name: 'EditExpense',
      params: { id: tripEditExpMatch[1], ...queryParams },
    };

  const tripAddStopMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/add-stop$/,
  );
  if (tripAddStopMatch)
    return {
      name: 'AddStop',
      params: { id: tripAddStopMatch[1], ...queryParams },
    };

  const tripEditStopMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/edit-stop$/,
  );
  if (tripEditStopMatch)
    return {
      name: 'EditStop',
      params: { id: tripEditStopMatch[1], ...queryParams },
    };

  const tripStopDetailMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/stops\/([^/]+)$/,
  );
  if (tripStopDetailMatch) {
    if (tripStopDetailMatch[2] === 'reorder') {
      return {
        name: 'TripStopsReorder',
        params: { id: tripStopDetailMatch[1], ...queryParams },
      };
    }
    return {
      name: 'TripStopDetails',
      params: {
        id: tripStopDetailMatch[1],
        stopId: tripStopDetailMatch[2],
        ...queryParams,
      },
    };
  }

  const tripAnalyticsMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/analytics$/,
  );
  if (tripAnalyticsMatch)
    return {
      name: 'TripAnalytics',
      params: { id: tripAnalyticsMatch[1], ...queryParams },
    };

  const tripExpensesMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/expenses$/,
  );
  if (tripExpensesMatch)
    return {
      name: 'TripExpenses',
      params: { id: tripExpensesMatch[1], ...queryParams },
    };

  const tripInsightsMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/insights$/,
  );
  if (tripInsightsMatch)
    return {
      name: 'TripInsights',
      params: { id: tripInsightsMatch[1], ...queryParams },
    };

  const tripLeaderboardMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/leaderboard$/,
  );
  if (tripLeaderboardMatch)
    return {
      name: 'TripLeaderboard',
      params: { id: tripLeaderboardMatch[1], ...queryParams },
    };

  const tripMapMatch = cleanPath.match(/^(?:\(app\)\/)?trips\/([^/]+)\/map$/);
  if (tripMapMatch)
    return { name: 'TripMap', params: { id: tripMapMatch[1], ...queryParams } };

  const tripSettingsMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/settings$/,
  );
  if (tripSettingsMatch)
    return {
      name: 'TripSettings',
      params: { id: tripSettingsMatch[1], ...queryParams },
    };

  const tripStoryMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/story$/,
  );
  if (tripStoryMatch)
    return {
      name: 'TripStory',
      params: { id: tripStoryMatch[1], ...queryParams },
    };

  const tripSummaryMatch = cleanPath.match(
    /^(?:\(app\)\/)?trips\/([^/]+)\/summary$/,
  );
  if (tripSummaryMatch)
    return {
      name: 'TripSummary',
      params: { id: tripSummaryMatch[1], ...queryParams },
    };

  const tripDetailMatch = cleanPath.match(/^(?:\(app\)\/)?trips\/([^/]+)$/);
  if (
    tripDetailMatch &&
    tripDetailMatch[1] !== 'index' &&
    tripDetailMatch[1] !== 'all'
  )
    return {
      name: 'TripDetails',
      params: { id: tripDetailMatch[1], ...queryParams },
    };

  // Local & Travel routes
  if (cleanPath === 'explore' || cleanPath === '(app)/explore')
    return { name: 'Explore', params: queryParams };
  if (cleanPath === 'explore/compare' || cleanPath === '(app)/explore/compare')
    return { name: 'CompareBusinesses', params: queryParams };
  const busDetailMatch = cleanPath.match(
    /^(?:\(app\)\/)?explore\/business\/([^/]+)$/,
  );
  if (busDetailMatch)
    return {
      name: 'BusinessDetail',
      params: { id: busDetailMatch[1], ...queryParams },
    };
  const orgPortfolioMatch = cleanPath.match(
    /^(?:\(app\)\/)?explore\/org\/([^/]+)$/,
  );
  if (orgPortfolioMatch)
    return {
      name: 'OrganizationPortfolio',
      params: { slug: orgPortfolioMatch[1], ...queryParams },
    };

  if (cleanPath === 'bookings' || cleanPath === '(app)/bookings')
    return { name: 'Bookings', params: queryParams };
  const bookingDetailMatch = cleanPath.match(
    /^(?:\(app\)\/)?bookings\/([^/]+)$/,
  );
  if (bookingDetailMatch)
    return {
      name: 'BookingDetail',
      params: { id: bookingDetailMatch[1], ...queryParams },
    };

  const reservationDetailMatch = cleanPath.match(
    /^(?:\(app\)\/)?reservations\/([^/]+)$/,
  );
  if (reservationDetailMatch)
    return {
      name: 'ReservationDetail',
      params: { id: reservationDetailMatch[1], ...queryParams },
    };

  // Business Mode tabs
  if (
    cleanPath === '(app)/(business-tabs)/home' ||
    cleanPath === '(business-tabs)/home' ||
    cleanPath === '(app)/(business-tabs)'
  ) {
    return {
      name: 'BusinessTabs',
      params: { screen: 'BusinessHome', ...queryParams },
    };
  }
  if (
    cleanPath === '(app)/(business-tabs)/bookings' ||
    cleanPath === '(business-tabs)/bookings'
  ) {
    return {
      name: 'BusinessTabs',
      params: { screen: 'BusinessBookings', ...queryParams },
    };
  }
  if (
    cleanPath === '(app)/(business-tabs)/businesses' ||
    cleanPath === '(business-tabs)/businesses'
  ) {
    return {
      name: 'BusinessTabs',
      params: { screen: 'BusinessBusinesses', ...queryParams },
    };
  }
  if (
    cleanPath === '(app)/(business-tabs)/inbox' ||
    cleanPath === '(business-tabs)/inbox'
  ) {
    return {
      name: 'BusinessTabs',
      params: { screen: 'BusinessInbox', ...queryParams },
    };
  }
  if (
    cleanPath === '(app)/(business-tabs)/account' ||
    cleanPath === '(business-tabs)/account'
  ) {
    return {
      name: 'BusinessTabs',
      params: { screen: 'BusinessAccount', ...queryParams },
    };
  }

  // Vendor sub-routes
  if (cleanPath === 'vendor' || cleanPath === '(app)/vendor')
    return { name: 'VendorHub', params: queryParams };
  if (cleanPath === 'vendor/bookings' || cleanPath === '(app)/vendor/bookings')
    return { name: 'VendorBookings', params: queryParams };
  if (cleanPath === 'vendor/payouts' || cleanPath === '(app)/vendor/payouts')
    return { name: 'VendorPayouts', params: queryParams };
  if (
    cleanPath === 'vendor/organization' ||
    cleanPath === '(app)/vendor/organization'
  )
    return { name: 'VendorOrganization', params: queryParams };
  const inboxThreadMatch = cleanPath.match(
    /^(?:\(app\)\/)?vendor\/inbox\/([^/]+)$/,
  );
  if (inboxThreadMatch) {
    return {
      name: 'BusinessConversationThread',
      params: { id: inboxThreadMatch[1], ...queryParams },
    };
  }
  if (
    cleanPath === 'vendor/business/create' ||
    cleanPath === '(app)/vendor/business/create'
  )
    return { name: 'VendorBusinessCreate', params: queryParams };
  const vendorBizMatch = cleanPath.match(
    /^(?:\(app\)\/)?vendor\/business\/([^/]+)$/,
  );
  if (vendorBizMatch)
    return {
      name: 'VendorBusinessManage',
      params: { id: vendorBizMatch[1], ...queryParams },
    };

  if (
    cleanPath === 'admin/businesses' ||
    cleanPath === '(app)/admin/businesses'
  )
    return { name: 'AdminBusinesses', params: queryParams };
  if (cleanPath === 'admin/plans' || cleanPath === '(app)/admin/plans')
    return { name: 'AdminPlans', params: queryParams };
  const adminPlanMatch = cleanPath.match(
    /^(?:\(app\)\/)?admin\/plans\/([^/]+)$/,
  );
  if (adminPlanMatch)
    return {
      name: 'AdminPlanDetail',
      params: { id: adminPlanMatch[1], ...queryParams },
    };

  if (cleanPath === 'dev/logs' || cleanPath === '(app)/dev/logs')
    return { name: 'DevLogs', params: queryParams };

  if (cleanPath === 'plans' || cleanPath === '(app)/plans')
    return { name: 'Plans', params: queryParams };
  if (cleanPath === 'balances' || cleanPath === '(app)/balances')
    return { name: 'Balances', params: queryParams };
  if (
    cleanPath === 'splits' ||
    cleanPath === '(app)/splits' ||
    cleanPath === '(app)/(tabs)/splits'
  )
    return { name: 'Splits', params: queryParams };
  if (
    cleanPath === 'receipts/confirm' ||
    cleanPath === '(app)/receipts/confirm'
  )
    return { name: 'ReceiptConfirm', params: queryParams };

  // Fallback: never return a raw expo-router style path — default to Home tab
  const fallback = cleanPath || 'Tabs';
  // If the path still looks like an expo-router segment (contains '('), default to Tabs
  if (fallback.includes('(')) {
    console.warn(
      `[route-mapper] Unhandled path "${path}" — defaulting to Home tab`,
    );
    return { name: 'Tabs', params: queryParams };
  }
  return { name: fallback, params: queryParams };
}
