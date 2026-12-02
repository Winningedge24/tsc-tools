/* TSC Trading Academy — static multi-course app. No accounts, no remote APIs.
   Progress is stored per course under tsc-trading-academy-v1. */
(function () {
  "use strict";

  var STORAGE_KEY = "tsc-trading-academy-v1";
  var ACADEMY_URL = "academy.json";
  var CATEGORY_ORDER = [
    "Markets",
    "Charts",
    "Positions",
    "Contracts",
    "Orders",
    "Risk",
    "Stats",
    "Sessions",
    "Accounts",
  ];

  var state = {
    academy: null,
    courses: [],
    progress: loadProgress(),
  };

  var glossaryUi = {
    q: "",
    category: "all",
    lessonKey: "all",
  };

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var data = raw ? JSON.parse(raw) : {};
      var courses = data && data.courses && typeof data.courses === "object" ? data.courses : {};
      return { courses: courses };
    } catch (err) {
      return { courses: {} };
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch (err) {
      /* Private browsing can block storage. The page still works. */
    }
  }

  function courseProgress(courseId) {
    if (!state.progress.courses || typeof state.progress.courses !== "object") {
      state.progress.courses = {};
    }
    var bucket = state.progress.courses[courseId];
    if (!bucket || typeof bucket !== "object") {
      bucket = { completed: [], quiz: {}, lastLesson: "" };
      state.progress.courses[courseId] = bucket;
    }
    if (!Array.isArray(bucket.completed)) bucket.completed = [];
    if (!bucket.quiz || typeof bucket.quiz !== "object") bucket.quiz = {};
    if (typeof bucket.lastLesson !== "string") bucket.lastLesson = "";
    return bucket;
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
      .filter(function (block) { return block.trim(); })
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
    if (!parts.length) return { name: "home" };
    if (parts[0] === "glossary") return { name: "glossary", courseId: null };
    if (parts[0] === "course" && parts[1]) {
      var courseId = decodeURIComponent(parts[1]);
      if (parts[2] === "lesson" && parts[3]) {
        return { name: "lesson", courseId: courseId, lessonId: decodeURIComponent(parts[3]) };
      }
      if (parts[2] === "glossary") return { name: "glossary", courseId: courseId };
      return { name: "course", courseId: courseId };
    }
    return { name: "home" };
  }

  function markNav(name) {
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      if (link.getAttribute("data-nav") === name) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function courseById(id) {
    for (var i = 0; i < state.courses.length; i++) {
      if (state.courses[i].id === id) return state.courses[i];
    }
    return null;
  }

  function isLive(course) {
    return !!course && course.status === "live" && (course.lessons || []).length > 0;
  }

  function liveCourses() {
    return state.courses.filter(isLive);
  }

  function lessonById(course, id) {
    var lessons = (course && course.lessons) || [];
    for (var i = 0; i < lessons.length; i++) {
      if (lessons[i].id === id) return lessons[i];
    }
    return null;
  }

  function isDone(courseId, lessonId) {
    return courseProgress(courseId).completed.indexOf(lessonId) !== -1;
  }

  function savedChoices(courseId, lessonId) {
    var quiz = courseProgress(courseId).quiz[lessonId];
    if (!quiz || !quiz.choices || typeof quiz.choices !== "object") return {};
    return quiz.choices;
  }

  function quizFinished(lesson, choices) {
    return (lesson.quiz || []).every(function (_question, index) {
      return Object.prototype.hasOwnProperty.call(choices, String(index));
    });
  }

  function scoreQuiz(lesson, choices) {
    var correct = 0;
    (lesson.quiz || []).forEach(function (question, index) {
      if (choices[String(index)] === question.correct_index) correct += 1;
    });
    return { correct: correct, total: (lesson.quiz || []).length };
  }

  function completedCount(course) {
    var known = {};
    (course.lessons || []).forEach(function (lesson) { known[lesson.id] = true; });
    return courseProgress(course.id).completed.filter(function (id) { return known[id]; }).length;
  }

  function termCount(course) {
    var count = 0;
    (course.lessons || []).forEach(function (lesson) {
      count += (lesson.terms || []).length;
    });
    return count;
  }

  function continueLesson(course) {
    var lessons = course.lessons || [];
    if (!lessons.length) return null;
    var last = lessonById(course, courseProgress(course.id).lastLesson);
    if (last && !isDone(course.id, last.id)) return last;
    for (var i = 0; i < lessons.length; i++) {
      if (!isDone(course.id, lessons[i].id)) return lessons[i];
    }
    return lessons[0];
  }

  function neighbor(course, lesson, step) {
    var lessons = course.lessons || [];
    var index = -1;
    for (var i = 0; i < lessons.length; i++) {
      if (lessons[i].id === lesson.id) index = i;
    }
    if (index < 0) return null;
    return lessons[index + step] || null;
  }

  function moduleGroups(course) {
    var groups = (course.modules || []).map(function (mod) {
      return { module: mod, lessons: [] };
    });
    var byId = {};
    groups.forEach(function (group) { byId[group.module.id] = group; });
    var loose = [];
    (course.lessons || []).forEach(function (lesson) {
      if (lesson.module && byId[lesson.module]) byId[lesson.module].lessons.push(lesson);
      else loose.push(lesson);
    });
    if (loose.length) {
      groups.push({ module: { id: "lessons", title: "Lessons", blurb: "" }, lessons: loose });
    }
    return groups.filter(function (group) { return group.lessons.length; });
  }

  function renderHome() {
    markNav("home");
    var academy = state.academy;
    document.title = academy.title || "TSC Trading Academy";
    var intro = academy.intro || {};
    var cards = state.courses.map(function (course) {
      var live = isLive(course);
      var href = "#/course/" + encodeURIComponent(course.id);
      var badge = live
        ? '<span class="badge live">Live</span>'
        : '<span class="badge soon">Coming soon</span>';
      var body = "";
      if (live) {
        var done = completedCount(course);
        var total = course.lessons.length;
        var pct = total ? Math.round((done / total) * 100) : 0;
        var action = done === 0 ? "Open the course" : done === total ? "Review the course" : "Continue the course";
        body =
          '<p class="card-meta">' + total + " lessons · " + termCount(course) + " glossary terms · a quiz on every lesson</p>" +
          '<div class="progress-wrap" aria-hidden="true"><div class="progress-bar" style="width:' + pct + '%"></div></div>' +
          '<div class="progress-meta"><span>' + done + " of " + total + " lessons finished</span><span>" + pct + "%</span></div>" +
          '<p class="card-action">' + action + " →</p>";
      } else {
        var topics = (course.preview || []).map(function (item) {
          return "<li><strong>" + escapeHtml(item.title) + "</strong>" + escapeHtml(item.blurb || "") + "</li>";
        }).join("");
        body =
          '<p class="card-meta">Not open yet. Here is the plan, so you know what is coming.</p>' +
          (topics ? '<ul class="topic-list">' + topics + "</ul>" : "") +
          '<p class="card-action">See the full preview →</p>';
      }
      return (
        '<li><a class="course-card' + (live ? " live" : " soon") + '" data-status="' + escapeHtml(course.status || "") + '" href="' + href + '">' +
          '<span class="course-num">' + escapeHtml(course.number) + "</span>" +
          "<div>" +
            '<p class="card-kicker">' + badge + "</p>" +
            "<h2>" + escapeHtml(course.title) + "</h2>" +
            '<p class="summary">' + escapeHtml(course.summary || "") + "</p>" +
            body +
          "</div>" +
        "</a></li>"
      );
    }).join("");

    document.getElementById("app").innerHTML =
      '<p class="kicker">Traders Support Collective</p>' +
      "<h1>" + escapeHtml(intro.headline || academy.title || "Trading Academy") + "</h1>" +
      '<p class="lede">' + escapeHtml(intro.lede || "") + "</p>" +
      '<ol class="track">' + cards + "</ol>";
  }

  function renderCourse(courseId) {
    markNav("home");
    var course = courseById(courseId);
    if (!course) {
      document.title = "TSC Trading Academy";
      document.getElementById("app").innerHTML =
        '<div class="notebook"><p>That course is not in this academy.</p><p><a href="#/">Back to the academy</a></p></div>';
      return;
    }
    document.title = course.title + " · TSC Trading Academy";
    if (!isLive(course)) {
      renderComingSoon(course);
      return;
    }

    var done = completedCount(course);
    var total = course.lessons.length;
    var pct = total ? Math.round((done / total) * 100) : 0;
    var next = continueLesson(course);
    var cta = done === 0 ? "Start lesson 1" : done === total ? "Review lesson 1" : "Continue lesson " + next.number;
    var groups = moduleGroups(course).map(function (group) {
      var unitDone = group.lessons.filter(function (lesson) { return isDone(course.id, lesson.id); }).length;
      var rows = group.lessons.map(function (lesson) {
        var choices = savedChoices(course.id, lesson.id);
        var finished = quizFinished(lesson, choices);
        var score = finished ? scoreQuiz(lesson, choices) : null;
        var scoreNote = score ? " · quiz " + score.correct + "/" + score.total : "";
        return (
          '<a class="lesson-row' + (finished ? " done" : "") + '" href="#/course/' + encodeURIComponent(course.id) + "/lesson/" + encodeURIComponent(lesson.id) + '">' +
            '<span class="mark" aria-hidden="true">' + (finished ? "✓" : lesson.number) + "</span>" +
            "<div>" +
              '<span class="num">Lesson ' + lesson.number + " · " + (lesson.quiz || []).length + " questions" + scoreNote + "</span>" +
              "<strong>" + escapeHtml(lesson.title) + "</strong>" +
              '<div class="sum">' + escapeHtml(lesson.summary || "") + "</div>" +
            "</div>" +
          "</a>"
        );
      }).join("");
      return (
        '<section class="unit-block">' +
          '<p class="unit-label">Module</p>' +
          "<h2>" + escapeHtml(group.module.title) + "</h2>" +
          (group.module.blurb ? '<p class="module-blurb unit-count">' + escapeHtml(group.module.blurb) + "</p>" : "") +
          '<p class="unit-count">' + unitDone + " of " + group.lessons.length + " done</p>" +
          '<div class="lesson-list">' + rows + "</div>" +
        "</section>"
      );
    }).join("");

    document.getElementById("app").innerHTML =
      '<p class="kicker">Course ' + escapeHtml(course.number) + "</p>" +
      "<h1>" + escapeHtml(course.title) + "</h1>" +
      '<p class="lede">' + escapeHtml(course.description || course.summary || "") + "</p>" +
      '<div class="home-cta">' +
        '<a href="#/course/' + encodeURIComponent(course.id) + "/lesson/" + encodeURIComponent(next.id) + '">' + escapeHtml(cta) + "</a>" +
        '<a class="secondary" href="#/course/' + encodeURIComponent(course.id) + '/glossary">Glossary</a>' +
      "</div>" +
      '<div class="progress-wrap" aria-hidden="true"><div class="progress-bar" style="width:' + pct + '%"></div></div>' +
      '<div class="progress-meta"><span>' + done + " of " + total + " lessons finished</span><span>" + pct + "%</span></div>" +
      '<div class="notebook">' +
        '<p class="crumb"><a href="#/">Academy</a> · Course ' + escapeHtml(course.number) + "</p>" +
        groups +
        '<div class="desk-actions"><button type="button" class="btn ghost" id="reset-progress">Reset this course on this device</button></div>' +
      "</div>";

    var reset = document.getElementById("reset-progress");
    if (reset) {
      reset.addEventListener("click", function () {
        if (!confirm("Erase your checks and quiz answers for this course on this device?")) return;
        state.progress.courses[course.id] = { completed: [], quiz: {}, lastLesson: "" };
        saveProgress();
        renderCourse(course.id);
      });
    }
  }

  function renderComingSoon(course) {
    var topics = (course.preview || []).map(function (item) {
      return "<li><strong>" + escapeHtml(item.title) + "</strong>" + escapeHtml(item.blurb || "") + "</li>";
    }).join("");
    var opener = liveCourses()[0];
    var jump = opener
      ? '<p><a href="#/course/' + encodeURIComponent(opener.id) + '">Start Course ' + escapeHtml(opener.number) + " while this one is in the works</a></p>"
      : "";
    document.getElementById("app").innerHTML =
      '<p class="kicker">Course ' + escapeHtml(course.number) + "</p>" +
      "<h1>" + escapeHtml(course.title) + "</h1>" +
      '<p class="lede">' + escapeHtml(course.summary || "") + "</p>" +
      '<div class="notebook">' +
        '<p class="crumb"><a href="#/">Academy</a> · Coming soon</p>' +
        '<p class="soon-note"><strong>This course is not open yet.</strong> ' + escapeHtml(course.description || "Lessons will land in this course later.") + "</p>" +
        (topics ? '<ul class="preview-list">' + topics + "</ul>" : "") +
        jump +
      "</div>";
  }

  function renderDiagram(diagram) {
    if (!diagram || !diagram.type || !DIAGRAMS[diagram.type]) return "";
    var caption = diagram.caption ? "<figcaption>" + escapeHtml(diagram.caption) + "</figcaption>" : "";
    return '<figure class="diagram">' + DIAGRAMS[diagram.type]() + caption + "</figure>";
  }

  function renderCallout(note) {
    if (!note || !note.text) return "";
    var kind = String(note.kind || "example").replace(/[^a-z]/g, "") || "example";
    return (
      '<aside class="callout ' + kind + '">' +
        '<span class="label">' + escapeHtml(note.title || "Note") + "</span>" +
        paragraphs(note.text) +
      "</aside>"
    );
  }

  function renderTerms(terms) {
    if (!terms || !terms.length) return "";
    var cards = terms.map(function (item) {
      var example = item.example ? '<span class="ex">Example: ' + escapeHtml(item.example) + "</span>" : "";
      return (
        '<p class="trader-word">' +
          '<span class="tag">' + escapeHtml(item.category || "Term") + "</span> " +
          "<strong>" + escapeHtml(item.term) + "</strong> — " +
          escapeHtml(item.definition) +
          example +
        "</p>"
      );
    }).join("");
    return '<div class="section"><h2>Words from this lesson</h2>' + cards + "</div>";
  }

  function sourceList(course, lesson) {
    var base = course.sources && course.sources.length ? course.sources : ((state.academy && state.academy.sources) || []);
    var extra = (lesson && lesson.sources) || [];
    var seen = {};
    var all = [];
    base.concat(extra).forEach(function (src) {
      var key = src.url || src.name;
      if (!key || seen[key]) return;
      seen[key] = true;
      all.push(src);
    });
    return all;
  }

  function renderSources(sources) {
    if (!sources || !sources.length) return "";
    var items = sources.map(function (src) {
      var name = escapeHtml(src.name || "");
      if (src.url) {
        return '<li><a href="' + escapeHtml(src.url) + '" rel="noopener noreferrer">' + name + "</a></li>";
      }
      return "<li>" + name + "</li>";
    }).join("");
    return '<details class="sources"><summary>Sources</summary><ul>' + items + "</ul></details>";
  }

  function renderLesson(courseId, lessonId) {
    markNav("home");
    var course = courseById(courseId);
    if (!course || !isLive(course)) {
      document.title = "TSC Trading Academy";
      document.getElementById("app").innerHTML =
        '<div class="notebook"><p>That lesson is not open.</p><p><a href="#/">Back to the academy</a></p></div>';
      return;
    }
    var lesson = lessonById(course, lessonId);
    if (!lesson) {
      document.title = "TSC Trading Academy";
      document.getElementById("app").innerHTML =
        '<div class="notebook"><p>That lesson is not in this course.</p><p><a href="#/course/' + encodeURIComponent(course.id) + '">Back to the course</a></p></div>';
      return;
    }

    document.title = "Lesson " + lesson.number + " · " + lesson.title + " · TSC Trading Academy";
    var bucket = courseProgress(course.id);
    bucket.lastLesson = lesson.id;
    saveProgress();

    var mod = (course.modules || []).filter(function (item) { return item.id === lesson.module; })[0];
    var prev = neighbor(course, lesson, -1);
    var next = neighbor(course, lesson, 1);
    var sections = (lesson.sections || []).map(function (section) {
      return (
        '<div class="section"><h2>' + escapeHtml(section.heading || "") + "</h2>" +
          paragraphs(section.body) +
          renderCallout(section.callout) +
        "</div>"
      );
    }).join("");
    var prevLink = prev
      ? '<a href="#/course/' + encodeURIComponent(course.id) + "/lesson/" + encodeURIComponent(prev.id) + '">← Lesson ' + prev.number + "</a>"
      : "<span></span>";
    var nextLink = next
      ? '<a class="next" href="#/course/' + encodeURIComponent(course.id) + "/lesson/" + encodeURIComponent(next.id) + '">Lesson ' + next.number + " →</a>"
      : '<a class="next" href="#/course/' + encodeURIComponent(course.id) + '">Back to the course</a>';

    document.getElementById("app").innerHTML =
      '<p class="kicker">Course ' + escapeHtml(course.number) + (mod ? " · " + escapeHtml(mod.title) : "") + "</p>" +
      '<div class="notebook">' +
        '<p class="crumb"><a href="#/">Academy</a> · <a href="#/course/' + encodeURIComponent(course.id) + '">' +
          escapeHtml(course.title) + "</a> · Lesson " + lesson.number + " of " + course.lessons.length + "</p>" +
        '<h1 class="lesson-title">' + escapeHtml(lesson.title) + "</h1>" +
        (lesson.one_sentence ? '<p class="one-sentence"><span>In one sentence</span> ' + escapeHtml(lesson.one_sentence) + "</p>" : "") +
        sections +
        renderDiagram(lesson.diagram) +
        renderTerms(lesson.terms) +
        (lesson.takeaway ? '<p class="takeaway"><span>Remember this</span> ' + escapeHtml(lesson.takeaway) + "</p>" : "") +
        renderQuiz(course, lesson) +
        renderSources(sourceList(course, lesson)) +
        '<div class="pager">' + prevLink + nextLink + "</div>" +
      "</div>";

    bindQuiz(course, lesson);
  }

  function quizFeedback(question, choice) {
    var ok = choice === question.correct_index;
    var label = ok ? "Nice. That's it." : "Not quite.";
    return '<div class="feedback ' + (ok ? "ok" : "no") + '"><strong>' + label + "</strong> " + escapeHtml(question.explanation || "") + "</div>";
  }

  function scoreBlock(lesson, choices) {
    var score = scoreQuiz(lesson, choices);
    var note = score.correct === score.total
      ? "You locked these in."
      : "The misses are marked. The line under each one is the idea to keep.";
    return (
      '<div class="quiz-score"><strong>' + score.correct + " of " + score.total + ".</strong> " + escapeHtml(note) + "</div>" +
      '<div class="score-actions"><button type="button" class="btn ghost" id="retake-quiz">Try the quiz again</button></div>'
    );
  }

  function renderQuiz(course, lesson) {
    var questions = lesson.quiz || [];
    var choices = savedChoices(course.id, lesson.id);
    var blocks = questions.map(function (question, index) {
      var picked = Object.prototype.hasOwnProperty.call(choices, String(index)) ? choices[String(index)] : null;
      var buttons = (question.answers || []).map(function (answer, answerIndex) {
        var cls = "choice";
        if (picked !== null) {
          if (answerIndex === question.correct_index) cls += " correct";
          else if (answerIndex === picked) cls += " wrong";
        }
        return (
          '<button type="button" class="' + cls + '" data-q="' + index + '" data-choice="' + answerIndex + '"' +
          (picked !== null ? " disabled" : "") + ">" + escapeHtml(answer) + "</button>"
        );
      }).join("");
      return (
        '<article class="q-block">' +
          '<p class="q-num">Question ' + (index + 1) + " of " + questions.length + "</p>" +
          "<p>" + escapeHtml(question.question || "") + "</p>" +
          '<div class="choices">' + buttons + "</div>" +
          '<div class="q-feedback" data-feedback="' + index + '">' + (picked !== null ? quizFeedback(question, picked) : "") + "</div>" +
        "</article>"
      );
    }).join("");
    var done = quizFinished(lesson, choices);
    return (
      '<div class="quiz" id="quiz">' +
        "<h2>Quick check</h2>" +
        '<p class="quiz-lead">' + questions.length + " short questions. Tap an answer. The idea shows up right away.</p>" +
        blocks +
        '<div id="quiz-score">' + (done ? scoreBlock(lesson, choices) : "") + "</div>" +
      "</div>"
    );
  }

  function bindQuiz(course, lesson) {
    var root = document.getElementById("quiz");
    if (!root) return;
    root.addEventListener("click", function (event) {
      var retake = event.target.closest("#retake-quiz");
      if (retake) {
        var cleared = courseProgress(course.id);
        delete cleared.quiz[lesson.id];
        cleared.completed = cleared.completed.filter(function (id) { return id !== lesson.id; });
        saveProgress();
        renderLesson(course.id, lesson.id);
        return;
      }
      var button = event.target.closest("[data-choice]");
      if (!button || button.disabled) return;
      var index = Number(button.getAttribute("data-q"));
      var choice = Number(button.getAttribute("data-choice"));
      var question = lesson.quiz[index];
      var bucket = courseProgress(course.id);
      if (!bucket.quiz[lesson.id] || typeof bucket.quiz[lesson.id] !== "object") {
        bucket.quiz[lesson.id] = { choices: {} };
      }
      if (!bucket.quiz[lesson.id].choices) bucket.quiz[lesson.id].choices = {};
      var choices = bucket.quiz[lesson.id].choices;
      if (Object.prototype.hasOwnProperty.call(choices, String(index))) return;
      choices[String(index)] = choice;
      if (quizFinished(lesson, choices) && bucket.completed.indexOf(lesson.id) === -1) {
        bucket.completed.push(lesson.id);
      }
      saveProgress();

      var block = button.closest(".q-block");
      Array.prototype.forEach.call(block.querySelectorAll(".choice"), function (node) {
        node.disabled = true;
        var answerIndex = Number(node.getAttribute("data-choice"));
        if (answerIndex === question.correct_index) node.classList.add("correct");
        if (answerIndex === choice && choice !== question.correct_index) node.classList.add("wrong");
      });
      block.querySelector("[data-feedback]").innerHTML = quizFeedback(question, choice);
      if (quizFinished(lesson, choices)) {
        document.getElementById("quiz-score").innerHTML = scoreBlock(lesson, choices);
      }
    });
  }

  function collectTerms(courses) {
    var list = [];
    courses.forEach(function (course) {
      (course.lessons || []).forEach(function (lesson) {
        (lesson.terms || []).forEach(function (item) {
          list.push({
            term: item.term,
            definition: item.definition,
            example: item.example || "",
            category: item.category || "General",
            lessonId: lesson.id,
            lessonNumber: lesson.number,
            lessonTitle: lesson.title,
            courseId: course.id,
            courseNumber: course.number,
            courseTitle: course.title,
          });
        });
      });
    });
    list.sort(function (a, b) {
      return a.term.toLowerCase().localeCompare(b.term.toLowerCase());
    });
    return list;
  }

  function glossaryCourses(courseId) {
    if (courseId) {
      var course = courseById(courseId);
      return course ? [course] : [];
    }
    return liveCourses();
  }

  function lessonOptionKey(item) {
    return item.courseId + "/" + item.lessonId;
  }

  function renderGlossary(courseId) {
    markNav("glossary");
    document.title = "Glossary · TSC Trading Academy";
    glossaryUi = { q: "", category: "all", lessonKey: "all" };
    var courses = glossaryCourses(courseId);
    if (courseId && (!courses.length || !isLive(courses[0]))) {
      document.getElementById("app").innerHTML =
        '<p class="kicker">Glossary</p><h1>Glossary</h1>' +
        '<div class="notebook"><p>That glossary opens when the course does.</p><p><a href="#/glossary">Browse the live glossary</a></p></div>';
      return;
    }
    var terms = collectTerms(courses);
    var categories = categoryNames(terms);
    var lessons = lessonOptions(terms);
    var chips = '<button type="button" class="chip" data-category="all" aria-pressed="true">All</button>' +
      categories.map(function (name) {
        return '<button type="button" class="chip" data-category="' + escapeHtml(name) + '" aria-pressed="false">' + escapeHtml(name) + "</button>";
      }).join("");
    var lessonOptionsHtml = '<option value="all">All lessons</option>' + lessons.map(function (item) {
      var label = "Lesson " + item.lessonNumber + ": " + item.lessonTitle;
      if (courses.length > 1) label = "Course " + item.courseNumber + " · " + label;
      return '<option value="' + escapeHtml(lessonOptionKey(item)) + '">' + escapeHtml(label) + "</option>";
    }).join("");
    var intro = courses.length === 1
      ? "Every term from " + courses[0].title + ". Search, or filter by category and lesson."
      : "Every term from the courses that are open. Search, or filter by category and lesson.";

    document.getElementById("app").innerHTML =
      '<p class="kicker">Traders Support Collective</p>' +
      "<h1>Glossary</h1>" +
      '<p class="lede">' + escapeHtml(intro) + "</p>" +
      '<div class="notebook">' +
        (courseId ? '<p class="crumb"><a href="#/course/' + encodeURIComponent(courseId) + '">Back to the course</a></p>' : "") +
        '<label for="glossary-search" class="unit-label">Search</label>' +
        '<input class="search" id="glossary-search" type="search" placeholder="Try tick, long, margin, RTH…" value="">' +
        '<p class="unit-label">Category</p>' +
        '<div class="filters" id="glossary-categories">' + chips + "</div>" +
        '<label for="glossary-lesson" class="unit-label">Lesson</label>' +
        '<select class="search" id="glossary-lesson">' + lessonOptionsHtml + "</select>" +
        '<div id="glossary-list"></div>' +
      "</div>";

    paintGlossary(terms);
    document.getElementById("glossary-search").addEventListener("input", function (event) {
      glossaryUi.q = event.target.value;
      paintGlossary(terms);
    });
    document.getElementById("glossary-categories").addEventListener("click", function (event) {
      var chip = event.target.closest("[data-category]");
      if (!chip) return;
      glossaryUi.category = chip.getAttribute("data-category");
      Array.prototype.forEach.call(document.querySelectorAll("#glossary-categories .chip"), function (node) {
        node.setAttribute("aria-pressed", node === chip ? "true" : "false");
      });
      paintGlossary(terms);
    });
    document.getElementById("glossary-lesson").addEventListener("change", function (event) {
      glossaryUi.lessonKey = event.target.value;
      paintGlossary(terms);
    });
  }

  function categoryNames(terms) {
    var present = {};
    terms.forEach(function (item) { present[item.category] = true; });
    var ordered = CATEGORY_ORDER.filter(function (name) { return present[name]; });
    Object.keys(present).sort().forEach(function (name) {
      if (ordered.indexOf(name) === -1) ordered.push(name);
    });
    return ordered;
  }

  function lessonOptions(terms) {
    var seen = {};
    var list = [];
    terms.forEach(function (item) {
      var key = lessonOptionKey(item);
      if (seen[key]) return;
      seen[key] = true;
      list.push(item);
    });
    list.sort(function (a, b) {
      if (a.courseNumber !== b.courseNumber) return a.courseNumber - b.courseNumber;
      return a.lessonNumber - b.lessonNumber;
    });
    return list;
  }

  function paintGlossary(terms) {
    var q = glossaryUi.q.trim().toLowerCase();
    var shown = terms.filter(function (item) {
      if (glossaryUi.category !== "all" && item.category !== glossaryUi.category) return false;
      if (glossaryUi.lessonKey !== "all" && lessonOptionKey(item) !== glossaryUi.lessonKey) return false;
      if (!q) return true;
      var blob = (item.term + " " + item.definition + " " + item.example + " " + item.category + " " + item.lessonTitle).toLowerCase();
      return blob.indexOf(q) !== -1;
    });
    var list = shown.length
      ? shown.map(function (item) {
          return (
            '<article class="glossary-item">' +
              "<h3>" + escapeHtml(item.term) + "</h3>" +
              "<p>" + escapeHtml(item.definition) + "</p>" +
              (item.example ? '<p class="from">Example: ' + escapeHtml(item.example) + "</p>" : "") +
              '<p class="cat">' + escapeHtml(item.category) + "</p>" +
              '<p class="from">From <a href="#/course/' + encodeURIComponent(item.courseId) + "/lesson/" + encodeURIComponent(item.lessonId) + '">Course ' +
                item.courseNumber + " · Lesson " + item.lessonNumber + ": " + escapeHtml(item.lessonTitle) + "</a></p>" +
            "</article>"
          );
        }).join("")
      : '<p class="empty">No terms match that filter.</p>';
    var node = document.getElementById("glossary-list");
    if (node) node.innerHTML = list;
  }

  var DIAGRAMS = {
    "three-markets": function () {
      return '<svg viewBox="0 0 640 150" role="img" aria-label="Three boxes labeled Stocks, Futures, and Crypto. Futures is highlighted.">' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle">' +
        '<rect x="16" y="28" width="190" height="96" rx="12" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="224" y="28" width="192" height="96" rx="12" fill="#d7efe8" stroke="#1c7c66"/>' +
        '<rect x="434" y="28" width="190" height="96" rx="12" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<text x="111" y="62" font-size="16" font-weight="700" fill="#1b2230">Stocks</text>' +
        '<text x="111" y="86" font-size="13" fill="#3a4558">Own a slice</text>' +
        '<text x="320" y="62" font-size="16" font-weight="700" fill="#1b2230">Futures</text>' +
        '<text x="320" y="86" font-size="13" fill="#1c7c66">A deal on a price</text>' +
        '<text x="529" y="62" font-size="16" font-weight="700" fill="#1b2230">Crypto</text>' +
        '<text x="529" y="86" font-size="13" fill="#3a4558">Coins, all night</text>' +
        "</g></svg>";
    },
    candle: function () {
      return '<svg viewBox="0 0 640 210" role="img" aria-label="A green candle with the close above the open, and a red candle with the close below the open.">' +
        '<g font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">' +
        '<line x1="150" y1="28" x2="150" y2="168" stroke="#1c7c66" stroke-width="3"/>' +
        '<rect x="132" y="58" width="36" height="62" rx="3" fill="#1c7c66"/>' +
        '<text x="78" y="34" text-anchor="end">High</text>' +
        '<text x="78" y="70" text-anchor="end">Close</text>' +
        '<text x="78" y="118" text-anchor="end">Open</text>' +
        '<text x="78" y="172" text-anchor="end">Low</text>' +
        '<text x="150" y="198" text-anchor="middle" font-weight="700" fill="#1c7c66">Green</text>' +
        '<line x1="470" y1="36" x2="470" y2="172" stroke="#b94a3c" stroke-width="3"/>' +
        '<rect x="452" y="64" width="36" height="70" rx="3" fill="#b94a3c"/>' +
        '<text x="548" y="42">High</text>' +
        '<text x="548" y="76">Open</text>' +
        '<text x="548" y="132">Close</text>' +
        '<text x="548" y="176">Low</text>' +
        '<text x="470" y="198" text-anchor="middle" font-weight="700" fill="#b94a3c">Red</text>' +
        "</g></svg>";
    },
    "long-short": function () {
      return '<svg viewBox="0 0 640 140" role="img" aria-label="Long wants price up. Short wants price down. Flat means no trade.">' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle" fill="#1b2230">' +
        '<rect x="16" y="24" width="190" height="96" rx="12" fill="#d7efe8"/>' +
        '<text x="111" y="58" font-size="18" font-weight="700">Long</text>' +
        '<text x="111" y="82" font-size="13">You want price up</text>' +
        '<rect x="224" y="24" width="192" height="96" rx="12" fill="#f6ddd8"/>' +
        '<text x="320" y="58" font-size="18" font-weight="700">Short</text>' +
        '<text x="320" y="82" font-size="13">You want price down</text>' +
        '<rect x="434" y="24" width="190" height="96" rx="12" fill="#efe6cf"/>' +
        '<text x="529" y="58" font-size="18" font-weight="700">Flat</text>' +
        '<text x="529" y="82" font-size="13">No trade on</text>' +
        "</g></svg>";
    },
    "tick-point": function () {
      return '<svg viewBox="0 0 640 150" role="img" aria-label="Four MNQ ticks equal one point, worth two dollars.">' +
        '<g font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">' +
        '<rect x="16" y="48" width="90" height="46" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="116" y="48" width="90" height="46" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="216" y="48" width="90" height="46" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<rect x="316" y="48" width="90" height="46" rx="6" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<text x="61" y="76" text-anchor="middle">$0.50</text>' +
        '<text x="161" y="76" text-anchor="middle">$0.50</text>' +
        '<text x="261" y="76" text-anchor="middle">$0.50</text>' +
        '<text x="361" y="76" text-anchor="middle">$0.50</text>' +
        '<text x="210" y="28" text-anchor="middle" font-weight="700">4 ticks = 1 point on MNQ</text>' +
        '<rect x="430" y="36" width="190" height="78" rx="8" fill="#efe6cf" stroke="#b8862c"/>' +
        '<text x="525" y="70" text-anchor="middle" font-weight="700" font-size="16">1 point</text>' +
        '<text x="525" y="94" text-anchor="middle" fill="#b8862c" font-size="18" font-weight="700">$2.00</text>' +
        "</g></svg>";
    },
    spread: function () {
      return '<svg viewBox="0 0 640 130" role="img" aria-label="The bid is 21000, the ask is 21000.25, and the spread is one tick, fifty cents on MNQ.">' +
        '<rect x="24" y="36" width="220" height="58" rx="8" fill="#d7efe8" stroke="#1c7c66"/>' +
        '<rect x="360" y="36" width="250" height="58" rx="8" fill="#f6ddd8" stroke="#b94a3c"/>' +
        '<rect x="248" y="36" width="108" height="58" rx="8" fill="#efe6cf" stroke="#b8862c"/>' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle">' +
        '<text x="134" y="60" font-size="13" fill="#1b2230">Bid</text>' +
        '<text x="134" y="80" font-size="16" font-weight="700" fill="#1c7c66">21,000.00</text>' +
        '<text x="302" y="60" font-size="12" fill="#1b2230">Spread</text>' +
        '<text x="302" y="80" font-size="14" font-weight="700" fill="#b8862c">$0.50</text>' +
        '<text x="485" y="60" font-size="13" fill="#1b2230">Ask</text>' +
        '<text x="485" y="80" font-size="16" font-weight="700" fill="#b94a3c">21,000.25</text>' +
        "</g></svg>";
    },
    sizing: function () {
      return '<svg viewBox="0 0 640 120" role="img" aria-label="Forty dollars of risk divided by twenty dollars per MNQ contract equals two contracts.">' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle" fill="#1b2230">' +
        '<rect x="16" y="24" width="160" height="72" rx="8" fill="#efe6cf"/>' +
        '<text x="96" y="54" font-size="13">You will risk</text>' +
        '<text x="96" y="76" font-size="20" font-weight="700">$40</text>' +
        '<text x="198" y="70" font-size="22">÷</text>' +
        '<rect x="222" y="24" width="200" height="72" rx="8" fill="#fffdf7" stroke="#d9d0bc"/>' +
        '<text x="322" y="54" font-size="13">10 pts × $2</text>' +
        '<text x="322" y="76" font-size="18" font-weight="700">$20 each</text>' +
        '<text x="444" y="70" font-size="22">=</text>' +
        '<rect x="468" y="24" width="156" height="72" rx="8" fill="#d7efe8"/>' +
        '<text x="546" y="54" font-size="13">Size</text>' +
        '<text x="546" y="76" font-size="20" font-weight="700">2 MNQ</text>' +
        "</g></svg>";
    },
    "win-rate": function () {
      return '<svg viewBox="0 0 640 120" role="img" aria-label="Four filled dots out of ten, a forty percent win rate.">' +
        '<g font-family="system-ui,sans-serif">' +
        '<circle cx="36" cy="42" r="14" fill="#1c7c66"/>' +
        '<circle cx="76" cy="42" r="14" fill="#1c7c66"/>' +
        '<circle cx="116" cy="42" r="14" fill="#1c7c66"/>' +
        '<circle cx="156" cy="42" r="14" fill="#1c7c66"/>' +
        '<circle cx="196" cy="42" r="14" fill="#fffdf7" stroke="#1b2230"/>' +
        '<circle cx="236" cy="42" r="14" fill="#fffdf7" stroke="#1b2230"/>' +
        '<circle cx="276" cy="42" r="14" fill="#fffdf7" stroke="#1b2230"/>' +
        '<circle cx="316" cy="42" r="14" fill="#fffdf7" stroke="#1b2230"/>' +
        '<circle cx="356" cy="42" r="14" fill="#fffdf7" stroke="#1b2230"/>' +
        '<circle cx="396" cy="42" r="14" fill="#fffdf7" stroke="#1b2230"/>' +
        '<text x="36" y="96" font-size="16" font-weight="700" fill="#1b2230">4 of 10 wins = 40% win rate</text>' +
        "</g></svg>";
    },
    sessions: function () {
      return '<svg viewBox="0 0 640 140" role="img" aria-label="Regular trading hours sit inside the longer electronic session.">' +
        '<rect x="20" y="48" width="600" height="36" rx="8" fill="#efe6cf"/>' +
        '<rect x="230" y="48" width="250" height="36" rx="8" fill="#1c7c66"/>' +
        '<g font-family="system-ui,sans-serif" font-size="13" fill="#1b2230">' +
        '<text x="36" y="71">ETH, including overnight</text>' +
        '<text x="268" y="71" fill="#f4efe3" font-weight="700">RTH 9:30–4:00 ET</text>' +
        '<text x="20" y="112">Almost all week</text>' +
        '<text x="230" y="112">Day session</text>' +
        "</g></svg>";
    },
    margin: function () {
      return '<svg viewBox="0 0 640 160" role="img" aria-label="A small margin deposit beside a much larger index value of forty two thousand dollars.">' +
        '<rect x="20" y="48" width="150" height="78" rx="8" fill="#d7efe8" stroke="#1c7c66"/>' +
        '<rect x="200" y="28" width="420" height="108" rx="8" fill="#efe6cf" stroke="#b8862c"/>' +
        '<g font-family="system-ui,sans-serif" text-anchor="middle" fill="#1b2230">' +
        '<text x="95" y="78" font-size="14">Margin</text>' +
        '<text x="95" y="100" font-size="13" fill="#1c7c66">A deposit</text>' +
        '<text x="410" y="74" font-size="14">Index value at 21,000</text>' +
        '<text x="410" y="102" font-size="22" font-weight="700" fill="#b8862c">$42,000</text>' +
        "</g></svg>";
    },
  };

  function render() {
    if (!state.academy) return;
    var route = parseRoute();
    if (route.name === "glossary") renderGlossary(route.courseId);
    else if (route.name === "course") renderCourse(route.courseId);
    else if (route.name === "lesson") renderLesson(route.courseId, route.lessonId);
    else renderHome();
    window.scrollTo(0, 0);
  }

  function boot(academy, courses) {
    courses.sort(function (a, b) { return Number(a.number) - Number(b.number); });
    courses.forEach(function (course) {
      course.lessons = (course.lessons || []).slice().sort(function (a, b) {
        return Number(a.number) - Number(b.number);
      });
    });
    state.academy = academy;
    state.courses = courses;
    render();
    window.addEventListener("hashchange", render);
  }

  function fail(message) {
    var node = document.getElementById("app");
    if (node) node.innerHTML = '<div class="notebook"><p>' + escapeHtml(message) + "</p></div>";
  }

  fetch(ACADEMY_URL)
    .then(function (res) {
      if (!res.ok) throw new Error("missing academy");
      return res.json();
    })
    .then(function (academy) {
      var files = academy.courses || [];
      if (!files.length) throw new Error("empty academy");
      return Promise.all(files.map(function (file) {
        return fetch(file).then(function (res) {
          if (!res.ok) throw new Error("missing course");
          return res.json();
        });
      })).then(function (courses) {
        return { academy: academy, courses: courses };
      });
    })
    .then(function (loaded) {
      boot(loaded.academy, loaded.courses);
    })
    .catch(function () {
      fail("The academy could not be loaded. Check your connection and try again.");
    });
})();
