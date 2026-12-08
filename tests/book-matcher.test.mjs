import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classifyGenres, isFinished, normalizeAnswers, prepareCatalogue, rankBooks, rangeMatch, suggestTropes } from "../js/book-matcher.mjs";

const catalogue = prepareCatalogue(JSON.parse(readFileSync(new URL("../books.json", import.meta.url), "utf8")));
const records = (...books) => prepareCatalogue(books.map((book, index) => ({ id: String(index + 1), ...book })));
const rank = (books, answers, progress) => rankBooks(prepareCatalogue(books), answers, progress);

test("genre classification uses specific Ukrainian labels and broad catalogue categories", () => {
  for (const [genre, category, expected] of [
    ["Психологічний трилер", "novel", ["thriller"]],
    ["РОМАНТИЧНЕ ФЕНТЕЗІ", "fantasy", ["romance", "fantasy"]],
    [" Історична повість ", "novel", ["historical"]],
    ["Класична проза", "novel", ["classics"]],
    ["Сучасний роман", "novel", ["contemporary"]],
    ["Антиутопія", "scifi", ["scifi"]],
    ["Готичний горор", "horror", ["horror"]],
    ["Автобіографія", "other", ["nonfiction"]],
    ["Пригодницький роман", "scifi", ["scifi"]],
    ["Класичний детектив", "thriller", ["thriller"]],
    ["Роман", "novel", []],
  ]) assert.deepEqual(classifyGenres({ genre, category }), expected, genre);
});

test("mood identifiers match catalogue tags independently of button labels", () => {
  const books = records({ moods: ["Mysterious", "drive"] }, { moods: ["romantic"] });
  const { matches } = rankBooks(books, { moods: [" mysterious ", "drive"] });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].score, 1);
  assert.deepEqual(matches[0].criteria[0].matched, ["mysterious", "drive"]);
  assert.deepEqual(normalizeAnswers({ moods: ["Загадковість"] }).moods, []);
  assert.equal(rankBooks(records({ vibe: "introspective" }), { moods: ["intellectual"] }).matches[0].score, 1);
});

test("multiple moods and tropes reward coverage while genres are strict alternatives", () => {
  const books = records({ genre: "Фентезі", moods: ["cozy", "mysterious"], tropes: ["Дружба", "Магія", "Пригоди"] },
    { genre: "Детектив", moods: ["cozy"], tropes: ["Дружба"] },
    { genre: "Класична проза", moods: ["cozy", "mysterious"], tropes: ["Дружба", "Магія"] });
  const { matches } = rankBooks(books, { genres: ["fantasy", "thriller"], moods: ["cozy", "mysterious", "cozy"], tropes: ["дружба", "магія"] });
  assert.deepEqual(matches.map(({ book, score }) => [book.id, score]), [["1", 1], ["2", 50 / 75]]);
  assert.deepEqual(matches[1].criteria.find(({ key }) => key === "tropes").missed, ["магія"]);
});

test("skipped criteria do not contribute weight and no answers produce no artificial score", () => {
  const books = records({ moods: ["cozy"], pace: "slow" });
  const result = rankBooks(books, { moods: ["cozy"], pace: "fast" });
  assert.equal(result.matches[0].score, 0.75);
  assert.deepEqual(result.matches[0].criteria.map(({ weight }) => weight), [0.75, 0.25]);
  assert.equal(rankBooks(books, { moods: ["cozy"] }).matches[0].score, 1);
  assert.deepEqual(rankBooks(books, {}), { reason: "preferences", matches: [] });
});

test("missing data does not inflate scores or count as a contradiction", () => {
  const books = records({ moods: ["cozy"] });
  const [match] = rankBooks(books, { moods: ["cozy"], tension: "maximum", pages: "short" }).matches;
  assert.equal(match.score, 30 / 45);
  assert.equal(match.coverage, 30 / 45);
  assert.equal(match.criteria.find(({ key }) => key === "pages").value, null);
});

test("incompatible criteria cannot silently replace a requested genre or produce a perfect score", () => {
  const books = records({ genre: "Фентезі", pace: "slow", moods: ["dark"] }, { genre: "Сучасна проза", pace: "fast", moods: ["cozy"] });
  assert.deepEqual(rankBooks(books, { genres: ["fantasy"], pace: "fast", moods: ["cozy"], tropes: ["дружба"] }), { reason: "relevance", matches: [] });
  const relaxed = rankBooks(books, { genres: ["fantasy"], pace: "fast" });
  assert.equal(relaxed.matches[0].book.id, "1");
  assert.equal(relaxed.matches[0].score, 25 / 35);
  assert.deepEqual(rankBooks(books, { genres: ["nonfiction"] }), { reason: "genre", matches: [] });
});

test("tension and page intervals handle every boundary and normalize distance", () => {
  for (const [min, max] of [[1, 3], [4, 6], [7, 8], [9, 10]]) {
    assert.equal(rangeMatch(min, [min, max], 10), 1);
    assert.equal(rangeMatch(max, [min, max], 10), 1);
    if (min > 1) assert.ok(rangeMatch(min - 1, [min, max], 10) < 1);
    if (max < 10) assert.ok(rangeMatch(max + 1, [min, max], 10) < 1);
  }
  assert.equal(rangeMatch(10, [1, 3], 10), 0);
  assert.equal(rangeMatch(300, [1, 300]), 1);
  assert.equal(rangeMatch(301, [1, 300]), 300 / 301);
  assert.equal(rangeMatch(301, [301, 450]), 1);
  assert.equal(rangeMatch(450, [301, 450]), 1);
  assert.equal(rangeMatch(451, [451, Infinity]), 1);
  assert.ok(rangeMatch(450, [451, Infinity]) < 1);
  assert.equal(rangeMatch(0, [1, 300]), null);
  assert.equal(rangeMatch(11, [1, 3], 10), null);
});

test("finished books use tracker totals and can exhaust an eligible catalogue", () => {
  const book = { id: "a", genre: "Детектив", pages: 250 };
  assert.equal(isFinished(book, { readPages: "200", totalPages: 200 }), true);
  assert.equal(isFinished(book, { readPages: 249 }), false);
  assert.deepEqual(rank([book], { genres: ["thriller"], excludeRead: true }, { a: { readPages: 250 } }), { reason: "read", matches: [] });
});

test("strict pages keep only known counts within inclusive bounds without changing scores", () => {
  const books = records(...[300, 301, 450, 451, undefined].map((pages) => ({ pages, moods: ["cozy"] })));
  const answers = { pages: "medium", moods: ["cozy"] };
  const soft = rankBooks(books, answers);
  const strict = rankBooks(books, { ...answers, strictPages: true });
  assert.equal(soft.matches.length, 5);
  assert.deepEqual(strict.matches, soft.matches.filter(({ book }) => [301, 450].includes(book.pages)));
  assert.deepEqual(rankBooks(books, { moods: ["cozy"], strictPages: true }), rankBooks(books, { moods: ["cozy"] }));
});

test("strict pages never relax automatically or substitute a different genre", () => {
  const books = records({ genre: "Фентезі", pages: 301 }, { genre: "Детектив", pages: 300 });
  const answers = { genres: ["fantasy"], pages: "short" };
  assert.deepEqual(rankBooks(books, { ...answers, strictPages: true }), { reason: "pages", matches: [] });
  assert.deepEqual(rankBooks(books, answers).matches.map(({ book }) => book.id), ["1"]);
});

test("trope suggestions prioritize genre prevalence and preserve searchable catalogue labels", () => {
  const books = records({ genre: "Фентезі", tropes: ["Дружба", "дружба", "Повітряні кораблі"] },
    { genre: "Фентезі", tropes: ["Дружба"] }, { genre: "Детектив", tropes: ["Розслідування"] },
    { genre: "Детектив", tropes: ["Розслідування"] }, { genre: "Детектив", tropes: ["Розслідування"] });
  assert.equal(suggestTropes(books, [])[0].id, "розслідування");
  assert.equal(suggestTropes(books, ["fantasy"])[0].id, "дружба");
  assert.equal(suggestTropes(books, ["fantasy"])[0].inGenre, 2);
});

test("real catalogue ranks five distinct reader profiles deterministically", () => {
  const cases = [
    { genres: ["thriller"], moods: ["mysterious"], tropes: ["замкнений простір"], pace: "fast", tension: "maximum" },
    { genres: ["fantasy"], moods: ["adventurous"], tropes: ["подорож героя"], pages: "long" },
    { genres: ["classics"], moods: ["romantic"], pace: "medium", tension: "calm" },
    { genres: ["scifi"], moods: ["intellectual"], tension: "tense", pages: "medium" },
    { genres: ["nonfiction"], moods: ["intellectual"], pages: "short" },
  ];
  const winners = new Set();
  for (const profile of cases) {
    const { matches } = rankBooks(catalogue, profile);
    assert.ok(matches.length > 0);
    assert.equal(rankBooks([...catalogue].reverse(), profile).matches[0].book.id, matches[0].book.id);
    matches.forEach(({ book, score }, index) => {
      assert.ok(classifyGenres(book).includes(profile.genres[0]));
      assert.ok(score >= 0 && score <= 1);
      if (index) assert.ok(matches[index - 1].score >= score);
    });
    winners.add(matches[0].book.id);
  }
  assert.equal(winners.size, cases.length);
});
