import { normalizeTag, PACE_VALUES } from "./book-similarity.mjs";

export const MOODS = {
  cozy: "Затишок", romantic: "Романтика", mysterious: "Загадковість", drive: "Адреналін",
  emotional: "Сильні емоції", intellectual: "Роздуми", adventurous: "Пригоди",
};
export const GENRES = {
  thriller: "Детективи і трилери", romance: "Романтичні історії", fantasy: "Фентезі",
  scifi: "Наукова фантастика", horror: "Горор", contemporary: "Сучасна проза",
  classics: "Класика", historical: "Історичні романи", nonfiction: "Нон-фікшн",
};
export const PACES = { slow: "Повільно й атмосферно", medium: "Збалансовано", fast: "Динамічно" };
export const TENSIONS = { calm: "Спокійний · 1–3", moderate: "Помірний · 4–6", tense: "Напружений · 7–8", maximum: "Максимальна напруга · 9–10" };
export const LENGTHS = { short: "До 300 сторінок", medium: "301–450 сторінок", long: "Понад 450 сторінок" };
export const WEIGHTS = { moods: 30, genres: 25, tropes: 20, tension: 10, pace: 10, pages: 5 };
export const MIN_RELEVANCE = 0.35;

const TENSION_BANDS = { calm: [1, 3], moderate: [4, 6], tense: [7, 8], maximum: [9, 10] };
const PAGE_BANDS = { short: [1, 300], medium: [301, 450], long: [451, Infinity] };
const VIBE_MOODS = new Map([["cozy", "cozy"], ["romantic", "romantic"],
  ["intense-thriller", "drive"], ["introspective", "intellectual"]]);
const GENRE_RULES = {
  thriller: /детектив|трилер|саспенс/u,
  romance: /романтичн|романс/u,
  fantasy: /фентезі|драма-феєрія/u,
  scifi: /науков[ао].*фантаст|гумористична фантастика|антиутопія|кіберпанк|постапокаліпсис/u,
  horror: /горор/u,
  contemporary: /^(сучасна проза|сучасний роман)$/u,
  classics: /^(класична проза|класичний роман|українська класика|дитяча класика)$/u,
  historical: /^(історичний роман|історична (повість|драма))$/u,
  nonfiction: /^(нон-фікшн|саморозвиток|автобіографія|особисті фінанси)$/u,
};
const BROAD_CATEGORIES = new Set(["thriller", "fantasy", "scifi", "horror"]);

function tags(value) {
  return Array.isArray(value) ? [...new Set(value.filter((tag) => typeof tag === "string").map(normalizeTag).filter(Boolean))] : [];
}

export function classifyGenres(book) {
  const literals = typeof book.genre === "string" ? tags(book.genre.split("/")) : [];
  const genres = Object.keys(GENRE_RULES).filter((key) => literals.some((value) => GENRE_RULES[key].test(value)));
  if (BROAD_CATEGORIES.has(book.category) && !genres.includes(book.category)) genres.push(book.category);
  return genres;
}

export function normalizeAnswers(answers = {}) {
  return {
    moods: tags(answers.moods).filter((key) => Object.hasOwn(MOODS, key)),
    genres: tags(answers.genres).filter((key) => Object.hasOwn(GENRES, key)),
    tropes: tags(answers.tropes),
    tension: Object.hasOwn(TENSION_BANDS, answers.tension) ? answers.tension : "",
    pace: PACE_VALUES.has(answers.pace) ? answers.pace : "",
    pages: Object.hasOwn(PAGE_BANDS, answers.pages) ? answers.pages : "",
    strictPages: answers.strictPages === true && Object.hasOwn(PAGE_BANDS, answers.pages),
    excludeRead: answers.excludeRead === true,
  };
}

export function prepareCatalogue(books) {
  return books.map((book) => {
    const moods = new Set(tags(book.moods));
    const vibe = VIBE_MOODS.get(book.vibe);
    if (vibe) moods.add(vibe);
    return {
      book,
      genres: new Set(classifyGenres(book)),
      moods,
      tropes: new Map((Array.isArray(book.tropes) ? book.tropes : [])
        .filter((label) => typeof label === "string" && label.trim()).map((label) => [normalizeTag(label), label.trim()])),
    };
  });
}

export function isFinished(book, entry) {
  const total = Number(entry?.totalPages ?? book.totalPages ?? book.pages);
  const read = Number(entry?.readPages);
  return Number.isFinite(total) && total > 0 && Number.isFinite(read) && read >= total;
}

export function suggestTropes(catalogue, genres) {
  const counts = new Map();
  for (const profile of catalogue) {
    const inGenre = genres.some((key) => profile.genres.has(key));
    for (const [id, label] of profile.tropes) {
      if (!counts.has(id)) counts.set(id, { id, label, total: 0, inGenre: 0 });
      const item = counts.get(id);
      item.total += 1;
      if (inGenre) item.inGenre += 1;
    }
  }
  const collator = new Intl.Collator("uk");
  return [...counts.values()].sort((a, b) => b.inGenre - a.inGenre || b.total - a.total || collator.compare(a.label, b.label));
}

function setMatch(wanted, actual, alternatives = false) {
  if (!actual.size) return { value: null, matched: [], missed: [] };
  const matched = wanted.filter((key) => actual.has(key));
  const missed = alternatives ? [] : wanted.filter((key) => !actual.has(key));
  const value = alternatives ? Number(matched.length > 0) : matched.length / wanted.length;
  return { value, matched, missed };
}

export function rangeMatch(value, [min, max], scale) {
  if (!Number.isFinite(value) || value < 1 || (scale && value > scale)) return null;
  if (value >= min && value <= max) return 1;
  const bound = value < min ? min : max;
  const distance = Math.abs(value - bound);
  const denominator = scale ? Math.max(min - 1, scale - max) : Math.max(value, bound);
  return 1 - distance / denominator;
}

function scoreCriterion(key, wanted, profile) {
  const { book } = profile;
  if (key === "genres") return setMatch(wanted, profile.genres, true);
  if (key === "moods" || key === "tropes") return setMatch(wanted, profile[key]);
  if (key === "tension") return { value: rangeMatch(book.tension, TENSION_BANDS[wanted], 10) };
  if (key === "pages") return { value: rangeMatch(book.pages, PAGE_BANDS[wanted]) };
  const pace = PACE_VALUES.get(book.pace);
  return { value: pace === undefined ? null : 1 - Math.abs(pace - PACE_VALUES.get(wanted)) };
}

export function rankBooks(catalogue, rawAnswers, progress = {}) {
  const answers = normalizeAnswers(rawAnswers);
  const active = Object.entries(WEIGHTS).filter(([key]) => answers[key].length);
  if (!active.length) return { reason: "preferences", matches: [] };
  const availableWeight = active.reduce((sum, [, weight]) => sum + weight, 0);
  const eligible = catalogue.filter((profile) => !answers.genres.length || answers.genres.some((key) => profile.genres.has(key)));
  if (!eligible.length) return { reason: "genre", matches: [] };
  const unread = eligible.filter(({ book }) => !answers.excludeRead || !isFinished(book, progress[book.id]));
  if (!unread.length) return { reason: "read", matches: [] };
  const candidates = answers.strictPages
    ? unread.filter(({ book }) => rangeMatch(book.pages, PAGE_BANDS[answers.pages]) === 1)
    : unread;
  if (!candidates.length) return { reason: "pages", matches: [] };

  const matches = [];
  for (const profile of candidates) {
    let weighted = 0;
    let known = 0;
    let hasExactMatch = false;
    const criteria = active.map(([key, weight]) => {
      const criterion = scoreCriterion(key, answers[key], profile);
      if (criterion.value !== null) known += weight;
      weighted += (criterion.value ?? 0) * weight;
      hasExactMatch ||= criterion.value === 1 || Boolean(criterion.matched?.length);
      return { key, weight: weight / availableWeight, ...criterion };
    });
    const score = weighted / availableWeight;
    if (hasExactMatch && score >= MIN_RELEVANCE) matches.push({ book: profile.book, score, coverage: known / availableWeight, criteria });
  }
  matches.sort((a, b) => b.score - a.score || b.coverage - a.coverage || String(a.book.id).localeCompare(String(b.book.id), "en"));
  return { reason: matches.length ? null : "relevance", matches };
}
