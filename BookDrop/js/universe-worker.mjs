import { buildGraph } from "./book-similarity.mjs";

self.onmessage = ({ data }) => self.postMessage(buildGraph(data));
