(() => {
  "use strict";

  const store = window.BookDrop;
  const status = document.getElementById("blind-status");
  const choices = document.getElementById("blind-choices");
  const result = document.getElementById("blind-reveal");
  const storageKey = "bookdrop-blind-date";
  const moods = new Map([
    ["dark", "Темний"], ["mysterious", "Загадковий"], ["emotional", "Емоційний"],
    ["melancholic", "Меланхолійний"], ["drive", "Динамічний"], ["intellectual", "Інтелектуальний"],
    ["cozy", "Затишний"], ["romantic", "Романтичний"], ["adventurous", "Пригодницький"],
    ["funny", "Гумористичний"], ["uplifting", "Надихаючий"],
  ]);
  const eligible = store?.books.filter((book) => book.title && book.author && (book.coverPhoto || book.cover)) ?? [];
  const books = new Map(eligible.map((book) => [String(book.id), book]));
  if (!books.size) {
    status.textContent = "Сьогодні загадкових книг немає.";
    return;
  }

  function localDay() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function hash(text) {
    let value = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      value = Math.imul(value ^ text.charCodeAt(index), 16777619);
    }
    return value >>> 0;
  }

  function readSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (Array.isArray(saved?.offered) && Array.isArray(saved?.round)) {
        const offered = new Set(saved.offered.filter((id) => books.has(id)));
        const round = [...new Set(saved.round.filter((id) => offered.has(id)))].slice(0, 3);
        return { day: saved.day, offered, round, opened: round.includes(saved.opened) ? saved.opened : null };
      }
    } catch {
      // The current interaction still works if browser storage is unavailable.
    }
    return { day: "", offered: new Set(), round: [], opened: null };
  }

  const session = readSession();

  function saveSession() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ ...session, offered: [...session.offered] }));
    } catch {
      // Continue with the current in-memory round.
    }
  }

  function deal(day) {
    let seed = hash(day);
    const order = [...books.keys()].sort();
    for (let index = order.length - 1; index > 0; index -= 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const next = Math.floor((seed / 2 ** 32) * (index + 1));
      [order[index], order[next]] = [order[next], order[index]];
    }
    let remaining = order.filter((id) => !session.offered.has(id));
    if (!remaining.length) {
      const previous = new Set(session.round);
      remaining = [...order.filter((id) => !previous.has(id)), ...order.filter((id) => previous.has(id))];
      session.offered.clear();
    }
    session.day = day;
    session.round = remaining.slice(0, 3);
    session.opened = null;
    for (const id of session.round) session.offered.add(id);
    saveSession();
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function describeHints(book, box) {
    const tone = (Array.isArray(book.moods) ? book.moods : []).flatMap((mood) =>
      moods.has(mood) ? [moods.get(mood).toLocaleLowerCase("uk-UA")] : []).slice(0, 2);
    const motif = Array.isArray(book.tropes) && book.tropes[0];
    const hook = [tone.length ? `На тебе чекає ${tone.join(" і ")} настрій.` : "",
      motif ? `Один із мотивів — «${motif}».` : ""].filter(Boolean).join(" ");
    const tension = Number.isFinite(book.tension) && book.tension >= 1 && book.tension <= 10
      ? book.tension <= 3 ? "Напруга невисока."
        : book.tension <= 6 ? "Напруга помірна."
          : book.tension <= 8 ? "Напруга відчутна." : "Напруга майже на межі."
      : "";
    const pageForms = { one: "сторінка", few: "сторінки", many: "сторінок", other: "сторінки" };
    const length = Number.isFinite(book.pages) && book.pages > 0
      ? `У книжці ${book.pages} ${pageForms[new Intl.PluralRules("uk").select(book.pages)]}.` : "";
    if (hook) box.append(element("span", hook));
    if (tension || length) box.append(element("span", [tension, length].filter(Boolean).join(" ")));
  }

  function seal(index) {
    const emblem = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const shape = document.createElementNS(emblem.namespaceURI, "path");
    const marks = ["M12 2Q13 10 22 12Q13 14 12 22Q10 14 2 12Q10 10 12 2Z",
      "M4 20C4 7 15 4 20 4c0 8-5 14-13 14m-3 2L17 7", "M16 3a9 9 0 1 0 5 13 8 8 0 0 1-5-13Z"];
    emblem.setAttribute("viewBox", "0 0 24 24");
    shape.setAttribute("d", marks[index]);
    emblem.append(shape);
    const badge = element("span", "", "blind-seal");
    badge.setAttribute("aria-hidden", "true");
    badge.append(emblem);
    return badge;
  }

  function showChoices(moveFocus = false) {
    result.hidden = true;
    result.replaceChildren();
    choices.replaceChildren();
    session.round.forEach((id, index) => {
      const book = books.get(id);
      const item = element("li");
      item.dataset.wrap = index;
      const button = element("button", "", "blind-cover");
      button.type = "button";
      button.setAttribute("aria-label", `Відкрити книгу ${index + 1} · ${book.genre || "Загадкова книга"}`);
      button.setAttribute("aria-controls", result.id);
      const hints = element("span", "", "blind-cover-hints");
      hints.id = `blind-hints-${index + 1}`;
      describeHints(book, hints);
      button.setAttribute("aria-describedby", hints.id);
      const label = element("span", "", "blind-label");
      label.append(element("span", book.genre || "Загадкова книга", "blind-cover-genre"), hints);
      button.append(seal(index), label, element("span", "Розпакувати книгу", "blind-cover-action"));
      button.addEventListener("click", () => {
        session.opened = id;
        saveSession();
        showReveal(book, true);
      });
      item.append(button);
      choices.append(item);
    });
    status.textContent = "Обери книгу за підказками.";
    choices.hidden = false;
    if (moveFocus) choices.querySelector("button")?.focus();
  }

  function link(text, href) {
    const anchor = element("a", text);
    anchor.href = href;
    return anchor;
  }

  function syncWishlist() {
    const button = result.querySelector("[data-wishlist-button]");
    if (!button) return;
    const saved = store.isInWishlist(button.dataset.bookId);
    button.setAttribute("aria-pressed", String(saved));
    button.textContent = saved ? "♥ У вішлисті" : "♡ У вішлист";
  }

  function showReveal(book, moveFocus = false) {
    const cover = element("img");
    cover.alt = "";
    cover.width = 176;
    cover.height = 264;
    cover.decoding = "async";
    cover.src = book.coverPhoto || book.cover;
    cover.dataset.coverId = book.id;
    const wrapping = element("div", "", "blind-open");
    wrapping.dataset.wrap = session.round.indexOf(String(book.id));
    wrapping.classList.toggle("is-unwrapping", moveFocus);
    wrapping.append(cover);

    const text = element("div");
    const title = element("h3", book.title);
    title.id = "blind-book-title";
    title.tabIndex = -1;
    text.append(title, element("p", book.author));
    if (book.description) text.append(element("p", book.description));

    const actions = element("div", "", "blind-reveal-actions");
    const wishlist = element("button");
    wishlist.type = "button";
    wishlist.dataset.bookId = book.id;
    wishlist.dataset.wishlistButton = "";
    const next = element("button", "Спробувати іншу", "blind-next");
    next.type = "button";
    next.addEventListener("click", () => {
      deal(localDay());
      showChoices(true);
    });
    actions.append(wishlist, link("Деталі книги", book.detailHref),
      link("Схожі книги в Книжковому всесвіті", `universe.html?book=${encodeURIComponent(book.id)}#selected-book`), next);

    choices.hidden = true;
    choices.replaceChildren();
    status.textContent = "";
    result.replaceChildren(wrapping, text, actions);
    result.hidden = false;
    syncWishlist();
    if (moveFocus) title.focus();
  }

  function restore() {
    const day = localDay();
    if (session.day !== day || !session.round.length) deal(day);
    if (session.opened) showReveal(books.get(session.opened));
    else showChoices();
  }

  window.addEventListener("bookdrop:wishlist-change", syncWishlist);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && session.day !== localDay()) restore();
  });
  restore();
})();
