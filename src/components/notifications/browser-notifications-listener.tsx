"use client";

import { useEffect } from "react";

import {
  useBrowserNotifications,
  useBrowserNotifyPref,
} from "@/hooks/use-browser-notifications";
import { getNotificationPermission } from "@/lib/notifications/browser-notify";
import {
  disableWebPush,
  enableWebPush,
  readWebPushStatus,
} from "@/lib/notifications/web-push-client";

/**
 * Headless. Mount ONCE per signed-in dashboard tab (the dashboard
 * shell, below the auth gate) so desktop notifications for new customer
 * messages fire on every dashboard page, not just the inbox.
 *
 * Also keeps Web Push in step with the opt-in: when notifications are
 * on (and permitted) it makes sure this browser is subscribed and bound
 * to the signed-in user, so alerts keep arriving with the tab closed;
 * when they're off it removes the subscription.
 */
export function BrowserNotificationsListener() {
  useBrowserNotifications();
  const enabled = useBrowserNotifyPref();

  useEffect(() => {
    if (enabled && getNotificationPermission() === "granted") {
      void enableWebPush();
    } else if (!enabled && readWebPushStatus() !== "off") {
      void disableWebPush();
    }
  }, [enabled]);

  return null;
}
