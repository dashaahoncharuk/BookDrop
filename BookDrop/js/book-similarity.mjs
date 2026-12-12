export const FEATURES = [
  { key: "genres", label: "Жанри", weight: 30, set: true },
  { key: "moods", label: "Настрої", weight: 25, set: true },
  { key: "tropes", label: "Тропи", weight: 20, set: true },
  { key: "tension", label: "Напруга", weight: 12 },
  { key: "pace", label: "Темп", weight: 8 },
  { key: "pages", label: "Обсяг", weight: 5 },
];

export const PACE_VALUES = new Map([["slow", 0], ["medium", 0.5], ["fast", 1]]);
export const MIN_SCORE = 55;
export const MIN_COVERAGE = 0.5;
export const MAX_DEGREE = 4;

export function normalizeTag(value) {
  return value.normalize("NFC").toLocaleLowerCase("uk-UA").replace(/[’ʼ‘`]/g, "'").trim();
}

function tags(values) {
  return new Set(values.filter((value) => typeof value === "string")
    .map(normalizeTag)
    .filter(Boolean));
}

function asArray(values) {
  return Array.isArray(values) ? values : [];
}

export function prepareBook(book) {
  return {
    genres: tags([
      ...(typeof book.genre === "string" ? book.genre.split("/") : []),
      ...asArray(book.genres),
      book.category === "other" ? null : book.category,
    ]),
    moods: tags(asArray(book.moods)),
    tropes: tags(asArray(book.tropes)),
    tension: Number.isFinite(book.tension) && book.tension >= 1 && book.tension <= 10
      ? (book.tension - 1) / 9 : null,
    pace: PACE_VALUES.get(book.pace) ?? null,
    pages: Number.isFinite(book.pages) && book.pages > 0 ? book.pages : null,
  };
}

export function axisValues(profile, pageCeiling) {
  return [profile.tension, profile.pace, profile.pages === null ? null : profile.pages / pageCeiling];
}

export function compareBooks(left, right, explain = true) {
  let weighted = 0;
  let available = 0;
  const components = [];

  for (const feature of FEATURES) {
    const a = left[feature.key];
    const b = right[feature.key];
    let similarity = null;
    const shared = [];
    if (feature.set && a.size && b.size) {
      let overlap = 0;
      for (const value of a) {
        if (!b.has(value)) continue;
        overlap += 1;
        if (explain) shared.push(value);
      }
      similarity = overlap / (a.size + b.size - overlap);
    } else if (!feature.set && a !== null && b !== null) {
      const range = feature.key === "pages" ? Math.max(a, b) : 1;
      similarity = 1 - Math.abs(a - b) / range;
    }
    if (similarity !== null) {
      available += feature.weight;
      weighted += feature.weight * similarity;
    }
    if (explain) components.push({ ...feature, similarity, shared });
  }

  return { score: available ? 100 * (weighted / available) : null, coverage: available / 100, components };
}

export function qualifies({ score, coverage }) {
  return score >= MIN_SCORE && coverage >= MIN_COVERAGE;
}

function rankEdges(a, b) {
  return b.score - a.score || a.source - b.source || a.target - b.target;
}

export function buildGraph(profiles) {
  const shortlist = profiles.map(() => []);
  for (let source = 0; source < profiles.length; source += 1) {
    for (let target = source + 1; target < profiles.length; target += 1) {
      const match = compareBooks(profiles[source], profiles[target], false);
      if (!qualifies(match)) continue;
      const edge = { source, target, score: match.score };
      for (const endpoint of [source, target]) {
        const list = shortlist[endpoint];
        list.push(edge);
        list.sort(rankEdges);
        if (list.length > MAX_DEGREE * 2) list.pop();
      }
    }
  }

  const adjacency = profiles.map(() => []);
  const candidates = [...new Set(shortlist.flat())].sort(rankEdges);
  const edges = [];
  for (const edge of candidates) {
    const { source, target } = edge;
    if (adjacency[source].length >= MAX_DEGREE || adjacency[target].length >= MAX_DEGREE) continue;
    edges.push(edge);
    adjacency[source].push(target);
    adjacency[target].push(source);
  }
  return { edges, adjacency };
}
