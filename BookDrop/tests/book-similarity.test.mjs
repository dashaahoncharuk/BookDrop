import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { axisValues, buildGraph, compareBooks, MAX_DEGREE, prepareBook, qualifies } from "../js/book-similarity.mjs";

const books = JSON.parse(readFileSync(new URL("../books.json", import.meta.url), "utf8"));
const profiles = books.map(prepareBook);

test("complete identical books score 100%", () => {
  for (const profile of profiles) {
    const match = compareBooks(profile, profile);
    assert.equal(match.score, 100);
    assert.equal(match.coverage, 1);
  }
});

test("real pair matches the documented weighted calculation", () => {
  const { score, components } = compareBooks(profiles[0], profiles[4]);
  assert.ok(Math.abs(score - 62.625) < 1e-10);
  assert.deepEqual(components[0].shared, ["thriller"]);
  assert.equal(components[1].similarity, 1);
  assert.equal(components[2].similarity, 0.25);
});

test("score and coverage are symmetric and bounded for every catalog pair", () => {
  for (let i = 0; i < profiles.length; i += 1) {
    for (let j = i + 1; j < profiles.length; j += 1) {
      const left = compareBooks(profiles[i], profiles[j], false);
      const right = compareBooks(profiles[j], profiles[i], false);
      assert.deepEqual(left, right);
      assert.ok(left.score >= 0 && left.score <= 100);
      assert.ok(left.coverage > 0 && left.coverage <= 1);
    }
  }
});

test("missing and invalid fields do not count as matches or mismatches", () => {
  const left = prepareBook({ moods: ["dark"], tension: 0, pace: "unknown", pages: -1, category: "other" });
  const right = prepareBook({ moods: ["cozy"], tension: 10, pace: "medium", pages: 200, category: "other" });
  const match = compareBooks(left, right);
  assert.equal(match.score, 0);
  assert.equal(match.coverage, 0.25);
  assert.deepEqual(match.components.map(({ similarity }) => similarity), [null, 0, null, null, null, null]);
  assert.equal(compareBooks(left, left).score, 100);
  assert.equal(qualifies(compareBooks(left, left)), false);
  assert.equal(compareBooks(prepareBook({}), right).score, null);
});

test("normalization deduplicates tags and retains real zeroes on radar axes", () => {
  const profile = prepareBook({ genre: " Проза / Драма ", genres: ["проза"], moods: [" COZY ", "cozy"],
    tropes: ["Сім’я", "сім'я"], tension: 1, pace: "slow", pages: 150 });
  assert.deepEqual([...profile.genres], ["проза", "драма"]);
  assert.deepEqual([...profile.moods], ["cozy"]);
  assert.equal(profile.tropes.size, 1);
  assert.deepEqual(axisValues(profile, 300), [0, 0, 0.5]);
  assert.deepEqual(axisValues(prepareBook({}), 300), [null, null, null]);
});

test("graph is deterministic, symmetric, sparse and contains only qualified edges", () => {
  const graph = buildGraph(profiles);
  assert.deepEqual(graph, buildGraph(profiles));
  assert.ok(graph.edges.length > 0 && graph.edges.length <= profiles.length * MAX_DEGREE / 2);
  const unique = new Set();
  for (const { source, target, score } of graph.edges) {
    assert.ok(source < target);
    const match = compareBooks(profiles[source], profiles[target]);
    assert.ok(qualifies(match));
    assert.equal(score, match.score);
    assert.ok(graph.adjacency[source].includes(target) && graph.adjacency[target].includes(source));
    unique.add(`${source}:${target}`);
  }
  assert.equal(unique.size, graph.edges.length);
  assert.ok(graph.adjacency.every((neighbors) => neighbors.length <= MAX_DEGREE));
  assert.deepEqual(buildGraph([]), { edges: [], adjacency: [] });
});
