const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** An RFC 3339 timestamp in the reader's own time zone and locale, e.g. "Dec 1, 2026, 11:05 AM". */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}
