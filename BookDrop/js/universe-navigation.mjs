import { compareBooks, MIN_COVERAGE, normalizeTag } from "./book-similarity.mjs";

export function searchBooks(query, candidates, titles, searchable) {
  const normalized = normalizeTag(query);
  if (!normalized) return { matches: candidates, automatic: null };
  const words = normalized.split(/\s+/);
  const matches = candidates.filter((index) => words.every((word) => searchable[index].includes(word)));
  const exactTitles = matches.filter((index) => titles[index] === normalized);
  return { matches, automatic: exactTitles.length === 1 ? exactTitles[0] : matches.length === 1 ? matches[0] : null };
}

export function mapView(graph, candidates, current, mode) {
  const eligible = new Set(candidates);
  if (!eligible.has(current)) current = null;
  const direct = current === null ? [] : (graph?.edges ?? [])
    .filter(({ source, target }) => (source === current || target === current) && eligible.has(source) && eligible.has(target))
    .map(({ source, target, score }) => ({ index: source === current ? target : source, score }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const indices = mode === "related" && current !== null ? [current, ...direct.map(({ index }) => index)] : candidates;
  const included = new Set(indices);
  const edges = (graph?.edges ?? []).filter(({ source, target }) => included.has(source) && included.has(target));
  return { indices, edges, direct };
}

export function nearestBooks(profiles, candidates, current) {
  return candidates.filter((index) => index !== current)
    .map((index) => ({ index, ...compareBooks(profiles[current], profiles[index], false) }))
    .filter(({ score, coverage }) => score > 0 && coverage >= MIN_COVERAGE)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 4);
}

export function edgeDistanceSquared(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}
