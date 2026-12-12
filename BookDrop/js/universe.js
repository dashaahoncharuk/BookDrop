import { axisValues, buildGraph, compareBooks, FEATURES, MIN_COVERAGE, normalizeTag, prepareBook, qualifies } from "./book-similarity.mjs";
import { createMap } from "./universe-map.mjs";
import { createBookPicker } from "./book-picker.mjs";
import { mapView, nearestBooks, searchBooks } from "./universe-navigation.mjs";

const CATEGORIES = {
  thriller: "Трилер і детектив", novel: "Проза й романи", scifi: "Фантастика",
  fantasy: "Фентезі", horror: "Горор", other: "Інші жанри",
};
const MOODS = {
  dark: "Темний", mysterious: "Загадковий", emotional: "Емоційний", melancholic: "Меланхолійний",
  drive: "Динамічний", intellectual: "Інтелектуальний", cozy: "Затишний", romantic: "Романтичний",
  adventurous: "Пригодницький", funny: "Гумористичний", uplifting: "Надихаючий",
};
const PACE = { fast: "Швидкий", medium: "Помірний", slow: "Повільний" };
const MISSING = "Немає даних";
const locale = new Intl.Collator("uk");
const number = new Intl.NumberFormat("uk", { maximumFractionDigits: 1 });
const byId = (id) => document.getElementById(id);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function valuesFor(book, profile, key) {
  switch (key) {
    case "genres": return book.genre || book.genres?.join(", ") || CATEGORIES[book.category] || MISSING;
    case "moods": return [...profile.moods].map((value) => MOODS[value] || value).join(", ") || MISSING;
    case "tropes": return book.tropes?.join(", ") || MISSING;
    case "tension": return profile.tension === null ? MISSING : `${book.tension}/10`;
    case "pace": return PACE[book.pace] || MISSING;
    case "pages": return profile.pages === null ? MISSING : `${number.format(profile.pages)} стор.`;
  }
}

function tagName(value, key, book) {
  if (key === "moods") return MOODS[value] || value;
  if (key === "genres") {
    const genre = [...(book.genre?.split("/") ?? []), ...(book.genres ?? [])]
      .find((label) => normalizeTag(label) === value);
    return genre?.trim() || CATEGORIES[value] || value;
  }
  return book.tropes?.find((tag) => normalizeTag(tag) === value) || value;
}

function percent(score) {
  return score === null ? "—" : `${number.format(score)}%`;
}

function explanation(match, left, limit = Infinity) {
  const reasons = match.components.filter(({ shared }) => shared.length)
    .map(({ key, label, shared }) => `${label} — ${shared.map((value) => tagName(value, key, left)).join(", ")}`);
  if (reasons.length) return reasons.slice(0, limit).join(" · ");
  const numeric = match.components.filter(({ set, similarity }) => !set && similarity >= 0.75)
    .map(({ label }) => label.toLocaleLowerCase("uk-UA"));
  return numeric.length ? `Близькі показники — ${numeric.join(", ")}.` : "Спільних тегів і близьких числових показників немає.";
}

function bookHeading(book, heading, slot = "") {
  const wrapper = element("div", undefined, "universe-book");
  const image = element("img");
  image.alt = "";
  image.width = 80;
  image.height = 120;
  image.decoding = "async";
  image.dataset.coverId = book.id;
  image.src = book.cover;
  const text = element("div");
  if (slot) text.append(element("p", slot));
  text.append(element(heading, book.title), element("p", book.author));
  wrapper.append(image, text);
  return wrapper;
}

function drawRadar(canvas, profiles, ceiling) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const style = getComputedStyle(canvas);
  const color = (key) => style.getPropertyValue(`--universe-${key}`).trim();
  const radius = Math.min(width * 0.31, height * 0.36);
  const point = (axis, scale) => {
    const angle = axis * Math.PI * 2 / 3 - Math.PI / 2;
    return [width / 2 + Math.cos(angle) * radius * scale, height * 0.53 + Math.sin(angle) * radius * scale];
  };

  function polygon(values) {
    context.beginPath();
    values.forEach((value, axis) => {
      const xy = point(axis, value);
      if (axis === 0) context.moveTo(...xy);
      else context.lineTo(...xy);
    });
    context.closePath();
  }

  context.strokeStyle = color("orbit");
  for (const level of [0.25, 0.5, 0.75, 1]) {
    polygon([level, level, level]);
    context.stroke();
  }
  context.font = "600 12px Inter, system-ui, sans-serif";
  context.textAlign = "center";
  context.fillStyle = color("label");
  ["Напруга", "Темп", "Обсяг"].forEach((label, axis) => {
    context.beginPath();
    context.moveTo(...point(axis, 0));
    context.lineTo(...point(axis, 1));
    context.stroke();
    const [x, y] = point(axis, 1.18);
    context.fillText(label, x, y + (axis === 0 ? 0 : 10));
  });

  profiles.forEach((profile, index) => {
    const values = axisValues(profile, ceiling);
    context.strokeStyle = context.fillStyle = color(index ? "b" : "a");
    context.lineWidth = 2;
    if (values.every((value) => value !== null)) {
      polygon(values);
      context.globalAlpha = 0.13;
      context.fill();
      context.globalAlpha = 1;
      context.setLineDash(index ? [5, 4] : []);
      context.stroke();
      context.setLineDash([]);
    }
    values.forEach((value, axis) => {
      if (value === null) return;
      context.beginPath();
      context.arc(...point(axis, value), index ? 2.5 : 4, 0, Math.PI * 2);
      context.fill();
    });
  });
}

function startUniverse(store) {
  const { books } = store;
  const linkedId = new URLSearchParams(window.location.search).get("book");
  const linkedIndex = books.findIndex((book) => String(book.id) === linkedId);
  const profiles = books.map(prepareBook);
  const titles = books.map(({ title }) => normalizeTag(title));
  const searchable = books.map(({ title, author }) => normalizeTag(`${title} ${author}`));
  const order = books.map((_, index) => index).sort((a, b) => locale.compare(books[a].title, books[b].title));
  const ceiling = profiles.reduce((max, profile) => Math.max(max, profile.pages ?? 0), 1);
  const genre = byId("map-genre");
  const mood = byId("map-mood");
  const tension = byId("map-tension");
  const search = byId("map-search");
  const results = byId("map-results");
  const details = byId("map-detail");
  const slots = ["dna-first", "dna-second"].map((id) => createBookPicker(byId(id), books, order, searchable, renderDNA));
  const status = byId("dna-status");
  const output = byId("dna-output");
  let filtered = order;
  let filteredSet = new Set(filtered);
  let searchResult = searchBooks("", filtered, titles, searchable);
  let mode = "all";
  let current = null;
  let graph = null;
  let view = mapView(graph, filtered, current, mode);
  let redrawRadar = () => {};
  const radarResize = new ResizeObserver(() => redrawRadar());
  const map = createMap(byId("map-canvas"), books, CATEGORIES, selectBook, byId("map-tooltip"), percent);

  function addOptions(select, indices) {
    select.append(...indices.map((index) => new Option(`${books[index].title} — ${books[index].author}`, index)));
  }

  function renderGraph(center = false) {
    view = mapView(graph, filtered, current, mode);
    const neighbors = view.direct.map(({ index }) => index);
    map.update(view.indices, view.edges, current, neighbors);
    if (current !== null && center) map.center(current, neighbors, mode === "related" && neighbors.length ? 2.4 : 1);
    byId("map-count").textContent = `${view.indices.length} з ${books.length} книг · ${graph ? `${view.edges.length} зв’язків` : "обчислюємо зв’язки…"}`;
    byId("map-mode-all").setAttribute("aria-pressed", String(mode === "all"));
    const relatedMode = byId("map-mode-related");
    relatedMode.setAttribute("aria-pressed", String(mode === "related"));
    relatedMode.disabled = current === null;
    byId("map-empty").hidden = view.indices.length > 0;

    const searching = Boolean(search.value.trim());
    const options = searching ? searchResult.matches : view.indices;
    byId("map-list-caption").textContent = searching ? "Результати пошуку" : "Книги на карті";
    const searchStatus = byId("map-search-status");
    searchStatus.textContent = !searching ? "" : !options.length ? "За цим запитом серед книг, що відповідають фільтрам, збігів немає."
      : current !== null && searchResult.automatic === current ? `На карті виділено «${books[current].title}».`
        : `Результатів пошуку: ${options.length}. Обери книгу зі списку або натисни Enter для першого збігу.`;
    results.options.length = 1;
    addOptions(results, options);
    results.disabled = !options.length;
    results.value = options.includes(current) ? current : "";
  }

  function renderRelated(section) {
    const heading = element("h4", "Зв’язки на карті");
    section.replaceChildren(heading);
    if (!graph) {
      section.append(element("p", "Обчислюємо зв’язки…", "universe-muted"));
      return;
    }
    const present = view.direct.length ? view.direct : nearestBooks(profiles, filtered, current);
    if (!view.direct.length && present.length) {
      heading.textContent = "Найближчі за Book DNA";
      section.append(element("p", "Серед книг за цими фільтрами прямих зв’язків немає. Ці рекомендації можна відкрити на карті.", "universe-muted"));
    }
    if (!present.length) {
      section.append(element("p", "За цими фільтрами схожих книг не знайдено.", "universe-muted"));
      return;
    }
    const list = element("ul");
    for (const { index, score } of present) {
      const match = compareBooks(profiles[current], profiles[index]);
      const item = element("li");
      const button = element("button", `${books[index].title} · ${percent(score)}`);
      button.type = "button";
      button.addEventListener("click", () => {
        selectBook(index);
        details.querySelector("h4").focus();
      });
      item.append(button, element("p", explanation(match, books[current], 3), "universe-muted"));
      list.append(item);
    }
    section.append(list);
  }

  function updateWishlist() {
    const button = details.querySelector("[data-wishlist-button]");
    if (!button) return;
    const saved = store.isInWishlist(button.dataset.bookId);
    button.setAttribute("aria-pressed", String(saved));
    button.textContent = saved ? "♥ У вішлисті" : "♡ У вішлист";
  }

  function renderDetail() {
    details.replaceChildren();
    if (current === null) {
      details.append(element("p", "Обери вершину або книгу зі списку, щоб прочитати опис і побачити пов’язані книги.", "universe-muted"));
      return;
    }
    const book = books[current];
    const heading = bookHeading(book, "h4");
    heading.querySelector("h4").tabIndex = -1;
    const facts = element("dl", undefined, "universe-facts");
    for (const { key, label } of FEATURES) {
      const row = element("div");
      row.append(element("dt", label), element("dd", valuesFor(book, profiles[current], key)));
      facts.append(row);
    }
    const actions = element("div", undefined, "universe-detail-actions");
    const wishlist = element("button", undefined, "universe-button");
    wishlist.type = "button";
    wishlist.dataset.wishlistButton = "";
    wishlist.dataset.bookId = book.id;
    actions.append(wishlist);
    slots.forEach((slot, index) => {
      const letter = index === 0 ? "A" : "B";
      const button = element("button", `До DNA ${letter}`, "universe-button");
      button.type = "button";
      button.setAttribute("aria-label", `Додати до Book DNA як Книгу ${letter}`);
      button.addEventListener("click", () => {
        slot.set(current);
        byId("map-selection").textContent = `${book.title} додано як Книгу ${letter} у Book DNA.`;
      });
      actions.append(button);
    });
    const link = element("a", "Сторінка книги", "universe-button");
    link.href = book.detailHref;
    actions.append(link);
    const related = element("div", undefined, "universe-related");
    details.append(heading, element("p", book.description || "Опису немає.", "universe-description"), facts, actions, related);
    updateWishlist();
    renderRelated(related);
  }

  function selectBook(index, { center = true, preserveSearch = false } = {}) {
    current = filteredSet.has(index) ? index : null;
    if (current === null) mode = "all";
    if (current !== null && !preserveSearch && !searchResult.matches.includes(current)) {
      search.value = "";
      searchResult = searchBooks("", filtered, titles, searchable);
    }
    renderGraph(center);
    renderDetail();
    byId("map-selection").textContent = current === null ? "Вибір книги скинуто." : `Вибрано книгу «${books[current].title}».`;
  }

  function applySearch() {
    searchResult = searchBooks(search.value, filtered, titles, searchable);
    if (searchResult.automatic !== null) selectBook(searchResult.automatic, { preserveSearch: true });
    else renderGraph();
  }

  function filterMap() {
    const level = Number(tension.value);
    filtered = order.filter((index) => {
      const book = books[index];
      const profile = profiles[index];
      const genreMatch = !genre.value || (genre.value.startsWith("group:")
        ? book.category === genre.value.slice(6) : profile.genres.has(genre.value.slice(4)));
      const tensionMatch = !tension.value || (tension.value === "unknown" ? profile.tension === null
        : profile.tension !== null && book.tension >= level && book.tension < (level === 7 ? 11 : level + 3));
      return genreMatch && (!mood.value || profile.moods.has(mood.value)) && tensionMatch;
    });
    filteredSet = new Set(filtered);
    searchResult = searchBooks(search.value, filtered, titles, searchable);
    const next = searchResult.automatic ?? (filtered.length === 1 ? filtered[0] : current);
    selectBook(next, { center: next !== current, preserveSearch: true });
  }

  function renderComparison(a, b, match, radar) {
    const grid = element("div", undefined, "universe-dna-grid");
    const figure = element("figure", undefined, "universe-radar");
    radar.setAttribute("aria-hidden", "true");
    const legend = element("ul", undefined, "universe-radar-legend");
    for (const [slot, book, line] of [["A", books[a], "суцільна"], ["B", books[b], "пунктир"]]) {
      const item = element("li", `${slot} · ${book.title} (${line})`);
      item.dataset.series = slot;
      legend.append(item);
    }
    figure.append(element("h3", "Профіль читання"), legend, radar,
      element("figcaption", `Обсяг на шкалі від 0 до ${number.format(ceiling)} стор. За неповних даних показано лише наявні точки.`));
    const table = element("table", undefined, "universe-comparison");
    table.append(element("caption", "Спільне й відмінне"));
    const head = table.createTHead().insertRow();
    for (const label of ["Ознака", "Книга A", "Книга B", "Збіг"]) {
      const cell = element("th", label);
      cell.scope = "col";
      head.append(cell);
    }
    const body = table.createTBody();
    for (const { key, label, similarity, shared } of match.components) {
      const row = body.insertRow();
      const name = element("th", label);
      name.scope = "row";
      row.append(name);
      row.insertCell().textContent = valuesFor(books[a], profiles[a], key);
      row.insertCell().textContent = valuesFor(books[b], profiles[b], key);
      const score = row.insertCell();
      score.textContent = similarity === null ? MISSING : percent(similarity * 100);
      score.dataset.match = similarity === 1 ? "same" : similarity === null ? "missing" : "different";
      if (shared.length) score.append(element("small", shared.map((value) => tagName(value, key, books[a])).join(", ")));
    }
    grid.append(figure, table);
    return grid;
  }

  function recommendations(a, b) {
    const matches = [];
    for (const index of order) {
      if (index === a || index === b) continue;
      const first = compareBooks(profiles[a], profiles[index], false);
      const second = compareBooks(profiles[b], profiles[index], false);
      if (!qualifies(first) && !qualifies(second)) continue;
      const scoreA = first.coverage >= MIN_COVERAGE ? first.score : null;
      const scoreB = second.coverage >= MIN_COVERAGE ? second.score : null;
      matches.push({ index, first: scoreA, second: scoreB, rank: ((scoreA ?? 0) + (scoreB ?? 0)) / 2 });
    }
    matches.sort((left, right) => right.rank - left.rank);
    const section = element("div", undefined, "universe-related");
    section.append(element("h3", "Що ще почитати"));
    if (!matches.length) {
      section.append(element("p", "Для цієї пари немає рекомендацій із достатньою схожістю й покриттям.", "universe-muted"));
      return section;
    }
    const list = element("ul");
    for (const { index, first, second } of matches.slice(0, 4)) {
      const item = element("li");
      const button = element("button", `${books[index].title} — ${books[index].author}`);
      button.type = "button";
      button.addEventListener("click", () => {
        slots[1].set(index);
        slots[1].focus();
      });
      const base = (first ?? 0) >= (second ?? 0) ? a : b;
      const match = compareBooks(profiles[base], profiles[index]);
      item.append(button, element("p", `З книгою A ${percent(first)} · з книгою B ${percent(second)}. ${explanation(match, books[base], 2)}`, "universe-muted"));
      list.append(item);
    }
    section.append(list);
    return section;
  }

  function renderDNA() {
    radarResize.disconnect();
    redrawRadar = () => {};
    output.replaceChildren();
    if (slots.some(({ value }) => value === null)) {
      output.hidden = true;
      status.classList.remove("sr-only");
      status.textContent = "Знайди дві книги за назвою чи автором або додай їх із карти.";
      return;
    }
    const [a, b] = slots.map(({ value }) => value);
    const match = compareBooks(profiles[a], profiles[b]);
    status.textContent = match.score === null ? "Недостатньо спільних даних для оцінки." : `Загальна схожість ${percent(match.score)} · покриття даних ${percent(match.coverage * 100)}.`;
    status.classList.add("sr-only");
    const score = element("div", undefined, "universe-score-panel");
    const scoreText = element("strong", percent(match.score), "universe-score");
    scoreText.setAttribute("aria-hidden", "true");
    const scoreInfo = element("div", undefined, "universe-score-info");
    scoreInfo.append(element("h3", "Схожість книг"), element("p", match.score === null
      ? "Недостатньо спільних даних для оцінки." : `Порівняно ${percent(match.coverage * 100)} зважених характеристик.`));
    if (match.score !== null) {
      const meter = element("meter");
      meter.max = 100;
      meter.value = match.score;
      meter.setAttribute("aria-label", "Схожість книг");
      scoreInfo.append(meter);
    }
    score.append(scoreText, scoreInfo);
    const summary = element("div", undefined, "universe-dna-insights");
    for (const [title, text] of [["Що спільного", a === b && match.score !== null ? "В обох полях вибрано ту саму книгу." : explanation(match, books[a])],
      ["Чим відрізняються", match.components.filter(({ similarity }) => similarity !== null && similarity < 1)
        .map(({ label }) => label).join(", ") || (match.score === null ? "Для порівняння бракує даних." : "У порівнюваних характеристиках відмінностей немає.")]]) {
      const block = element("div");
      block.append(element("h3", title), element("p", text));
      summary.append(block);
    }
    const covers = element("div", undefined, "universe-covers");
    covers.append(bookHeading(books[a], "h3", "Книга A"), bookHeading(books[b], "h3", "Книга B"));
    const radar = element("canvas");
    output.append(score, summary, covers, renderComparison(a, b, match, radar), recommendations(a, b));
    output.hidden = false;
    redrawRadar = () => drawRadar(radar, [profiles[a], profiles[b]], ceiling);
    radarResize.observe(radar);
    redrawRadar();
  }

  function connectGraph() {
    function apply(result) {
      graph = result;
      renderGraph();
      const related = details.querySelector(".universe-related");
      if (related) renderRelated(related);
    }
    const fallback = () => setTimeout(() => apply(buildGraph(profiles)), 0);
    try {
      const worker = new Worker(new URL("./universe-worker.mjs", import.meta.url), { type: "module" });
      worker.addEventListener("message", ({ data }) => {
        worker.terminate();
        apply(data);
      }, { once: true });
      worker.addEventListener("error", (event) => {
        event.preventDefault();
        worker.terminate();
        fallback();
      }, { once: true });
      worker.postMessage(profiles);
    } catch {
      fallback();
    }
  }

  const legend = byId("map-legend");
  const groups = element("optgroup");
  groups.label = "Жанрові групи";
  for (const [key, label] of Object.entries(CATEGORIES)) {
    groups.append(new Option(label, `group:${key}`));
    const item = element("li");
    const dot = element("span", undefined, "universe-dot");
    dot.style.setProperty("--dot", `var(--universe-${key})`);
    item.append(dot, label);
    legend.append(item);
  }
  const genres = new Map();
  for (const book of books) {
    for (const label of [...(book.genre?.split("/") ?? []), ...(book.genres ?? [])]) {
      const key = normalizeTag(label);
      if (key) genres.set(key, label.trim());
    }
  }
  const exact = element("optgroup");
  exact.label = "Жанри з каталогу";
  for (const [key, label] of [...genres].sort(([, a], [, b]) => locale.compare(a, b))) exact.append(new Option(label, `tag:${key}`));
  genre.append(groups, exact);
  const moods = new Set(profiles.flatMap((profile) => [...profile.moods]));
  for (const [key, label] of [...moods].map((key) => [key, MOODS[key] || key]).sort(([, a], [, b]) => locale.compare(a, b))) {
    mood.append(new Option(label, key));
  }
  const form = byId("map-filters");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (search.value.trim() && searchResult.matches.length) selectBook(searchResult.automatic ?? searchResult.matches[0], { preserveSearch: true });
  });
  search.addEventListener("input", applySearch);
  for (const field of [genre, mood, tension]) field.addEventListener("change", filterMap);
  form.addEventListener("reset", () => setTimeout(filterMap, 0));
  results.addEventListener("change", () => selectBook(results.value === "" ? null : Number(results.value), { preserveSearch: true }));
  byId("map-mode-all").addEventListener("click", () => { mode = "all"; map.reset(); renderGraph(); });
  byId("map-mode-related").addEventListener("click", () => { mode = "related"; renderGraph(true); });
  byId("map-overview").addEventListener("click", () => {
    search.value = "";
    searchResult = searchBooks("", filtered, titles, searchable);
    map.reset();
    selectBook(null);
  });
  byId("zoom-in").addEventListener("click", () => map.zoomBy(1.25));
  byId("zoom-out").addEventListener("click", () => map.zoomBy(0.8));
  byId("zoom-reset").addEventListener("click", map.reset);
  window.addEventListener("bookdrop:wishlist-change", ({ detail }) => {
    updateWishlist();
    if (!detail.saved) byId("map-selection").textContent = "Вішлист оновлено для цього відвідування. Браузер не зберіг зміни.";
  });
  function refreshCharts() {
    map.refreshColors();
    redrawRadar();
  }
  new MutationObserver(refreshCharts).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.fonts.addEventListener("loadingdone", refreshCharts);

  filterMap();
  if (books.length) selectBook(linkedIndex >= 0 ? linkedIndex : 0, { center: linkedIndex >= 0 });
  renderDNA();
  connectGraph();
}

if (window.BookDrop) startUniverse(window.BookDrop);
else byId("map-count").textContent = "Каталог недоступний. Перезавантаж сторінку.";
