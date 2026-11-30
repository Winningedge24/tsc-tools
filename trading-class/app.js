/* TSC Trading Class — static app, no accounts, no remote APIs. */
(function () {
  "use strict";

  var STORAGE_KEY = "tsc-trading-class-v1";
  var LESSONS_URL = "lessons.json";

  var state = {
    library: null,
    progress: loadProgress(),
  };

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var data = raw ? JSON.parse(raw) : {};
      return {
        completed: Array.isArray(data.completed) ? data.completed : [],
        quiz: data.quiz && typeof data.quiz === "object" ? data.quiz : {},
        lastLesson: Number(data.lastLesson) || 0,
      };
    } catch (err) {
      return { completed: [], quiz: {}, lastLesson: 0 };
    }
  }

  function saveProgress() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatInline(text) {
    return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }

  function paragraphs(text) {
    return String(text || "")
      .trim()
      .split(/\n\n+/)
      .map(function (block) {
        var lines = block.split(/\n/).filter(function (line) { return line.trim(); });
        var isList = lines.length > 0 && lines.every(function (line) {
          return /^\s*[-•*]\s+/.test(line);
        });
        if (isList) {
          return (
            "<ul>" +
            lines
              .map(function (line) {
                return "<li>" + formatInline(line.replace(/^\s*[-•*]\s+/, "")) + "</li>";
              })
              .join("") +
            "</ul>"
          );
        }
        return "<p>" + formatInline(block).replace(/\n/g, "<br>") + "</p>";
      })
      .join("");
  }

  function parseRoute() {
    var hash = (location.hash || "#/").replace(/^#/, "");
    var parts = hash.split("/").filter(Boolean);
    if (parts[0] === "glossary") return { name: "glossary" };
    if (parts[0] === "lesson" && parts[1]) {
      return { name: "lesson", id: Number(parts[1]) };
    }
    return { name: "home" };
  }

  function markNav(name) {
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      if (link.getAttribute("data-nav") === name) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function lessons() {
    var all = (state.library && state.library.lessons) || [];
    return all.slice().sort(function (a, b) { return a.id - b.id; });
  }

  function lessonLabel(id) {
    return id === 0 ? "Start here" : "Lesson " + id;
  }

  function neighborId(id, step) {
    var ids = lessons().map(function (item) { return item.id; });
    var index = ids.indexOf(id);
    if (index < 0) return null;
    var next = ids[index + step];
    return next === undefined ? null : next;
  }

  function lessonById(id) {
    return lessons().filter(function (item) { return item.id === id; })[0];
  }

  function isDone(id) {
    return state.progress.completed.indexOf(id) !== -1;
  }

  function completedCount() {
    return lessons().filter(function (item) { return isDone(item.id); }).length;
  }

  function nextIncomplete() {
    var all = lessons();
    for (var i = 0; i < all.length; i++) {
      if (!isDone(all[i].id)) return all[i];
    }
    return all[0];
  }

  function renderHome() {
    markNav("home");
    document.title = "TSC Trading Class";
    var all = lessons();
    var done = completedCount();
    var pct = all.length ? Math.round((done / all.length) * 100) : 0;
    var last = state.progress.lastLesson;
    var start = lessonById(last) || nextIncomplete();
    var startHref = start ? "#/lesson/" + start.id : "#/";
    var startLabel = done === 0 ? "Start here" : done === all.length ? "Review a lesson" : "Continue " + lessonLabel(start.id);

    var units = {};
    all.forEach(function (item) {
      if (!units[item.unit]) {
        units[item.unit] = { title: item.unit_title, lessons: [] };
      }
      units[item.unit].lessons.push(item);
    });

    var unitHtml = Object.keys(units).map(function (key) {
      var unit = units[key];
      var unitDone = unit.lessons.filter(function (item) { return isDone(item.id); }).length;
      var rows = unit.lessons.map(function (item) {
        return (
          '<a class="lesson-row' + (isDone(item.id) ? " done" : "") + '" href="#/lesson/' + item.id + '">' +
            '<span class="mark" aria-hidden="true">' + (isDone(item.id) ? "✓" : item.id) + "</span>" +
            "<div>" +
              '<span class="num">' + lessonLabel(item.id) + "</span>" +
              "<strong>" + escapeHtml(item.title) + "</strong>" +
              '<div class="sum">' + escapeHtml(item.summary || "") + "</div>" +
            "</div>" +
          "</a>"
        );
      }).join("");
      return (
        '<section class="unit-block">' +
          '<p class="unit-label">' + (key === "0" ? "Start here" : ("Unit " + key)) + "</p>" +
          "<h2>" + escapeHtml(unit.title) + "</h2>" +
          '<p class="unit-count">' + unitDone + " of " + unit.lessons.length + " done</p>" +
          '<div class="lesson-list">' + rows + "</div>" +
        "</section>"
      );
    }).join("");

    document.getElementById("app").innerHTML =
      '<p class="kicker">Traders Support Collective</p>' +
      "<h1>A class for people who have never traded.</h1>" +
      '<p class="lede">Start with how a market works, then learn these deals in everyday words. Short lessons, simple dollar math, and a quiz at the end of each one. Your progress stays on this device. There is no account.</p>' +
      '<div class="home-cta">' +
        '<a href="' + startHref + '">' + escapeHtml(startLabel) + "</a>" +
        '<a class="secondary" href="#/glossary">Open the glossary</a>' +
      "</div>" +
      '<div class="progress-wrap" aria-hidden="true"><div class="progress-bar" style="width:' + pct + '%"></div></div>' +
      '<div class="progress-meta"><span>' + done + " of " + all.length + " lessons finished</span><span>" + pct + "%</span></div>" +
      '<div class="notebook">' + unitHtml +
        '<div class="desk-actions">' +
          '<button type="button" class="btn ghost" id="reset-progress">Reset progress on this device</button>' +
        "</div>" +
      "</div>";

    var reset = document.getElementById("reset-progress");
    if (reset) {
      reset.addEventListener("click", function () {
        if (!confirm("Erase your checks and quiz answers on this device?")) return;
        state.progress = { completed: [], quiz: {}, lastLesson: 0 };
        saveProgress();
        renderHome();
      });
    }
  }

  function renderDiagram(diagram) {
    if (!diagram || !diagram.type) return "";
    var svg = DIAGRAMS[diagram.type] ? DIAGRAMS[diagram.type]() : "";
    if (!svg) return "";
    var caption = diagram.caption ? "<figcaption>" + escapeHtml(diagram.caption) + "</figcaption>" : "";
    return '<figure class="diagram">' + svg + caption + "</figure>";
  }

  function traderWords(terms) {
    if (!terms || !terms.length) return "";
    return terms.map(function (term) {
      var example = term.example
        ? '<span class="ex">Example: ' + escapeHtml(term.example) + "</span>"
        : "";
      return (
        '<p class="trader-word">' +
          '<span class="tag">Trader word</span> ' +
          "<strong>" + escapeHtml(term.term) + "</strong> — " +
          escapeHtml(term.definition) +
          example +
        "</p>"
      );
    }).join("");
  }

  function renderLesson(id) {
    markNav("home");
    var lesson = lessonById(id);
    if (!lesson) {
      document.getElementById("app").innerHTML = '<div class="notebook"><p>That lesson is not in this class.</p><p><a href="#/">Back to the map</a></p></div>';
      return;
    }
    document.title = "Lesson " + lesson.id + " · " + lesson.title + " · TSC Trading Class";
    state.progress.lastLesson = lesson.id;
    saveProgress();

    var prevId = neighborId(lesson.id, -1);
    var nextId = neighborId(lesson.id, 1);
    var saved = state.progress.quiz[String(lesson.id)];
    var weeklyCount = lessons().filter(function (item) { return item.id >= 1; }).length;
    var crumb =
      lesson.id === 0
        ? '<p class="crumb"><a href="#/">Class map</a> · Start here</p>'
        : '<p class="crumb"><a href="#/">Class map</a> · Lesson ' + lesson.id + " of " + weeklyCount + "</p>";
    var kicker =
      lesson.unit === 0
        ? '<p class="kicker">Start here</p>'
        : '<p class="kicker">Unit ' + lesson.unit + " — " + escapeHtml(lesson.unit_title) + "</p>";
    var one = lesson.one_sentence || lesson.summary || "";
    var takeaway = lesson.takeaway || "";

    var html =
      kicker +
      '<div class="notebook">' +
        crumb +
        '<h1 class="lesson-title">' + escapeHtml(lesson.title) + "</h1>" +
        (one ? '<p class="one-sentence"><span>In one sentence</span> ' + escapeHtml(one) + "</p>" : "") +
        '<div class="section">' + paragraphs(lesson.hook) + "</div>" +
        renderDiagram(lesson.diagram) +
        '<div class="section"><h2>The idea</h2>' + paragraphs(lesson.concept) + "</div>" +
        traderWords(lesson.terms) +
        '<div class="section"><h2>A simple example</h2>' + paragraphs(lesson.example) + "</div>" +
        '<div class="section"><h2>What to do with this</h2>' + paragraphs(lesson.apply) + "</div>" +
        '<div class="section"><h2>Watch out for this</h2>' + paragraphs(lesson.mistake) + "</div>" +
        '<div class="section"><h2>Try this</h2>' + paragraphs(lesson.homework) + "</div>" +
        (takeaway ? '<p class="takeaway"><span>Remember this</span> ' + escapeHtml(takeaway) + "</p>" : "") +
        renderQuiz(lesson, saved) +
        renderSources(lesson.sources) +
        '<div class="pager">' +
          (prevId !== null ? '<a href="#/lesson/' + prevId + '">← ' + lessonLabel(prevId) + "</a>" : "<span></span>") +
          (nextId !== null ? '<a class="next" href="#/lesson/' + nextId + '">' + lessonLabel(nextId) + " →</a>" : '<a class="next" href="#/">Back to the map</a>') +
        "</div>" +
      "</div>";

    document.getElementById("app").innerHTML = html;
    bindQuiz(lesson);
  }

  function renderSources(sources) {
    if (!sources || !sources.length) return "";
    var items = sources.map(function (src) {
      var name = escapeHtml(src.name || "");
      if (src.url) return "<li><a href=\"" + escapeHtml(src.url) + "\" rel=\"noopener noreferrer\" target=\"_blank\">" + name + "</a></li>";
      return "<li>" + name + "</li>";
    }).join("");
    return '<details class="sources"><summary>Sources</summary><ul>' + items + "</ul></details>";
  }

  function renderQuiz(lesson, saved) {
    var quiz = lesson.quiz || {};
    var answers = quiz.answers || [];
    var buttons = answers.map(function (answer, index) {
      var cls = "choice";
      if (saved) {
        if (index === quiz.correct_index) cls += " correct";
        else if (index === saved.choice) cls += " wrong";
      }
      return (
        '<button type="button" class="' + cls + '" data-choice="' + index + '"' +
        (saved ? " disabled" : "") + ">" + escapeHtml(answer) + "</button>"
      );
    }).join("");
    var feedback = saved ? quizFeedback(lesson, saved.choice) : "";
    return (
      '<div class="quiz">' +
        "<h2>Quick check</h2>" +
        "<p>" + escapeHtml(quiz.question || "") + "</p>" +
        '<div class="choices" id="quiz-choices">' + buttons + "</div>" +
        '<div id="quiz-feedback">' + feedback + "</div>" +
      "</div>"
    );
  }

  function quizFeedback(lesson, choice) {
    var quiz = lesson.quiz;
    var ok = choice === quiz.correct_index;
    var label = ok ? "Nice. That’s it." : "Not quite.";
    var cls = ok ? "ok" : "no";
    return '<div class="feedback ' + cls + '"><strong>' + label + "</strong> " + escapeHtml(quiz.explanation) + "</div>";
  }

  function bindQuiz(lesson) {
    var box = document.getElementById("quiz-choices");
    if (!box) return;
    box.addEventListener("click", function (event) {
      var button = event.target.closest("[data-choice]");
      if (!button || button.disabled) return;
      var choice = Number(button.getAttribute("data-choice"));
      var correct = lesson.quiz.correct_index;
      state.progress.quiz[String(lesson.id)] = { choice: choice, correct: choice === correct };
      if (choice === correct && state.progress.completed.indexOf(lesson.id) === -1) {
        state.progress.completed.push(lesson.id);
        state.progress.completed.sort(function (a, b) { return a - b; });
      }
      saveProgress();
      Array.prototype.forEach.call(box.querySelectorAll(".choice"), function (node) {
        node.disabled = true;
        var index = Number(node.getAttribute("data-choice"));
        if (index === correct) node.classList.add("correct");
        if (index === choice && choice !== correct) node.classList.add("wrong");
      });
      document.getElementById("quiz-feedback").innerHTML = quizFeedback(lesson, choice);
    });
  }

  function allTerms() {
    var list = [];
    lessons().forEach(function (lesson) {
      (lesson.terms || []).forEach(function (term) {
        list.push({
          term: term.term,
          definition: term.definition,
          example: term.example || "",
          lessonId: lesson.id,
          lessonTitle: lesson.title,
        });
      });
    });
    list.sort(function (a, b) {
      return a.term.toLowerCase().localeCompare(b.term.toLowerCase());
    });
    return list;
  }

  function renderGlossary(query) {
    markNav("glossary");
    document.title = "Glossary · TSC Trading Class";
    var q = (query || "").trim().toLowerCase();
    var items = allTerms().filter(function (item) {
      if (!q) return true;
      return (item.term + " " + item.definition).toLowerCase().indexOf(q) !== -1;
    });
    var list = items.length
      ? items.map(function (item) {
          return (
            '<article class="glossary-item">' +
              "<h3>" + escapeHtml(item.term) + "</h3>" +
              "<p>" + escapeHtml(item.definition) + "</p>" +
              (item.example ? '<p class="from">Example: ' + escapeHtml(item.example) + "</p>" : "") +
              '<p class="from">From <a href="#/lesson/' + item.lessonId + '">Lesson ' + item.lessonId + ": " + escapeHtml(item.lessonTitle) + "</a></p>" +
            "</article>"
          );
        }).join("")
      : '<p class="empty">No terms match that search.</p>';

    document.getElementById("app").innerHTML =
      '<p class="kicker">Traders Support Collective</p>' +
      "<h1>Glossary</h1>" +
      '<p class="lede">Every jargon word from the class, in one place. Search, or jump back to the lesson that introduced it.</p>' +
      '<div class="notebook">' +
        '<label for="glossary-search" class="unit-label">Search terms</label>' +
        '<input class="search" id="glossary-search" type="search" placeholder="Try tick, margin, VWAP…" value="' + escapeHtml(query || "") + '">' +
        '<div id="glossary-list">' + list + "</div>" +
      "</div>";

    var input = document.getElementById("glossary-search");
    input.addEventListener("input", function () {
      renderGlossary(input.value);
      var again = document.getElementById("glossary-search");
      again.focus();
      again.setSelectionRange(again.value.length, again.value.length);
    });
  }

  var DIAGRAMS = {
    notional: function () {
      return '<svg viewBox="0 0 640 160" role="img" aria-label="A small margin deposit next to a much larger contract size.">' +
        '<rect x="20" y="60" width="120" height="70" rx="8" fill="#d7efe8" stroke="#1c7c66" />' +
        '<text x="80" y="90" text-anchor="middle" fill="#1b2230" font-size="14" font-family="system-ui,sans-serif">Margin</text>' +
        '<text x="80" y="110" text-anchor="middle" fill="#1c7c66" font-size="16" font-weight="700" font-family="system-ui,sans-serif">$2,000*</text>' +
        '<rect x="180" y="30" width="440" height="100" rx="8" fill="#efe6cf" stroke="#b8862c" />' +
        '<text x="400" y="75" text-anchor="middle" fill="#1b2230" font-size="14" font-family="system-ui,sans-serif">Contract exposure (notional)</text>' +
        '<text x="400" y="100" text-anchor="middle" fill="#b8862c" font-size="20" font-weight="700" font-family="system-ui,sans-serif">$42,000</text>' +
        '</svg>';
    },
    "tick-point": function () {
      return '<svg viewBox="0 0 640 150" role="img" aria-label="Four MNQ ticks equal one point, worth two dollars.">' +
        '<g font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">' +
        '<rect x="16" y="40" width="90" height="50" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="116" y="40" width="90" height="50" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="216" y="40" width="90" height="50" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="316" y="40" width="90" height="50" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<text x="61" y="70" text-anchor="middle">$0.50</text>' +
        '<text x="161" y="70" text-anchor="middle">$0.50</text>' +
        '<text x="261" y="70" text-anchor="middle">$0.50</text>' +
        '<text x="361" y="70" text-anchor="middle">$0.50</text>' +
        '<text x="61" y="115" text-anchor="middle">1 tick</text>' +
        '<text x="210" y="28" text-anchor="middle" font-weight="700">4 ticks = 1 point = $2 on MNQ</text>' +
        '<path d="M20 20 H396" stroke="#e6b450" stroke-width="2" fill="none"/>' +
        '<rect x="430" y="30" width="190" height="80" rx="8" fill="#efe6cf" stroke="#b8862c"/>' +
        '<text x="525" y="65" text-anchor="middle" font-weight="700" font-size="16">1 point</text>' +
        '<text x="525" y="88" text-anchor="middle" fill="#b8862c" font-size="18" font-weight="700">$2.00</text>' +
        "</g></svg>";
    },
    hours: function () {
      return '<svg viewBox="0 0 640 130" role="img" aria-label="Regular trading hours sit inside the longer electronic session.">' +
        '<rect x="20" y="40" width="600" height="36" rx="8" fill="#efe6cf"/>' +
        '<rect x="250" y="40" width="230" height="36" rx="8" fill="#1c7c66"/>' +
        '<g font-family="system-ui,sans-serif" font-size="12" fill="#1b2230">' +
        '<text x="40" y="63">ETH / Globex (almost all week)</text>' +
        '<text x="280" y="63" fill="#f4efe3" font-weight="700">RTH 9:30 a.m.–4:00 p.m. ET</text>' +
        '<text x="20" y="100">Sun 6 p.m. ET</text>' +
        '<text x="250" y="100">6:30 a.m. PT</text>' +
        '<text x="430" y="100">1:00 p.m. PT</text>' +
        '<text x="520" y="100">Fri 5 p.m. ET</text>' +
        "</g></svg>";
    },
    spread: function () {
      return '<svg viewBox="0 0 640 120" role="img" aria-label="The bid is 21000, the ask is 21000.25, and the spread is one tick.">' +
        '<rect x="40" y="30" width="240" height="50" rx="8" fill="#d7efe8" stroke="#1c7c66"/>' +
        '<rect x="360" y="30" width="240" height="50" rx="8" fill="#f6ddd8" stroke="#b94a3c"/>' +
        '<rect x="280" y="30" width="80" height="50" rx="8" fill="#efe6cf" stroke="#b8862c"/>' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle">' +
        '<text x="160" y="52" font-size="13" fill="#1b2230">Bid (buyers)</text>' +
        '<text x="160" y="70" font-size="16" font-weight="700" fill="#1c7c66">21,000.00</text>' +
        '<text x="320" y="52" font-size="12" fill="#1b2230">Spread</text>' +
        '<text x="320" y="70" font-size="14" font-weight="700" fill="#b8862c">$0.50</text>' +
        '<text x="480" y="52" font-size="13" fill="#1b2230">Ask (sellers)</text>' +
        '<text x="480" y="70" font-size="16" font-weight="700" fill="#b94a3c">21,000.25</text>' +
        "</g></svg>";
    },
    trailing: function () {
      return '<svg viewBox="0 0 640 160" role="img" aria-label="A trailing drawdown floor rises after a new high.">' +
        '<polyline points="30,110 140,90 250,50 380,70 560,85" fill="none" stroke="#1c7c66" stroke-width="3"/>' +
        '<polyline points="30,130 140,130 250,90 380,90 560,90" fill="none" stroke="#c4453c" stroke-width="3" stroke-dasharray="6 5"/>' +
        '<g font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">' +
        '<text x="30" y="24">Account value</text>' +
        '<text x="400" y="24" fill="#c4453c">Trailing floor</text>' +
        '<text x="240" y="42" font-size="12">New high lifts the floor</text>' +
        "</g></svg>";
    },
    sizing: function () {
      return '<svg viewBox="0 0 640 110" role="img" aria-label="Eighty dollars of risk divided by forty dollars per contract equals two contracts.">' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle" fill="#1b2230">' +
        '<rect x="20" y="20" width="160" height="70" rx="8" fill="#efe6cf"/>' +
        '<text x="100" y="50" font-size="13">You will risk</text>' +
        '<text x="100" y="72" font-size="20" font-weight="700">$80</text>' +
        '<text x="200" y="66" font-size="22">÷</text>' +
        '<rect x="230" y="20" width="200" height="70" rx="8" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<text x="330" y="50" font-size="13">20 pts × $2</text>' +
        '<text x="330" y="72" font-size="20" font-weight="700">$40 / contract</text>' +
        '<text x="450" y="66" font-size="22">=</text>' +
        '<rect x="470" y="20" width="150" height="70" rx="8" fill="#d7efe8"/>' +
        '<text x="545" y="50" font-size="13">Size</text>' +
        '<text x="545" y="72" font-size="20" font-weight="700">2 MNQ</text>' +
        "</g></svg>";
    },
    "momentum-hold": function () {
      return '<svg viewBox="0 0 640 160" role="img" aria-label="Price breaks a range, holds above it, then continues.">' +
        '<rect x="20" y="70" width="220" height="50" rx="6" fill="#efe6cf"/>' +
        '<text x="130" y="100" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">The range</text>' +
        '<path d="M240 80 L300 40 L360 55 L500 20" fill="none" stroke="#1c7c66" stroke-width="3"/>' +
        '<circle cx="360" cy="55" r="6" fill="#e6b450" stroke="#1b2230"/>' +
        '<text x="370" y="80" font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">The hold — this is the entry</text>' +
        "</svg>";
    },
    loop: function () {
      return '<svg viewBox="0 0 640 120" role="img" aria-label="Plan the week, trade the plan, then review the numbers.">' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle" fill="#1b2230">' +
        '<rect x="20" y="30" width="170" height="60" rx="8" fill="#efe6cf"/>' +
        '<text x="105" y="65" font-weight="700">1. Plan</text>' +
        '<text x="205" y="65">→</text>' +
        '<rect x="230" y="30" width="170" height="60" rx="8" fill="#d7efe8"/>' +
        '<text x="315" y="65" font-weight="700">2. Trade the plan</text>' +
        '<text x="415" y="65">→</text>' +
        '<rect x="440" y="30" width="180" height="60" rx="8" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<text x="530" y="65" font-weight="700">3. Review</text>' +
        "</g></svg>";
    },
  };

  function render() {
    if (!state.library) return;
    var route = parseRoute();
    if (route.name === "glossary") renderGlossary();
    else if (route.name === "lesson") renderLesson(route.id);
    else renderHome();
    window.scrollTo(0, 0);
  }

  function boot(library) {
    state.library = library;
    render();
    window.addEventListener("hashchange", render);
  }

  function fail(message) {
    document.getElementById("app").innerHTML =
      '<div class="notebook"><p>' + escapeHtml(message) + "</p></div>";
  }

  fetch(LESSONS_URL)
    .then(function (res) {
      if (!res.ok) throw new Error("Could not load the class library.");
      return res.json();
    })
    .then(boot)
    .catch(function () {
      fail("The class library could not be loaded. Check your connection and try again.");
    });
})();
