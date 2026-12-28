package com.wakeru.tripsplit.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import com.wakeru.tripsplit.R

/** Launcher RemoteViews cannot verify Wakeru's current identity or lock.
 * Keep all widgets launch-only; never retain private financial snapshots. */
object TripSplitWidgetDataManager {
    private const val PREFS_NAME = "TripSplitWidgetPrefs"
    private const val KEY_WIDGET_DATA = "widget_data_json"
    @Suppress("UNUSED_PARAMETER")
    fun saveWidgetData(context: Context, jsonString: String) { clearWidgetData(context) }
    fun clearWidgetData(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().remove(KEY_WIDGET_DATA).apply()
    }
    private fun launch(context: Context, widgetId: Int, route: String): PendingIntent {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(route)).apply {
            setPackage(context.packageName)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    fun updateQuickAddWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        clearWidgetData(context)
        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_quick_add_expense)
            views.setTextViewText(R.id.widget_trip_title, "Add a trip expense")
            val pendingIntent = launch(context, widgetId, "wakeru://expenses/create")
            views.setOnClickPendingIntent(R.id.widget_btn_add_expense, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_quick_add_root, pendingIntent)
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }
    fun updateTripSummaryWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        clearWidgetData(context)
        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_trip_summary)
            views.setTextViewText(R.id.widget_trip_summary_title, "Trip summary")
            views.setTextViewText(R.id.widget_trip_spent_text, "—")
            views.setTextViewText(R.id.widget_trip_share_text, "—")
            views.setTextViewText(R.id.widget_trip_budget_text, "Budget: in app")
            views.setTextViewText(R.id.widget_trip_percent_text, "Open Wakeru")
            views.setTextViewText(R.id.widget_trip_summary_badge, "PRIVATE")
            views.setOnClickPendingIntent(R.id.widget_trip_summary_root, launch(context, widgetId, "wakeru://trips"))
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }
    fun updateBalancesWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        clearWidgetData(context)
        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_balances)
            views.setTextViewText(R.id.widget_balances_total_text, "View in app")
            views.setViewVisibility(R.id.widget_debtor_row_1, View.GONE)
            views.setViewVisibility(R.id.widget_debtor_row_2, View.GONE)
            views.setTextViewText(R.id.widget_debtor_name_1, "")
            views.setTextViewText(R.id.widget_debtor_name_2, "")
            views.setTextViewText(R.id.widget_debtor_amount_1, "")
            views.setTextViewText(R.id.widget_debtor_amount_2, "")
            views.setOnClickPendingIntent(R.id.widget_balances_root, launch(context, widgetId, "wakeru://settlements"))
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }
    fun notifyAllWidgets(context: Context) {
        clearWidgetData(context)
        val manager = AppWidgetManager.getInstance(context)
        val quickIds = manager.getAppWidgetIds(ComponentName(context, QuickAddExpenseWidgetProvider::class.java))
        if (quickIds.isNotEmpty()) updateQuickAddWidget(context, manager, quickIds)
        val summaryIds = manager.getAppWidgetIds(ComponentName(context, TripSummaryWidgetProvider::class.java))
        if (summaryIds.isNotEmpty()) updateTripSummaryWidget(context, manager, summaryIds)
        val balanceIds = manager.getAppWidgetIds(ComponentName(context, BalancesWidgetProvider::class.java))
        if (balanceIds.isNotEmpty()) updateBalancesWidget(context, manager, balanceIds)
    }
}
