/* BookDrop — js/store.js
   Спільне сховище (вішлист + прогрес читання) для всіх сторінок.
   Підключати ПІСЛЯ js/books.js і ПЕРЕД app.js / tracker.js. */
(() => {
  "use strict";

  const WISHLIST_KEY = "bookdrop-wishlist"; // масив id-рядків (той самий формат, що й раніше)
  const PROGRESS_KEY = "bookdrop-progress"; // { [bookId]: { readPages, totalPages } }

  // Якщо localStorage недоступний — працюємо з пам'яттю на час візиту
  const memory = { wishlist: [], progress: {} };


  /* ---------- Обкладинки ----------
     За замовчуванням показуємо звичайні книжкові обкладинки.
     Якщо в локальному каталозі їх немає, намагаємось підтягнути з відкритих книжкових API
     та кешуємо результат у localStorage. Стильні заглушки лишаються як резерв і доступні
     через перемикач у футері. */
  const COVERS_KEY = "bookdrop-covers"; // "photo" (за замовчуванням) | "styled"
  const COVER_CACHE_KEY = "bookdrop-cover-photo-cache-v1";
  let coverMode = "photo";
  try { coverMode = localStorage.getItem(COVERS_KEY) === "styled" ? "styled" : "photo"; } catch (error) { /* лишаємо фото */ }

  const COVER_HUES = { thriller: 205, novel: 340, scifi: 250, fantasy: 160, horror: 355, other: 35 };

  function hashString(text) {
    let h = 5381;
    for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
    return h;
  }

  function xmlEscape(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function wrapTitle(title, maxChars, maxLines) {
    const lines = [];
    let line = "";
    title.split(/\s+/).forEach((word) => {
      if (!line) { line = word; return; }
      if ((line + " " + word).length <= maxChars) { line += " " + word; } else { lines.push(line); line = word; }
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s.,;:!?-]*$/, "").slice(0, Math.max(maxChars - 1, 1)) + "…";
    }
    return lines;
  }

  function decoration(kind, accent) {
    const f = `fill="none" stroke="${accent}" stroke-opacity="0.16" stroke-width="2"`;
    switch (kind) {
      case 0: return [60, 120, 180, 240, 300].map((r) => `<circle cx="400" cy="0" r="${r}" ${f}/>`).join("");
      case 1: return Array.from({ length: 14 }, (_, i) => `<line x1="${-100 + i * 50}" y1="600" x2="${200 + i * 50}" y2="0" ${f}/>`).join("");
      case 2: return Array.from({ length: 7 }, (_, r) => Array.from({ length: 5 }, (_, c) => `<circle cx="${50 + c * 75}" cy="${40 + r * 28}" r="3" fill="${accent}" fill-opacity="0.22"/>`).join("")).join("");
      case 3: return [260, 190, 120].map((size, i) => `<rect x="${330 - size / 2}" y="${90 - size / 2}" width="${size}" height="${size}" transform="rotate(45 330 90)" ${f} opacity="${1 - i * 0.2}"/>`).join("");
      default: return Array.from({ length: 6 }, (_, i) => `<path d="M0 ${60 + i * 22} Q100 ${30 + i * 22} 200 ${60 + i * 22} T400 ${60 + i * 22}" ${f}/>`).join("");
    }
  }

  function createCover(book) {
    const h = hashString(String(book.id));
    const base = COVER_HUES[book.category] ?? COVER_HUES.other;
    const hue = (base + (h % 36) - 18 + 360) % 360;
    const sat = book.category === "other" ? 18 : 50;
    const c1 = `hsl(${hue} ${sat}% 13%)`;
    const c2 = `hsl(${(hue + 24) % 360} ${sat + 8}% 29%)`;
    const accent = `hsl(${hue} ${Math.min(sat + 30, 85)}% 80%)`;

    const title = String(book.title || "");
    const longestWord = Math.max(...title.split(/\s+/).map((w) => w.length), 1);
    const size = Math.min(
      title.length <= 14 ? 56 : title.length <= 24 ? 46 : title.length <= 38 ? 38 : 31,
      Math.floor(316 / (longestWord * 0.6)),
    );
    const maxChars = Math.floor(320 / (size * 0.54));
    const lines = wrapTitle(title, maxChars, 6);
    const lh = Math.round(size * 1.18);
    const startY = 300 - (lines.length * lh) / 2 + size * 0.8;
    const titleSvg = lines.map((l, i) => `<text x="40" y="${Math.round(startY + i * lh)}">${xmlEscape(l)}</text>`).join("");

    let author = String(book.author || "");
    if (author.length > 30) author = author.slice(0, 29) + "…";
    const genre = xmlEscape(String(book.genre || "").toUpperCase().slice(0, 28));

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600">`
      + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>`
      + `<rect width="400" height="600" fill="url(#g)"/>`
      + decoration(h % 5, accent)
      + `<rect x="14" y="14" width="372" height="572" rx="6" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="1.5"/>`
      + `<text x="40" y="70" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" letter-spacing="2.5" fill="${accent}">${genre}</text>`
      + `<rect x="40" y="86" width="44" height="3" fill="${accent}"/>`
      + `<g font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="${size}" fill="#FFFFFF">${titleSvg}</g>`
      + `<text x="40" y="540" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="600" fill="${accent}">${xmlEscape(author)}</text>`
      + `<text x="40" y="566" font-family="Arial, Helvetica, sans-serif" font-size="11" letter-spacing="1.5" fill="#FFFFFF" fill-opacity="0.45">BOOKDROP.</text>`
      + `</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/'/g, "%27")}`;
  }

  // Підміняємо cover у спільному масиві books, щоб app.js, matcher.js та інші теж бачили стильні обкладинки
  function applyCovers() {
  (Array.isArray(window.books) ? window.books : []).forEach((book) => {
    if (!Object.hasOwn(book, "coverPhoto")) book.coverPhoto = book.cover;
    book.cover = coverMode === "styled" || !book.coverPhoto ? createCover(book) : book.coverPhoto;
  });
}
applyCovers();

  const books = (Array.isArray(window.books) ? window.books : []).map((book) => ({
    ...book,
    alt: `Обкладинка книги «${book.title}»`,
    totalPages: book.pages || null,
    detailHref: `book-details.html?id=${encodeURIComponent(book.id)}`,
  }));
  const booksById = new Map(books.map((book) => [String(book.id), book]));
  const coverCache = readJSON(COVER_CACHE_KEY, {}) || {};
  const pendingCoverRequests = new Map();

  function normalizeSearchText(text) {
    return String(text || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/['’`ʼ]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  function searchTokens(text) {
    return normalizeSearchText(text).split(/\s+/).filter(Boolean);
  }

  function overlapRatio(needles, haystack) {
    if (!needles.length || !haystack.length) return 0;
    const hay = new Set(haystack);
    const matches = needles.filter((token) => hay.has(token)).length;
    return matches / needles.length;
  }

  function urlWithTimeout(url, options = {}, timeout = 7000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  async function fetchJson(url) {
    const response = await urlWithTimeout(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function extractGoogleImage(volumeInfo) {
    const links = volumeInfo?.imageLinks || {};
    const raw = links.large || links.medium || links.thumbnail || links.smallThumbnail || "";
    if (!raw) return "";
    return String(raw).replace(/^http:/, "https:").replace(/&edge=curl/gi, "").replace(/zoom=1/gi, "zoom=2");
  }

  function scoreGoogleCandidate(book, item) {
    const info = item?.volumeInfo || {};
    const titleScore = overlapRatio(searchTokens(book.title), searchTokens(info.title || ""));
    const authorScore = overlapRatio(searchTokens(book.author), searchTokens((info.authors || []).join(" ")));
    const imageBonus = extractGoogleImage(info) ? 0.15 : 0;
    const categoryBonus = String(info.printType || "").toLowerCase() === "book" ? 0.05 : 0;
    return titleScore * 0.65 + authorScore * 0.25 + imageBonus + categoryBonus;
  }

  async function resolveViaGoogle(book) {
    const queries = [
      `intitle:${book.title} inauthor:${book.author}`,
      `${book.title} ${book.author}`,
    ];
    let best = { score: 0, image: "" };
    for (const query of queries) {
      const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=5&printType=books`;
      const data = await fetchJson(url);
      for (const item of data.items || []) {
        const score = scoreGoogleCandidate(book, item);
        const image = extractGoogleImage(item.volumeInfo);
        if (image && score > best.score) best = { score, image };
      }
      if (best.score >= 0.78) break;
    }
    return best.score >= 0.45 ? best.image : "";
  }

  function scoreOpenLibraryCandidate(book, doc) {
    const titleScore = overlapRatio(searchTokens(book.title), searchTokens(doc?.title || ""));
    const authorScore = overlapRatio(searchTokens(book.author), searchTokens((doc?.author_name || []).join(" ")));
    const imageBonus = doc?.cover_i ? 0.15 : 0;
    return titleScore * 0.7 + authorScore * 0.3 + imageBonus;
  }

  async function resolveViaOpenLibrary(book) {
    const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(book.title)}&author=${encodeURIComponent(book.author)}&limit=5`;
    const data = await fetchJson(url);
    let best = { score: 0, image: "" };
    for (const doc of data.docs || []) {
      const score = scoreOpenLibraryCandidate(book, doc);
      const image = doc?.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "";
      if (image && score > best.score) best = { score, image };
    }
    return best.score >= 0.5 ? best.image : "";
  }

  function syncBookCover(bookId, photoUrl) {
    const original = (window.books || []).find((book) => String(book.id) === String(bookId));
    if (original) {
      original.coverPhoto = photoUrl;
      original.cover = coverMode === "styled" ? createCover(original) : photoUrl;
    }
    const copy = booksById.get(String(bookId));
    if (copy) {
      copy.coverPhoto = photoUrl;
      copy.cover = coverMode === "styled" ? createCover(copy) : photoUrl;
    }
  }

  function refreshCoverImages() {
    document.querySelectorAll("img[data-cover-id]").forEach((img) => {
      const book = booksById.get(String(img.dataset.coverId));
      if (book) img.src = book.cover;
    });
  }

  async function resolveCoverPhoto(book) {
    const bookId = String(book.id);
    if (pendingCoverRequests.has(bookId)) return pendingCoverRequests.get(bookId);
    const cached = coverCache[bookId];
    if (cached) {
      syncBookCover(bookId, cached);
      return cached;
    }
    if (cached === "") return "";

    const task = (async () => {
      let photoUrl = "";
      try { photoUrl = await resolveViaGoogle(book); } catch (error) { /* fallback нижче */ }
      if (!photoUrl) {
        try { photoUrl = await resolveViaOpenLibrary(book); } catch (error) { /* лишаємо заглушку */ }
      }
      coverCache[bookId] = photoUrl || "";
      writeJSON(COVER_CACHE_KEY, coverCache);
      if (photoUrl) {
        syncBookCover(bookId, photoUrl);
        refreshCoverImages();
        window.dispatchEvent(new CustomEvent("bookdrop:covers-change"));
      }
      pendingCoverRequests.delete(bookId);
      return photoUrl;
    })();

    pendingCoverRequests.set(bookId, task);
    return task;
  }

  function warmupMissingCovers() {
    if (coverMode !== "photo") return;
    const missing = books.filter((book) => !book.coverPhoto && book.title && book.author);
    let index = 0;
    const concurrency = 3;
    async function worker() {
      while (index < missing.length) {
        const current = missing[index];
        index += 1;
        try { await resolveCoverPhoto(current); } catch (error) { /* ignore */ }
      }
    }
    for (let i = 0; i < Math.min(concurrency, missing.length); i += 1) worker();
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return null; // null = сховище недоступне
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function getWishlistIds() {
    const stored = readJSON(WISHLIST_KEY, []);
    const list = Array.isArray(stored) ? stored.map(String) : memory.wishlist;
    return list.filter((id) => booksById.has(id));
  }

  function getWishlist() {
    return new Set(getWishlistIds());
  }

  function isInWishlist(id) {
    return getWishlist().has(String(id));
  }

  function getProgress() {
    const stored = readJSON(PROGRESS_KEY, {});
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : memory.progress;
  }

  function getReadingStats() {
    const progress = getProgress();
    const finishedBooks = [];
    const readingBooks = [];
    let pagesRead = 0;
    for (const book of books) {
      const entry = progress[book.id];
      const read = Number(entry?.readPages);
      if (!Number.isFinite(read) || read <= 0) continue;
      const total = Number(entry?.totalPages ?? book.totalPages);
      pagesRead += read;
      (Number.isFinite(total) && total > 0 && read >= total ? finishedBooks : readingBooks).push(book);
    }
    return { finishedBooks, readingBooks, pagesRead };
  }

  function emit(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function wishlistLabel(count) {
    const lastTwo = count % 100;
    const last = count % 10;
    const noun = lastTwo >= 11 && lastTwo <= 14 ? "книг"
      : last === 1 ? "книга"
      : last >= 2 && last <= 4 ? "книги" : "книг";
    return `${count} ${noun}`;
  }

  function updateBadge() {
    const count = getWishlistIds().length;
    document.querySelectorAll(".wishlist-count").forEach((el) => { el.textContent = String(count); });
    document.querySelectorAll(".wishlist-badge").forEach((el) => {
      el.setAttribute("aria-label", `Перейти у вішлист, ${wishlistLabel(count)}`);
    });
  }

  // Синхронізує вигляд усіх кнопок-сердець на сторінці зі станом вішлиста
  function syncButtons() {
    const ids = getWishlist();
    document.querySelectorAll("[data-wishlist-button]").forEach((btn) => {
      const on = ids.has(String(btn.dataset.bookId));
      btn.setAttribute("aria-pressed", String(on));
      const icon = btn.querySelector("i");
      if (icon) {
        icon.className = on ? "fa-solid fa-heart text-indigo-400 text-sm" : "fa-regular fa-heart text-sm";
      }
      if (btn.hasAttribute("data-glyph")) {
        btn.textContent = on ? "♥" : "♡";
      }
      if (btn.dataset.title) {
        btn.setAttribute(
          "aria-label",
          `${on ? "Видалити з вішлиста" : "Додати у вішлист"}: ${btn.dataset.title}`,
        );
      }
    });
  }

  function toggleWishlist(id) {
    const bookId = String(id);
    if (!booksById.has(bookId)) {
      return { saved: false, removing: false };
    }
    const ids = getWishlistIds();
    const index = ids.indexOf(bookId);
    const removing = index > -1;
    if (removing) {
      ids.splice(index, 1);
    } else {
      ids.push(bookId);
    }
    memory.wishlist = ids;
    const saved = writeJSON(WISHLIST_KEY, ids);
    updateBadge();
    emit("bookdrop:wishlist-change", { ids: [...ids], bookId, removing, saved });
    syncButtons();
    return { saved, removing };
  }

  function saveProgress(id, entry) {
    const bookId = String(id);
    const progress = { ...getProgress() };
    progress[bookId] = {
      readPages: entry.readPages ?? null,
      totalPages: entry.totalPages ?? null,
    };
    memory.progress = progress;
    const saved = writeJSON(PROGRESS_KEY, progress);
    emit("bookdrop:progress-change", { bookId, saved });
    return saved;
  }

  // Єдиний обробник кліків для всіх кнопок вішлиста (працює й після перерендерингу)
  document.addEventListener("click", (event) => {
    const btn = event.target instanceof Element ? event.target.closest("[data-wishlist-button]") : null;
    if (!btn || !btn.dataset.bookId) {
      return;
    }
    event.preventDefault();
    toggleWishlist(btn.dataset.bookId);
  });

  // Зміни з іншої вкладки браузера
  window.addEventListener("storage", (event) => {
    if (event.key === WISHLIST_KEY) {
      updateBadge();
      syncButtons();
      emit("bookdrop:wishlist-change", { ids: getWishlistIds(), saved: true, external: true });
    } else if (event.key === PROGRESS_KEY) {
      emit("bookdrop:progress-change", { saved: true, external: true });
    }
  });

  window.BookDrop = Object.freeze({
    books,
    bookById: (id) => booksById.get(String(id)) || null,
    getWishlist,
    isInWishlist,
    toggleWishlist,
    getProgress,
    getReadingStats,
    saveProgress,
    updateBadge,
    syncButtons,
    wishlistLabel,
  });

 function initCoverUi() {
  refreshCoverImages();

  const footer = document.querySelector(".site-footer");
  if (!footer || footer.querySelector("[data-cover-toggle]")) return;
  const host = footer.querySelector(".footer-brand") || footer;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cover-toggle";
  button.dataset.coverToggle = "";
  button.textContent = coverMode === "styled" ? "Показати оригінальні обкладинки" : "Показати стильні обкладинки";
  button.addEventListener("click", () => {
    coverMode = coverMode === "styled" ? "photo" : "styled";
    try { localStorage.setItem(COVERS_KEY, coverMode); } catch (error) { /* ignore */ }
    applyCovers();
    // оновлюємо копії у booksById
    (window.books || []).forEach((b) => {
      const copy = booksById.get(String(b.id));
      if (copy) copy.cover = b.cover;
    });
    button.textContent = coverMode === "styled" ? "Показати оригінальні обкладинки" : "Показати стильні обкладинки";
    refreshCoverImages();
    if (coverMode === "photo") warmupMissingCovers();
    window.dispatchEvent(new CustomEvent("bookdrop:covers-change"));
  });
  host.append(button);
}
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initCoverUi();
      warmupMissingCovers();
    });
  } else {
    initCoverUi();
    warmupMissingCovers();
  }

  updateBadge();
})();
