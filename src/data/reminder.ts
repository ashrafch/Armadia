import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL = 'daily-outfit';

async function schedule(hour: number): Promise<void> {
  // From the evening on, the outfit to think about is tomorrow's.
  const content = hour >= 17
    ? { title: 'Cosa metti domani?', body: 'Scegli l’outfit adesso, domattina sai già dove trovarlo.' }
    : { title: 'L’outfit di oggi è pronto', body: 'Guarda cosa mettere e dove trovarlo.' };
  await Notifications.scheduleNotificationAsync({
    // One fixed identifier: two quick changes replace each other instead of adding up.
    identifier: CHANNEL,
    content,
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute: 0, channelId: CHANNEL },
  });
}

/** Schedules the daily reminder, or removes it. Returns false when notifications are not allowed. */
export async function setDailyReminder(hour: number | null): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (hour === null) {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return true;
  }
  // Android 13 only shows the permission prompt once a channel exists.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Outfit del giorno', importance: AndroidImportance.DEFAULT,
    });
  }
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await schedule(hour);
  return true;
}

/**
 * Puts back a reminder the system lost, for example after moving to a new phone. Never asks for permission:
 * returns false when it was taken away, so the settings can stop promising a reminder.
 */
export async function keepDailyReminder(hour: number | null): Promise<boolean> {
  if (Platform.OS === 'web' || hour === null) return true;
  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return false;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  if (scheduled.length === 0) await setDailyReminder(hour);
  return true;
}
