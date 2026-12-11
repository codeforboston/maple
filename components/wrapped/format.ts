// Dates in the data are calendar dates ("2026-08-05"), formatted in UTC so
// that a reader west of UTC doesn't see the day before.

const day = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC"
})

const longDay = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC"
})

const month = {
  long: new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }),
  short: new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" })
}

/** "Aug 5, 2026", or with `long`, "August 5, 2026". */
export const formatDate = (date: string, long = false) =>
  (long ? longDay : day).format(new Date(`${date}T00:00:00Z`))

/** "August 2026", or with "short", "Aug". */
export const formatMonth = (
  yearMonth: string,
  style: "long" | "short" = "long"
) => month[style].format(new Date(`${yearMonth}-01T00:00:00Z`))

export const formatCount = (n: number) => n.toLocaleString("en-US")
