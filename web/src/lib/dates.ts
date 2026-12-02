const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** An RFC 3339 timestamp in the reader's own time zone and locale, e.g. "Dec 1, 2026, 11:05 AM". */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

const month = new Intl.DateTimeFormat(undefined, { month: 'short' })
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric' })

/** The parts of a calendar date block ("DEC" over "1"), in the reader's time zone and locale. */
export function calendarParts(iso: string): { month: string; day: string } {
  const d = new Date(iso)
  return { month: month.format(d).toUpperCase(), day: day.format(d) }
}
