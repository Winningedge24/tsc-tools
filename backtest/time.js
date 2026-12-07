/* US Eastern conversions for the replay clock.
   Futures charts in this community are read in Eastern time.
   DST rules: second Sunday in March 2:00am ET through
   first Sunday in November 2:00am ET. No network, no library. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestTime = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var sundayCache = {};

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function nthSunday(year, monthIndex, n) {
    var key = year + "-" + monthIndex + "-" + n;
    if (sundayCache[key]) return sundayCache[key];
    var weekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
    var day = 1 + ((7 - weekday) % 7) + (n - 1) * 7;
    sundayCache[key] = day;
    return day;
  }

  function edtBounds(year) {
    return {
      start: Date.UTC(year, 2, nthSunday(year, 2, 2), 7, 0, 0),
      end: Date.UTC(year, 10, nthSunday(year, 10, 1), 6, 0, 0)
    };
  }

  function isEdtInstant(utcMs) {
    var year = new Date(utcMs).getUTCFullYear();
    var bounds = edtBounds(year);
    return utcMs >= bounds.start && utcMs < bounds.end;
  }

  function isEdtWall(year, month, day, hour) {
    if (month < 3 || month > 11) return false;
    if (month > 3 && month < 11) return true;
    if (month === 3) {
      var startDay = nthSunday(year, 2, 2);
      return day > startDay || (day === startDay && hour >= 2);
    }
    var endDay = nthSunday(year, 10, 1);
    return day < endDay || (day === endDay && hour < 2);
  }

  function etWallToUtcMs(year, month, day, hour, minute, second) {
    var offset = isEdtWall(year, month, day, hour) ? 4 : 5;
    return Date.UTC(year, month - 1, day, hour + offset, minute || 0, second || 0);
  }

  function utcToEtParts(utcMs) {
    var offset = isEdtInstant(utcMs) ? 4 : 5;
    var shifted = new Date(utcMs - offset * 3600000);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      second: shifted.getUTCSeconds()
    };
  }

  function chartTime(utcMs) {
    var p = utcToEtParts(utcMs);
    return Math.floor(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000);
  }

  function chartTimeToUtc(chartSec) {
    var ms = Math.round(Number(chartSec) * 1000);
    if (!isFinite(ms)) return null;
    var shifted = new Date(ms);
    return etWallToUtcMs(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth() + 1,
      shifted.getUTCDate(),
      shifted.getUTCHours(),
      shifted.getUTCMinutes(),
      shifted.getUTCSeconds()
    );
  }

  function formatEt(utcMs) {
    var p = utcToEtParts(utcMs);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day) + " " + pad(p.hour) + ":" + pad(p.minute);
  }

  function formatTradedAt(utcMs) {
    var p = utcToEtParts(utcMs);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day) + "T" + pad(p.hour) + ":" + pad(p.minute);
  }

  function dateKey(utcMs) {
    var p = utcToEtParts(utcMs);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day);
  }

  function rthUtc(year, month, day) {
    return etWallToUtcMs(year, month, day, 9, 30, 0);
  }

  function globexUtc(year, month, day) {
    var dt = new Date(Date.UTC(year, month - 1, day));
    dt.setUTCDate(dt.getUTCDate() - 1);
    return etWallToUtcMs(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), 18, 0, 0);
  }

  return {
    etWallToUtcMs: etWallToUtcMs,
    utcToEtParts: utcToEtParts,
    isEdtInstant: isEdtInstant,
    chartTime: chartTime,
    chartTimeToUtc: chartTimeToUtc,
    formatEt: formatEt,
    formatTradedAt: formatTradedAt,
    dateKey: dateKey,
    rthUtc: rthUtc,
    globexUtc: globexUtc
  };
});
