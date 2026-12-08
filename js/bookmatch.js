import { GENRES, LENGTHS, MOODS, PACES, TENSIONS, normalizeAnswers, prepareCatalogue, rankBooks, suggestTropes } from "./book-matcher.mjs";
import { normalizeTag } from "./book-similarity.mjs";

const STEPS = [
  { key: "moods", label: "Настрої", icon: "✧", question: "Що ти хочеш відчути під час читання?", options: MOODS, multiple: true },
  { key: "genres", label: "Жанри", icon: "▤", question: "У яку історію хочеться зануритися?", options: GENRES, multiple: true },
  { key: "tropes", label: "Сюжетні мотиви", icon: "⌘", question: "Які сюжетні мотиви тебе приваблюють?", multiple: true },
  { key: "pace", label: "Темп", icon: "»", question: "У якому темпі має розгортатися історія?", options: PACES },
  { key: "tension", label: "Напруга", icon: "∿", question: "Наскільки напруженим має бути сюжет?", options: TENSIONS },
  { key: "pages", label: "Обсяг", icon: "▱", question: "На яку книжкову подорож маєш час?", options: LENGTHS },
];
const PACE_SHORT = { slow: "Повільний", medium: "Помірний", fast: "Швидкий" };
const EMPTY = {
  preferences: "Вибери хоча б одне вподобання, щоб отримати персональну добірку.",
  genre: "У каталозі немає книг за вибраними жанрами. Зміни жанри або пропусти це питання, якщо жанр не принциповий.",
  read: "Усі книги, що відповідають жанровому вибору, уже прочитані. Можна включити їх знову або змінити жанри.",
  pages: "За цими умовами не знайшлося книг потрібного обсягу. Можна змінити діапазон або дозволити інший обсяг.",
  relevance: "За поточними відповідями немає достатньо близьких книг. Спробуй пропустити одне з питань або змінити відповіді.",
};
const KEY = "bookdrop-bookmatch";
const scoreFormat = new Intl.NumberFormat("uk", { maximumFractionDigits: 1 });
const byId = (id) => document.getElementById(id);
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function percent(score) {
  return `${scoreFormat.format(score === 1 ? 100 : Math.floor(score * 1000) / 10)}%`;
}

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return { answers: normalizeAnswers(saved?.answers ?? {}), finished: saved?.finished === true };
  } catch {
    return { answers: normalizeAnswers(), finished: false };
  }
}

function facts(book) {
  return {
    genres: book.genre || "Немає даних",
    pace: PACE_SHORT[book.pace] || "Немає даних",
    tension: Number.isFinite(book.tension) && book.tension >= 1 && book.tension <= 10 ? `${book.tension}/10` : "Немає даних",
    pages: Number.isFinite(book.pages) && book.pages > 0 ? `${book.pages} стор.` : "Немає даних",
  };
}

function start(store) {
  const catalogue = prepareCatalogue(store.books);
  const tropeLabels = new Map(suggestTropes(catalogue, []).map(({ id, label }) => [id, label]));
  const wizard = byId("bookmatch-wizard");
  const question = byId("bookmatch-question");
  const recap = byId("bookmatch-recap");
  const output = byId("books");
  const results = byId("recommendations-container");
  const back = byId("bookmatch-back");
  const next = byId("bookmatch-next");
  const exclude = byId("bookmatch-unread");
  const strict = byId("bookmatch-strict-pages");
  const relax = byId("bookmatch-relax-pages");
  let { answers, finished } = readState();
  answers.tropes = answers.tropes.filter((id) => tropeLabels.has(id));
  let stepIndex = 0;
  let editing = false;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ answers, finished })); } catch { /* Continue for this visit. */ }
  }

  function invalidate() {
    finished = false;
    output.hidden = true;
    save();
  }

  function labelFor(step, key) {
    return step.options?.[key] ?? tropeLabels.get(key) ?? key;
  }

  function displayAnswer(step) {
    const value = answers[step.key];
    if (!value.length) return "Не принципово";
    return (Array.isArray(value) ? value : [value]).map((key) => labelFor(step, key)).join(", ");
  }

  function option(step, id, text) {
    const label = element("label", undefined, "bookmatch-option");
    const input = element("input");
    input.type = step.multiple ? "checkbox" : "radio";
    input.name = `bookmatch-${step.key}`;
    input.value = id;
    input.checked = step.multiple ? answers[step.key].includes(id) : answers[step.key] === id;
    input.addEventListener("change", () => {
      if (step.multiple) {
        const selected = answers[step.key];
        answers[step.key] = input.checked ? [...selected, id] : selected.filter((key) => key !== id);
      } else {
        answers[step.key] = id;
      }
      invalidate();
    });
    label.append(input, element("span", text));
    return label;
  }

  function tropeOptions(step, fieldset, options) {
    const label = element("label", "Пошук сюжетних мотивів", "bookmatch-search");
    const search = element("input");
    search.type = "search";
    search.placeholder = "Наприклад, дружба";
    label.append(search);
    const note = element("p", "", "bookmatch-muted");
    note.setAttribute("role", "status");
    const more = element("button", "Показати ще", "bookmatch-text-action");
    more.type = "button";
    const ranked = suggestTropes(catalogue, answers.genres);
    let limit = 8;
    function update() {
      const query = normalizeTag(search.value);
      const hits = ranked.filter(({ id }) => id.includes(query));
      const shown = hits.slice(0, limit);
      if (!query) {
        const ids = new Set(shown.map(({ id }) => id));
        shown.push(...ranked.filter(({ id }) => answers.tropes.includes(id) && !ids.has(id)));
      }
      options.replaceChildren(...shown.map(({ id, label: text }) => option(step, id, text)));
      more.hidden = hits.length <= limit;
      note.textContent = query ? (hits.length ? `Знайдено мотивів: ${hits.length}` : "За цим запитом мотивів немає.")
        : answers.genres.length ? "Спочатку показано найпоширеніші мотиви в обраних жанрах." : "Спочатку показано найпоширеніші мотиви каталогу.";
    }
    search.addEventListener("input", () => { limit = 8; update(); });
    more.addEventListener("click", () => {
      const previousLimit = limit;
      limit += 8;
      update();
      options.querySelectorAll("input")[previousLimit]?.focus();
    });
    fieldset.append(label, note, options, more);
    update();
  }

  function showQuestion(index, moveFocus = true) {
    stepIndex = index;
    const step = STEPS[index];
    wizard.hidden = false;
    recap.hidden = true;
    byId("bookmatch-step-label").textContent = `Питання ${index + 1} з ${STEPS.length}`;
    byId("bookmatch-progress").value = index + 1;
    back.disabled = !editing && index === 0;
    back.textContent = editing ? "До відповідей" : "Назад";
    next.textContent = editing ? "Зберегти відповідь" : index === STEPS.length - 1 ? "Переглянути відповіді" : "Далі";
    const field = element("fieldset", undefined, "bookmatch-field");
    const title = element("legend", undefined, "bookmatch-question-title");
    const icon = element("span", step.icon, "bookmatch-icon");
    icon.setAttribute("aria-hidden", "true");
    title.append(icon, document.createTextNode(step.question));
    title.tabIndex = -1;
    field.append(title);
    if (step.multiple) field.append(element("p", "Можна вибрати кілька варіантів.", "bookmatch-muted"));
    const options = element("div", undefined, "bookmatch-options");
    if (step.key === "tropes") tropeOptions(step, field, options);
    else {
      options.append(...Object.entries(step.options).map(([id, text]) => option(step, id, text)));
      field.append(options);
    }
    question.replaceChildren(field);
    if (moveFocus) title.focus();
  }

  function showRecap(moveFocus = true) {
    editing = false;
    wizard.hidden = true;
    recap.hidden = false;
    const summary = byId("bookmatch-answers");
    summary.replaceChildren(...STEPS.map((step, index) => {
      const row = element("div");
      const value = element("dd", displayAnswer(step));
      const edit = element("button", "Змінити", "bookmatch-text-action");
      edit.type = "button";
      edit.setAttribute("aria-label", `Змінити відповідь: ${step.label}`);
      edit.addEventListener("click", () => { editing = true; showQuestion(index); });
      value.append(edit);
      row.append(element("dt", step.label), value);
      return row;
    }));
    exclude.checked = answers.excludeRead;
    strict.disabled = !answers.pages;
    strict.checked = answers.strictPages;
    if (moveFocus) byId("bookmatch-recap-title").focus();
  }

  function explanation(match, values) {
    const labels = new Map(STEPS.map((step) => [step.key, step]));
    const matches = [];
    const differences = [];
    const missing = [];
    for (const criterion of match.criteria) {
      const { key, value, matched, missed } = criterion;
      const step = labels.get(key);
      if (value === null) missing.push(step.label);
      else if (matched) {
        if (matched.length) matches.push([step.label, matched.map((id) => labelFor(step, id)).join(", ")]);
        if (missed.length) differences.push(`${step.label} · У каталозі для цієї книги не вказано «${missed.map((id) => labelFor(step, id)).join("», «")}».`);
      } else if (value === 1) matches.push([step.label, values[key]]);
      else differences.push(`${step.label} · Твій вибір — «${displayAnswer(step)}». У цієї книги — ${values[key].replace(/\.$/, "")}.`);
    }
    const block = element("div", undefined, "bookmatch-explanation");
    const list = element("ul", undefined, "bookmatch-match-list");
    for (const [label, text] of matches) {
      const row = element("li");
      const icon = element("span", "✓", "bookmatch-match-icon");
      icon.setAttribute("aria-hidden", "true");
      row.append(icon, element("strong", label), element("span", text));
      list.append(row);
    }
    block.append(element("p", "Що збіглося", "bookmatch-explanation-title"), list);
    const caveats = element("div", undefined, "bookmatch-caveats");
    const notes = element("ul");
    if (missing.length) differences.push(`У каталозі бракує даних: ${missing.join(", ").toLocaleLowerCase("uk-UA")}.`);
    for (const text of differences) notes.append(element("li", text));
    caveats.append(element("p", "Що варто врахувати", "bookmatch-explanation-title"),
      differences.length ? notes : element("p", "Усі вибрані вподобання збіглися за даними каталогу."));
    block.append(caveats);
    return block;
  }

  function card(match, index) {
    const { book, score } = match;
    const values = facts(book);
    const item = element("li", undefined, "bookmatch-result");
    const cover = element("img");
    cover.alt = "";
    cover.width = 144;
    cover.height = 216;
    cover.decoding = "async";
    cover.src = book.cover;
    cover.dataset.coverId = book.id;
    const main = element("div", undefined, "bookmatch-result-main");
    const label = element("p", index === 0 ? "Головна рекомендація" : "Альтернатива", "bookmatch-result-label");
    const scoreText = element("div", undefined, "bookmatch-score");
    const rating = score === 1 ? "Повний збіг" : score >= 0.85 ? "Дуже близько до твого вибору"
      : score >= 0.65 ? "Хороший збіг" : "Частково відповідає вподобанням";
    const gauge = element("meter");
    gauge.max = 1;
    gauge.value = score;
    gauge.setAttribute("aria-label", "Відповідність уподобанням");
    gauge.setAttribute("aria-valuetext", percent(score));
    scoreText.append(element("strong", percent(score)), element("span", rating), gauge);
    const meta = element("dl", undefined, "bookmatch-meta");
    for (const [key, name] of Object.entries({ genres: "Жанр", pace: "Темп", tension: "Напруга", pages: "Обсяг" })) {
      const row = element("div");
      row.append(element("dt", name), element("dd", values[key]));
      meta.append(row);
    }
    const links = element("div", undefined, "bookmatch-result-actions");
    const wish = element("button", "♡", "bookmatch-button bookmatch-wish");
    wish.type = "button";
    Object.assign(wish.dataset, { wishlistButton: "", bookId: book.id, glyph: "", title: book.title });
    const detail = element("a", "Деталі книги", "bookmatch-text-action");
    detail.href = book.detailHref;
    const similar = element("a", "Схожі в Книжковому всесвіті", "bookmatch-text-action");
    similar.href = `universe.html?book=${encodeURIComponent(book.id)}#selected-book`;
    links.append(wish, detail, similar);
    main.append(label, element("h3", book.title), element("p", book.author, "bookmatch-muted"), scoreText, meta, explanation(match, values), links);
    item.append(cover, main);
    return item;
  }

  function showResults(moveFocus = false) {
    const ranked = rankBooks(catalogue, answers, store.getProgress());
    const picks = ranked.matches.slice(0, 4);
    const status = byId("bookmatch-result-status");
    status.hidden = picks.length > 0;
    const offerRelax = !picks.length && answers.strictPages && ["pages", "relevance"].includes(ranked.reason);
    status.textContent = picks.length ? "" : offerRelax && ranked.reason === "relevance"
      ? "У межах вибраного обсягу немає достатньо близьких книг. Можна дозволити інший обсяг або змінити відповіді." : EMPTY[ranked.reason];
    relax.hidden = !offerRelax;
    results.replaceChildren(...picks.map(card));
    output.hidden = false;
    store.syncButtons();
    if (moveFocus) byId("books-title").focus();
  }

  function advance() {
    if (editing || stepIndex === STEPS.length - 1) showRecap();
    else showQuestion(stepIndex + 1);
  }

  next.addEventListener("click", advance);
  byId("bookmatch-skip").addEventListener("click", () => {
    const step = STEPS[stepIndex];
    answers[step.key] = step.multiple ? [] : "";
    if (step.key === "pages") answers.strictPages = false;
    invalidate();
    advance();
  });
  back.addEventListener("click", () => editing ? showRecap() : showQuestion(stepIndex - 1));
  byId("bookmatch-review").addEventListener("click", () => showRecap());
  byId("bookmatch-edit").addEventListener("click", (event) => {
    event.preventDefault();
    showRecap();
  });
  byId("bookmatch-reset").addEventListener("click", () => {
    answers = normalizeAnswers();
    finished = false;
    output.hidden = true;
    try { localStorage.removeItem(KEY); } catch { /* Continue for this visit. */ }
    showQuestion(0);
  });
  exclude.addEventListener("change", () => { answers.excludeRead = exclude.checked; invalidate(); });
  strict.addEventListener("change", () => { answers.strictPages = strict.checked; invalidate(); });
  relax.addEventListener("click", () => {
    answers.strictPages = false;
    strict.checked = false;
    save();
    showResults(true);
  });
  byId("bookmatch-submit").addEventListener("click", () => {
    finished = true;
    save();
    showResults(true);
  });
  window.addEventListener("bookdrop:covers-change", () => {
    for (const image of results.querySelectorAll("[data-cover-id]")) {
      const book = store.bookById(image.dataset.coverId);
      if (book) image.src = book.cover;
    }
  });
  window.addEventListener("bookdrop:progress-change", () => {
    if (!output.hidden && answers.excludeRead) showResults();
  });

  byId("bookmatch-unavailable").hidden = true;
  if (finished) showRecap(false);
  else showQuestion(0, false);
  if (finished || location.hash === "#books") showResults();
}

if (window.BookDrop?.books.length) start(window.BookDrop);
else byId("bookmatch-unavailable").textContent = "Каталог недоступний. Спробуй перезавантажити сторінку.";
