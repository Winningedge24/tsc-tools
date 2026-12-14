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

  var ZONES = {
    ET: { id: "ET", name: "US Eastern", iana: "America/New_York", standard: 5, daylight: 4 },
    CT: { id: "CT", name: "US Central", iana: "America/Chicago", standard: 6, daylight: 5 },
    PT: { id: "PT", name: "US Pacific", iana: "America/Los_Angeles", standard: 8, daylight: 7 }
  };
  var activeId = "ET";

  function zoneSpec(id) {
    var key = String(id || activeId || "ET").toUpperCase();
    return ZONES[key] || ZONES.ET;
  }

  function isEdtInstant(utcMs) {
    var year = new Date(utcMs).getUTCFullYear();
    var bounds = edtBounds(year);
    return utcMs >= bounds.start && utcMs < bounds.end;
  }

  function daylightInstant(utcMs, spec) {
    var year = new Date(utcMs).getUTCFullYear();
    var start = Date.UTC(year, 2, nthSunday(year, 2, 2), spec.standard + 2, 0, 0);
    var end = Date.UTC(year, 10, nthSunday(year, 10, 1), spec.daylight + 2, 0, 0);
    return utcMs >= start && utcMs < end;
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

  function wallToUtc(year, month, day, hour, minute, second, spec) {
    var zone = spec || zoneSpec();
    var offset = isEdtWall(year, month, day, hour) ? zone.daylight : zone.standard;
    return Date.UTC(year, month - 1, day, hour + offset, minute || 0, second || 0);
  }

  function partsOf(utcMs, spec) {
    var zone = spec || zoneSpec();
    var offset = daylightInstant(utcMs, zone) ? zone.daylight : zone.standard;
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

  function etWallToUtcMs(year, month, day, hour, minute, second) {
    return wallToUtc(year, month, day, hour, minute, second, ZONES.ET);
  }

  function utcToEtParts(utcMs) {
    return partsOf(utcMs, ZONES.ET);
  }

  function chartTime(utcMs) {
    var p = partsOf(utcMs, zoneSpec());
    return Math.floor(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000);
  }

  function chartTimeToUtc(chartSec) {
    var ms = Math.round(Number(chartSec) * 1000);
    if (!isFinite(ms)) return null;
    var shifted = new Date(ms);
    return wallToUtc(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth() + 1,
      shifted.getUTCDate(),
      shifted.getUTCHours(),
      shifted.getUTCMinutes(),
      shifted.getUTCSeconds(),
      zoneSpec()
    );
  }

  function formatParts(parts) {
    return parts.year + "-" + pad(parts.month) + "-" + pad(parts.day) + " " + pad(parts.hour) + ":" + pad(parts.minute);
  }

  function formatEt(utcMs) {
    return formatParts(utcToEtParts(utcMs));
  }

  function formatActive(utcMs) {
    return formatParts(partsOf(utcMs, zoneSpec()));
  }

  function formatClock(utcMs) {
    return formatActive(utcMs) + " " + zoneSpec().id;
  }

  function formatActiveSec(utcMs) {
    var p = partsOf(Number(utcMs), zoneSpec());
    return formatParts(p) + ":" + pad(p.second || 0);
  }

  function setZone(id) {
    activeId = zoneSpec(id).id;
    return activeId;
  }

  function formatTradedAt(utcMs) {
    var p = utcToEtParts(utcMs);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day) + "T" + pad(p.hour) + ":" + pad(p.minute);
  }

  function dateKey(utcMs) {
    var p = utcToEtParts(utcMs);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day);
  }

  /* CME equity session. The day rolls at 18:00 ET, not at midnight and not
     in the chart's display zone. 18:00 starts the next session. The key is
     the ET date of that session's 18:00 open, so every device shares it. */
  function sessionDayKey(utcMs) {
    var ms = Number(utcMs);
    if (!isFinite(ms)) return "";
    var p = utcToEtParts(ms);
    var stamp = Date.UTC(p.year, p.month - 1, p.day);
    if (p.hour * 60 + p.minute < 18 * 60) stamp -= 86400000;
    var day = new Date(stamp);
    return day.getUTCFullYear() + "-" + pad(day.getUTCMonth() + 1) + "-" + pad(day.getUTCDate());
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
    formatActive: formatActive,
    formatActiveSec: formatActiveSec,
    formatClock: formatClock,
    formatTradedAt: formatTradedAt,
    parts: function (utcMs) { return partsOf(utcMs, zoneSpec()); },
    wallToUtc: function (year, month, day, hour, minute, second) {
      return wallToUtc(year, month, day, hour, minute, second, zoneSpec());
    },
    setZone: setZone,
    zone: function () { return zoneSpec().id; },
    zoneName: function () { return zoneSpec().name; },
    zoneIana: function () { return zoneSpec().iana; },
    dateKey: dateKey,
    sessionDayKey: sessionDayKey,
    rthUtc: rthUtc,
    globexUtc: globexUtc
  };
});
