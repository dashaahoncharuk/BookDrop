import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildGraph, compareBooks, normalizeTag, prepareBook } from "../js/book-similarity.mjs";
import { edgeDistanceSquared, mapView, nearestBooks, searchBooks } from "../js/universe-navigation.mjs";

const books = JSON.parse(readFileSync(new URL("../books.json", import.meta.url), "utf8"));
const indices = books.map((_, index) => index);
const titles = books.map(({ title }) => normalizeTag(title));
const fields = books.map(({ title, author }) => normalizeTag(`${title} ${author}`));
const profiles = books.map(prepareBook);
const graph = buildGraph(profiles);
const dune = books.findIndex(({ title }) => title === "Дюна");

test("Dune search selects the book without restricting either graph view to the query", () => {
  const query = searchBooks(" ДЮНА ", indices, titles, fields);
  assert.equal(query.automatic, dune);
  const all = mapView(graph, indices, query.automatic, "all");
  const related = mapView(graph, indices, query.automatic, "related");
  assert.deepEqual(all.indices, indices);
  assert.deepEqual(all.edges, graph.edges);
  assert.deepEqual(new Set(related.indices), new Set([dune, ...graph.adjacency[dune]]));
  assert.ok(related.indices.length > query.matches.length);
  assert.equal(related.direct.length, graph.adjacency[dune].length);
  for (const { index, score } of related.direct) {
    assert.equal(score, compareBooks(profiles[dune], profiles[index]).score);
  }
  assert.ok(related.edges.every((edge) => graph.edges.includes(edge)));
});

test("ambiguous and missing queries leave facet-filtered visibility independent of search", () => {
  const filtered = [0, 1, 2, 3];
  assert.equal(searchBooks("френк герберт дюна", filtered, titles, fields).automatic, dune);
  assert.deepEqual(searchBooks("немаєтакоїкниги", filtered, titles, fields), { matches: [], automatic: null });
  assert.equal(searchBooks("слово", [0, 1], ["слово одне", "слово два"], ["слово одне", "слово два"]).automatic, null);
  const all = mapView(graph, filtered, dune, "all");
  const related = mapView(graph, filtered, dune, "related");
  assert.deepEqual(all.indices, filtered);
  assert.ok(related.indices.every((index) => filtered.includes(index)));
  assert.ok(related.edges.every(({ source, target }) => related.indices.includes(source) && related.indices.includes(target)));
});

test("navigation to neighbors uses stored scores and isolated recommendations add no edges", () => {
  const first = mapView(graph, indices, dune, "related");
  const next = first.direct[0].index;
  const visited = mapView(graph, indices, next, "related");
  assert.equal(visited.indices[0], next);
  assert.equal(visited.direct.find(({ index }) => index === dune)?.score, first.direct[0].score);
  const isolated = graph.adjacency.findIndex((neighbors) => !neighbors.length);
  const isolatedView = mapView(graph, indices, isolated, "related");
  assert.deepEqual(isolatedView, { indices: [isolated], edges: [], direct: [] });
  const suggestions = nearestBooks(profiles, indices, isolated);
  assert.equal(suggestions.length, 4);
  assert.ok(suggestions.every(({ index, score }) => index !== isolated && score === compareBooks(profiles[isolated], profiles[index]).score));
  assert.ok(suggestions.every(({ score }, index) => !index || score <= suggestions[index - 1].score));
});

test("hover hit testing measures distance to the rendered segment, including endpoints", () => {
  assert.equal(edgeDistanceSquared(5, 3, [0, 0], [10, 0]), 9);
  assert.equal(edgeDistanceSquared(14, 3, [0, 0], [10, 0]), 25);
  assert.equal(edgeDistanceSquared(2, 3, [0, 0], [0, 0]), 13);
});
