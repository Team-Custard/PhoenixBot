// Time zone helpers built on Intl (this replaced moment-timezone and its bundled
// time zone data; Node ships the same IANA database).

/** True when `zone` is a time zone name Node knows, such as "Europe/London". */
function isTimeZone(zone) {
  if (typeof zone !== "string" || !zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  }
  catch {
    return false;
  }
}

/**
 * The parts of a date as seen in a time zone, zero-padded like moment's formats.
 * @param {Date} date
 * @param {string} zone
 */
function partsIn(date, zone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour").padStart(2, "0"),
    minute: get("minute"),
    second: get("second"),
    period: get("dayPeriod").toUpperCase(),
  };
}

/** "hh:mm:ss AM" in the zone. */
function timeIn(date, zone, { period = true } = {}) {
  const p = partsIn(date, zone);
  return `${p.hour}:${p.minute}:${p.second}${period ? ` ${p.period}` : ""}`;
}

/** "MM-DD-YYYY" in the zone. */
function dateIn(date, zone) {
  const p = partsIn(date, zone);
  return `${p.month}-${p.day}-${p.year}`;
}

module.exports = { isTimeZone, timeIn, dateIn };
