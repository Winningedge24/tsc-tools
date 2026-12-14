/* Hub greeting, resume chips, and the local profile.
   Display name, bio, and avatar border live under tsc-profile-v1.
   Active Backtesting Replay seconds live under tsc-replay-active-v1.
   When a signed-in session is available, the same fields are copied to
   public.profiles if that table exists. A missing avatar_border or
   replay_seconds column is left alone so name and bio still sync.
   public.visions is a goal sentence plus a banner seed, so it is not used.
   A missing profiles table is ignored. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscHubHello = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PROFILE_KEY = "tsc-profile-v1";
  var JOURNAL_KEY = "tsc-journal-v1";
  var ACADEMY_KEY = "tsc-trading-academy-v1";
  var REPLAY_KEY = "tsc-replay-active-v1";
  var NAME_LIMIT = 32;
  var BIO_LIMIT = 150;
  var BORDER_IDS = {
    "default": 1,
    "course-starter": 1,
    "academy-scholar": 1,
    "replay-apprentice": 1,
    "replay-grinder": 1,
    "journal-disciplined": 1,
    "consistent-trader": 1
  };
  var remote = { client: null, userId: "", off: false, token: 0, extrasOff: false, pulled: false, replayFloor: 0 };

  function greetingWhen(hour) {
    var h = Number(hour);
    if (h >= 5 && h <= 11) return "Good morning";
    if (h >= 12 && h <= 16) return "Good afternoon";
    if (h >= 17 && h <= 21) return "Good evening";
    return "Still up";
  }

  function cleanName(value) {
    var text = String(value == null ? "" : value).replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim();
    if (text.length > NAME_LIMIT) text = text.slice(0, NAME_LIMIT).trim();
    return text;
  }

  function cleanBio(value) {
    var text = String(value == null ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>\n]*>/g, "")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
    text = text.replace(/[ \t]{2,}/g, " ").replace(/^\s+|\s+$/g, "");
    if (text.length > BIO_LIMIT) text = text.slice(0, BIO_LIMIT).replace(/\s+$/g, "");
    return text;
  }

  function cleanStamp(value) {
    var text = String(value == null ? "" : value).trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(text)) return "";
    return text.slice(0, 40);
  }

  function cleanBorder(value) {
    var id = String(value == null ? "" : value).trim();
    return BORDER_IDS[id] ? id : "default";
  }

  function emptyProfile() {
    return { name: "", bio: "", updatedAt: "", avatarBorder: "default" };
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function greetingLine(hour, name) {
    var who = cleanName(name) || "trader";
    return greetingWhen(hour) + ", " + who + " \uD83D\uDC4B";
  }

  function readProfile(raw) {
    if (raw == null || raw === "") return emptyProfile();
    try {
      var data = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!data || typeof data !== "object") return emptyProfile();
      return {
        name: cleanName(data.name),
        bio: cleanBio(data.bio),
        updatedAt: cleanStamp(data.updatedAt || data.updated_at),
        avatarBorder: cleanBorder(data.avatarBorder != null ? data.avatarBorder : data.avatar_border)
      };
    } catch (err) {
      var legacy = emptyProfile();
      legacy.name = cleanName(raw);
      return legacy;
    }
  }

  function profileJson(name, bio) {
    return JSON.stringify({ name: cleanName(name), bio: cleanBio(bio) });
  }

  function storage() {
    try { return (typeof globalThis !== "undefined" ? globalThis : window).localStorage; }
    catch (err) { return null; }
  }

  function readStored() {
    var store = storage();
    if (!store) return emptyProfile();
    try { return readProfile(store.getItem(PROFILE_KEY)); }
    catch (err) { return emptyProfile(); }
  }

  function readReplaySeconds() {
    var store = storage();
    if (!store) return 0;
    try {
      var raw = store.getItem(REPLAY_KEY);
      if (!raw) return 0;
      var data = JSON.parse(raw);
      var seconds = typeof data === "number" ? data : Number(data && data.seconds);
      if (!isFinite(seconds) || seconds < 0) return 0;
      return Math.min(100000000, Math.floor(seconds));
    } catch (err) { return 0; }
  }

  function writeReplaySeconds(seconds) {
    var store = storage();
    if (!store) return;
    var safe = Math.max(0, Math.min(100000000, Math.round(Number(seconds) || 0)));
    try {
      store.setItem(REPLAY_KEY, JSON.stringify({ seconds: safe, updatedAt: new Date().toISOString() }));
    } catch (err) { /* the dashboard still reads the previous value */ }
    if (typeof document !== "undefined") {
      try { document.dispatchEvent(new CustomEvent("tsc-replay", { detail: { seconds: safe } })); }
      catch (err2) { /* the profile card repaints the next time it opens */ }
    }
  }

  function writeStored(record) {
    var next = {
      name: cleanName(record && record.name),
      bio: cleanBio(record && record.bio),
      avatarBorder: cleanBorder(record && record.avatarBorder),
      updatedAt: cleanStamp(record && record.updatedAt) || new Date().toISOString()
    };
    var store = storage();
    try {
      if (store) {
        if (!next.name && !next.bio && next.avatarBorder === "default") store.removeItem(PROFILE_KEY);
        else store.setItem(PROFILE_KEY, JSON.stringify(next));
      }
    } catch (err) { /* this browser can still show the saved text */ }
    if (typeof document !== "undefined") {
      try { document.dispatchEvent(new CustomEvent("tsc-profile", { detail: next })); }
      catch (err) { /* the header also paints after save */ }
    }
    return next;
  }

  function remoteUnavailable(error) {
    if (!error || typeof error !== "object") return false;
    var code = String(error.code || "");
    var text = [error.message, error.details, error.hint, error.code].filter(Boolean).join(" ");
    if (code === "PGRST205" || code === "42P01" || code === "PGRST204") return true;
    return /could not find the table|schema cache|does not exist/i.test(text);
  }

  function optionalColumnMissing(error) {
    if (!error || typeof error !== "object") return false;
    if (String(error.code || "") !== "PGRST204") return false;
    var text = [error.message, error.details, error.hint].filter(Boolean).join(" ");
    return /avatar_border|replay_seconds/i.test(text);
  }

  function remoteReplaySeconds(row) {
    if (!row || row.replay_seconds == null || row.replay_seconds === "") return 0;
    var seconds = Number(row.replay_seconds);
    if (!isFinite(seconds) || seconds < 0) return 0;
    return Math.min(100000000, Math.floor(seconds));
  }

  function chooseProfile(local, remoteRow) {
    var here = local || emptyProfile();
    var localBorder = cleanBorder(here.avatarBorder);
    function pack(source, name, bio, updatedAt, border) {
      return {
        source: source,
        name: name,
        bio: bio,
        updatedAt: updatedAt,
        avatarBorder: border == null ? localBorder : cleanBorder(border)
      };
    }
    if (!remoteRow || typeof remoteRow !== "object") {
      return pack(here.name || here.bio ? "local" : "empty", here.name, here.bio, here.updatedAt, localBorder);
    }
    var remoteName = cleanName(remoteRow.display_name);
    var remoteBio = cleanBio(remoteRow.bio);
    var remoteAt = cleanStamp(remoteRow.updated_at);
    var sentBorder = remoteRow.avatar_border != null ? remoteRow.avatar_border : remoteRow.avatarBorder;
    var remoteBorder = sentBorder == null ? null : sentBorder;
    if (!here.name && !here.bio && !here.updatedAt) {
      return pack("remote", remoteName, remoteBio, remoteAt, remoteBorder);
    }
    var remoteTime = Date.parse(remoteAt) || 0;
    var localTime = Date.parse(here.updatedAt) || 0;
    if (remoteTime > localTime) return pack("remote", remoteName, remoteBio, remoteAt, remoteBorder);
    return pack("local", here.name, here.bio, here.updatedAt, localBorder);
  }

  function profileRow(record, allowOptional) {
    var row = {
      user_id: remote.userId,
      display_name: cleanName(record.name),
      bio: cleanBio(record.bio),
      updated_at: cleanStamp(record.updatedAt) || new Date().toISOString()
    };
    if (allowOptional && !remote.extrasOff) {
      row.avatar_border = cleanBorder(record.avatarBorder);
      if (remote.pulled) row.replay_seconds = Math.max(readReplaySeconds(), remote.replayFloor || 0);
    }
    return row;
  }

  function pushRemote(record) {
    if (remote.off || !remote.client || !remote.userId || !record) return;
    function send(allowOptional) {
      Promise.resolve(remote.client.from("profiles").upsert(profileRow(record, allowOptional), { onConflict: "user_id" })).then(function (result) {
        if (!(result && result.error)) return;
        if (allowOptional && optionalColumnMissing(result.error)) {
          remote.extrasOff = true;
          send(false);
          return;
        }
        if (remoteUnavailable(result.error)) remote.off = true;
      }).catch(function () { /* the local profile is already saved */ });
    }
    send(true);
  }

  function adoptReplay(row) {
    var remoteSeconds = remoteReplaySeconds(row);
    if (row && row.replay_seconds != null && row.replay_seconds !== "") remote.replayFloor = remoteSeconds;
    if (remoteSeconds > readReplaySeconds()) writeReplaySeconds(remoteSeconds);
  }

  function applyPulledProfile(row) {
    remote.pulled = true;
    adoptReplay(row);
    var choice = chooseProfile(readStored(), row);
    var localSeconds = readReplaySeconds();
    var cloudSeconds = remoteReplaySeconds(row);
    if (choice.source === "remote") {
      writeStored(choice);
      if (localSeconds > cloudSeconds) pushRemote(readStored());
      return;
    }
    var hasProfile = !!(choice.name || choice.bio || (choice.avatarBorder && choice.avatarBorder !== "default"));
    if (hasProfile) {
      var stamped = choice.updatedAt ? choice : writeStored(choice);
      pushRemote(stamped);
      return;
    }
    if (row && localSeconds > cloudSeconds) pushRemote(readStored());
  }

  function pullProfile(user, client) {
    var token = ++remote.token;
    if (!user || !user.id || !client || typeof client.from !== "function") {
      remote.client = null;
      remote.userId = "";
      return;
    }
    if (remote.off) return;
    remote.client = client;
    remote.userId = String(user.id);
    function pullSelect(allowOptional) {
      var columns = allowOptional && !remote.extrasOff
        ? "display_name,bio,updated_at,avatar_border,replay_seconds"
        : "display_name,bio,updated_at";
      Promise.resolve(client.from("profiles").select(columns).eq("user_id", remote.userId).limit(1)).then(function (result) {
        if (token !== remote.token) return;
        if (result && result.error) {
          if (allowOptional && optionalColumnMissing(result.error)) {
            remote.extrasOff = true;
            pullSelect(false);
            return;
          }
          if (remoteUnavailable(result.error)) remote.off = true;
          return;
        }
        var rows = result && Array.isArray(result.data) ? result.data : [];
        applyPulledProfile(rows[0] || null);
      }).catch(function () { /* keep the copy in this browser */ });
    }
    pullSelect(true);
  }

  function saveProfile(name, bio, extra) {
    remote.token += 1;
    var previous = readStored();
    var border = previous.avatarBorder;
    if (extra && typeof extra === "object" && Object.prototype.hasOwnProperty.call(extra, "avatarBorder")) {
      border = cleanBorder(extra.avatarBorder);
    }
    var saved = writeStored({ name: name, bio: bio, avatarBorder: border, updatedAt: new Date().toISOString() });
    pushRemote(saved);
    return saved;
  }

  function isJournaledTrade(trade) {
    if (!trade || typeof trade !== "object") return false;
    if (String(trade.setup || "").trim()) return true;
    if (String(trade.planAdherence || "").trim()) return true;
    if (String(trade.grade || "").trim()) return true;
    if (String(trade.backtest || "").trim()) return true;
    if (String(trade.emotionBefore || "").trim() || String(trade.emotionDuring || "").trim()) return true;
    if (String(trade.summary || "").trim()) return true;
    if (trade.followedRules === true || trade.followedRules === false) return true;
    if (trade.emotions && trade.emotions.length) return true;
    if (trade.brokenRules && trade.brokenRules.length) return true;
    if (trade.confluences && trade.confluences.length) return true;
    if (trade.mistakes && trade.mistakes.length) return true;
    var answers = trade.answers;
    if (answers && typeof answers === "object" && !Array.isArray(answers)) {
      var keys = Object.keys(answers);
      for (var i = 0; i < keys.length; i++) {
        var value = answers[keys[i]];
        if (Array.isArray(value) && value.length) return true;
        if (value != null && typeof value !== "object" && String(value).trim()) return true;
      }
    }
    return trade.journaled === true;
  }

  function journalStatLine(journal) {
    var trades = journal && Array.isArray(journal.trades) ? journal.trades : [];
    if (!trades.length) return "";
    var wins = 0;
    var open = 0;
    trades.forEach(function (trade) {
      var pnl = Number(trade && trade.pnl);
      if (pnl > 0) wins += 1;
      if (trade && !isJournaledTrade(trade)) open += 1;
    });
    var rate = Math.round((wins / trades.length) * 100);
    var line = trades.length + (trades.length === 1 ? " trade" : " trades") + " · " + rate + "% win rate";
    if (open) line += " · " + open + " to journal";
    return line;
  }

  function resumeChips(input) {
    var data = input || {};
    var chips = [];
    var progress = data.academy && typeof data.academy === "object" ? data.academy : {};
    var done = {};
    (Array.isArray(progress.completed) ? progress.completed : []).forEach(function (id) { done[String(id)] = true; });
    var courses = Array.isArray(data.courses) ? data.courses : [];
    var pick = null;
    courses.forEach(function (course) {
      if (pick) return;
      var chapters = Array.isArray(course.chapters) ? course.chapters : [];
      var any = chapters.some(function (chapter) { return done[chapter.id]; });
      if (!any) return;
      var next = null;
      chapters.forEach(function (chapter) { if (!next && !done[chapter.id]) next = chapter; });
      if (next) pick = { course: course, chapter: next };
    });
    if (pick) {
      var hash = pick.course.readHash
        ? pick.course.readHash.replace("{id}", encodeURIComponent(pick.chapter.id))
        : "trading-class/";
      chips.push({
        href: hash,
        label: "Continue: " + (pick.course.short || pick.course.title || "Academy") + " " + (pick.course.unitWord || "chapter") + " " + pick.chapter.number
      });
    }
    var trades = data.journal && Array.isArray(data.journal.trades) ? data.journal.trades : [];
    var open = trades.filter(function (trade) { return trade && !isJournaledTrade(trade); }).length;
    if (open) {
      chips.push({
        href: "journal/#journal",
        label: open === 1 ? "1 trade to journal" : open + " trades to journal"
      });
    } else if (trades.length) {
      chips.push({
        href: "journal/",
        label: trades.length === 1 ? "1 saved trade" : trades.length + " saved trades"
      });
    }
    return chips;
  }

  function boot() {
    if (typeof document === "undefined") return;
    document.addEventListener("tsc-auth", function (event) {
      var detail = event && event.detail ? event.detail : {};
      pullProfile(detail.user, detail.client);
    });
    var greeting = document.getElementById("hub-greeting");
    var resume = document.getElementById("hub-resume");
    if (!greeting && !resume && !document.getElementById("hub-journal-stat")) return;

    function paint() {
      if (document.getElementById("my-vision")) return;
      if (!greeting) return;
      var profile = readStored();
      var hour = new Date().getHours();
      greeting.textContent = greetingLine(hour, profile.name);
      var who = profile.name || "trader";
      document.title = greetingWhen(hour) + ", " + who + " · TSC Tools";
    }
    paint();

    function journalData() {
      try { return JSON.parse(window.localStorage.getItem(JOURNAL_KEY) || "null"); }
      catch (err) { return null; }
    }
    var stat = document.getElementById("hub-journal-stat");
    if (stat) {
      var line = journalStatLine(journalData());
      if (line) stat.textContent = line;
    }
    function academyData() {
      try { return JSON.parse(window.localStorage.getItem(ACADEMY_KEY) || "null"); }
      catch (err) { return null; }
    }
    function paintResume(courses) {
      if (!resume) return;
      var chips = resumeChips({ journal: journalData(), academy: academyData(), courses: courses || [] });
      resume.innerHTML = chips.map(function (chip) {
        return '<a href="' + escapeHtml(chip.href) + '">' + escapeHtml(chip.label) + "</a>";
      }).join("");
    }
    var academy = academyData();
    var journal = journalData();
    if (!academy && !(journal && journal.trades && journal.trades.length)) return;
    if (!academy) { paintResume([]); return; }
    var specs = [
      { file: "trading-class/book.json", short: "Trading Words", readHash: "trading-class/#/read/{id}/0" },
      { file: "trading-class/indicators.json", short: "Indicators", readHash: "trading-class/#/tools/read/{id}/0" },
      { file: "trading-class/ict.json", short: "ICT", readHash: "trading-class/#/ict/read/{id}/0" },
      { file: "trading-class/grimes.json", short: "Price Action", readHash: "trading-class/#/grimes/read/{id}/0" },
      { file: "trading-class/grimes-deep.json", short: "Grimes Deep", readHash: "trading-class/#/deep/read/{id}/0" },
      { file: "trading-class/grimes-advanced.json", short: "Grimes Advanced", readHash: "trading-class/#/advanced/read/{id}/0", unitWord: "part" }
    ];
    Promise.all(specs.map(function (spec) {
      return fetch(spec.file).then(function (response) { return response.json(); }).then(function (book) {
        return { short: spec.short, readHash: spec.readHash, unitWord: spec.unitWord || "", chapters: (book.parts || book.chapters || []).map(function (chapter) {
          return { id: chapter.id, number: chapter.number, title: chapter.title };
        }) };
      }).catch(function () { return null; });
    })).then(function (courses) {
      paintResume(courses.filter(Boolean));
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }

  return {
    PROFILE_KEY: PROFILE_KEY,
    JOURNAL_KEY: JOURNAL_KEY,
    ACADEMY_KEY: ACADEMY_KEY,
    REPLAY_KEY: REPLAY_KEY,
    NAME_LIMIT: NAME_LIMIT,
    BIO_LIMIT: BIO_LIMIT,
    greetingWhen: greetingWhen,
    greetingLine: greetingLine,
    cleanName: cleanName,
    cleanBio: cleanBio,
    escapeHtml: escapeHtml,
    readProfile: readProfile,
    profileJson: profileJson,
    readStored: readStored,
    saveProfile: saveProfile,
    chooseProfile: chooseProfile,
    remoteUnavailable: remoteUnavailable,
    isJournaledTrade: isJournaledTrade,
    resumeChips: resumeChips,
    journalStatLine: journalStatLine
  };
});
