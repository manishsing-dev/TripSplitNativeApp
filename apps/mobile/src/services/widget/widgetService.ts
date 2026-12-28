// src/services/widget/widgetService.ts
import { NativeModules, Platform } from 'react-native';

const { TripSplitWidgetModule } = NativeModules;

class WidgetService {
  async updateAllWidgets(): Promise<boolean> {
    if (Platform.OS !== 'android' || !TripSplitWidgetModule?.reloadAllWidgets) {
      return false;
    }
    try {
      // Safely call module if present
      return (await TripSplitWidgetModule.reloadAllWidgets()) === true;
    } catch {
      return false;
    }
  }
}

export const widgetService = new WidgetService();
