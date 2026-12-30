import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';

/**
 * Phone alerts. The app asks once for permission, gets this phone's Expo push token and hands it to the page,
 * which registers it with the server for the signed-in account (see src/utils/phoneBridge.ts).
 * The server sends alerts through Expo's push service, so they arrive while the app is closed.
 *
 * Needs a real phone and an EAS project id (app.json → expo.extra.eas.projectId, set by `eas init`).
 * Without one, getting a token fails quietly and alerts stay inside the app.
 */

// While the app is open the in-app bell already shows the notification; still show the banner so nothing is missed.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function getPushToken(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null; // simulators cannot receive push
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Nexia Bridge', importance: Notifications.AndroidImportance.HIGH });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.warn('Push: no EAS project id in app.json (run `eas init`). Phone alerts are off.');
      return null;
    }
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    console.warn('Push: could not get a token.', e);
    return null;
  }
}

/** What the page needs to open the right screen when an alert is tapped. */
export type OpenedAlert = { id?: string; type?: string; childId?: string | null; contactId?: string | null };

export function onAlertOpened(handler: (alert: OpenedAlert) => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    handler((response.notification.request.content.data ?? {}) as OpenedAlert);
  });
  // The app was started by tapping an alert.
  Notifications.getLastNotificationResponseAsync().then((response) => {
    if (response) handler((response.notification.request.content.data ?? {}) as OpenedAlert);
  }).catch(() => {});
  return () => sub.remove();
}
