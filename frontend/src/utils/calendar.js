import { NOTIFICATION_TYPE_LABEL } from "@/utils/constants";

function formatGoogleUtc(date) {
  const iso = date.toISOString();
  return iso.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/**
 * Build a pre-filled Google Calendar event creation URL for a PillSync alert or notification.
 */
export function buildGoogleCalendarUrl(notification, { durationMinutes = 30, timeZone } = {}) {
  const rawTime = notification?.scheduled_for || notification?.created_at;
  const parsed = rawTime ? new Date(rawTime) : new Date();
  const start = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const end = new Date(start.getTime() + durationMinutes * 60_000);

  const typeLabel =
    NOTIFICATION_TYPE_LABEL[notification?.notification_type] ||
    notification?.notification_type ||
    "Alert";

  const title = notification?.title ? `PillSync: ${notification.title}` : "PillSync Medication Alert";
  const detailsParts = [
    notification?.message || "",
    `Category: ${typeLabel}`,
    "Added from PillSync",
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${formatGoogleUtc(start)}/${formatGoogleUtc(end)}`,
    details: detailsParts.join("\n\n"),
  });
  if (timeZone) {
    params.set("ctz", timeZone);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
