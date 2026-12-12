import { edgeDistanceSquared } from "./universe-navigation.mjs";

const WIDTH = 1000;
const HEIGHT = 510;
const CENTERS = [[240, 178], [510, 155], [776, 167], [330, 355], [622, 367], [839, 356]];
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function arrange(books, groups) {
  const counts = new Map();
  const nodes = books.map((book) => {
    const group = groups.has(book.category) ? book.category : "other";
    const index = counts.get(group) ?? 0;
    counts.set(group, index + 1);
    const [cx, cy] = groups.get(group).center;
    const radius = 14 * Math.sqrt(index);
    return { group, x: cx + radius * Math.cos(index * GOLDEN_ANGLE), y: cy + radius * Math.sin(index * GOLDEN_ANGLE) };
  });
  const orbits = [...groups].filter(([group]) => counts.has(group)).map(([group, config]) => ({
    ...config, group, radius: Math.max(28, 14 * Math.sqrt(counts.get(group)) + 8),
  }));
  return { nodes, orbits };
}

export function createMap(canvas, books, categories, selectBook, tooltip, percent) {
  const context = canvas.getContext("2d");
  const groups = new Map(Object.entries(categories).map(([key, label], index) => [key, { label, center: CENTERS[index] }]));
  const { nodes, orbits } = arrange(books, groups);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pointers = new Map();
  let view = { x: 0, y: 0, zoom: 1 };
  let target = { ...view };
  let frame = 0;
  let gesture = null;
  let colors;
  let labels;
  let width = 0;
  let height = 0;
  let ratio = 1;
  let fit = 1;
  let visible = new Set();
  let edges = [];
  let selected = null;
  let related = new Set();
  let shownGroups = new Set();
  let focus = null;
  let hoveredEdge = null;

  function requestDraw() {
    if (!frame && context) frame = requestAnimationFrame(draw);
  }

  function screen(node) {
    const scale = view.zoom * fit;
    return [width / 2 + view.x + (node.x - WIDTH / 2) * scale,
      height / 2 + view.y + (node.y - HEIGHT / 2) * scale];
  }

  function draw() {
    frame = 0;
    const animating = Math.abs(target.x - view.x) > 0.25 || Math.abs(target.y - view.y) > 0.25
      || Math.abs(target.zoom - view.zoom) > 0.002;
    if (animating && !reduceMotion.matches) {
      for (const key of ["x", "y", "zoom"]) view[key] += (target[key] - view[key]) * 0.24;
      requestDraw();
    } else {
      view = { ...target };
    }

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!visible.size || !colors) return;
    const scale = fit * view.zoom;
    context.globalAlpha = 1;
    context.font = '600 11px Inter, system-ui, sans-serif';
    context.textAlign = "center";
    for (const orbit of orbits) {
      if (!shownGroups.has(orbit.group)) continue;
      const [x, y] = screen({ x: orbit.center[0], y: orbit.center[1] });
      const r = orbit.radius * scale;
      context.strokeStyle = labels.orbit;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.stroke();
      if (scale >= 0.62) {
        context.fillStyle = labels.text;
        context.fillText(orbit.label, x, y - r - 8);
      }
    }

    const positions = new Map([...visible].map((index) => [index, screen(nodes[index])]));
    context.strokeStyle = labels.edge;
    for (const prominent of [false, true]) {
      context.globalAlpha = prominent ? 0.82 : selected === null ? 0.28 : 0.14;
      context.lineWidth = prominent ? 1.55 : 0.75;
      context.beginPath();
      for (const { source, target: end } of edges) {
        if ((source === selected || end === selected) !== prominent) continue;
        context.moveTo(...positions.get(source));
        context.lineTo(...positions.get(end));
      }
      context.stroke();
    }
    if (hoveredEdge) {
      context.globalAlpha = 1;
      context.lineWidth = 2.4;
      context.strokeStyle = labels.text;
      context.beginPath();
      context.moveTo(...positions.get(hoveredEdge.source));
      context.lineTo(...positions.get(hoveredEdge.target));
      context.stroke();
    }

    const radius = Math.max(2.5, Math.min(6.5, scale * 5));
    for (const [index, [x, y]] of positions) {
      if (x < -12 || y < -12 || x > width + 12 || y > height + 12) continue;
      const active = index === selected;
      const neighbor = related.has(index);
      context.globalAlpha = selected === null || active || neighbor ? 1 : 0.55;
      context.fillStyle = colors.get(nodes[index].group);
      context.beginPath();
      context.arc(x, y, radius + (active || neighbor ? 1.5 : 0), 0, Math.PI * 2);
      context.fill();
      if (active) {
        context.strokeStyle = labels.text;
        context.lineWidth = 1.3;
        context.beginPath();
        context.arc(x, y, radius + 5.5, 0, Math.PI * 2);
        context.stroke();
      }
    }
    context.globalAlpha = 1;
  }

  function refreshColors() {
    const style = getComputedStyle(canvas);
    const color = (key) => style.getPropertyValue(`--universe-${key}`).trim();
    colors = new Map([...groups.keys()].map((key) => [key, color(key)]));
    labels = { orbit: color("orbit"), edge: color("edge"), text: color("label") };
    requestDraw();
  }

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    fit = Math.max(0.01, Math.min(width / WIDTH, height / HEIGHT));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    hideTooltip();
    if (focus) center(focus.index, focus.neighbors, focus.preferredZoom);
    requestDraw();
  }

  function update(indices, graphEdges, current, neighbors) {
    visible = new Set(indices);
    shownGroups = new Set(indices.map((index) => nodes[index].group));
    edges = graphEdges;
    selected = visible.has(current) ? current : null;
    related = new Set(neighbors);
    hideTooltip();
    if (focus && focus.index === selected) center(selected, neighbors, focus.preferredZoom);
    else if (focus) focus = null;
    requestDraw();
  }

  function zoomBy(factor, x = width / 2, y = height / 2, immediate = false, fromX = x, fromY = y) {
    focus = null;
    hideTooltip();
    const zoom = Math.max(Math.min(0.55, target.zoom), Math.min(6, target.zoom * factor));
    const ratio = zoom / target.zoom;
    target = {
      zoom,
      x: x - width / 2 - (fromX - width / 2 - target.x) * ratio,
      y: y - height / 2 - (fromY - height / 2 - target.y) * ratio,
    };
    if (immediate) view = { ...target };
    requestDraw();
  }

  function reset() {
    focus = null;
    hideTooltip();
    target = { x: 0, y: 0, zoom: 1 };
    requestDraw();
  }

  function center(index, neighbors = [], preferredZoom = 1) {
    focus = { index, neighbors, preferredZoom };
    hideTooltip();
    if (!width || !height) return;
    const anchor = nodes[index];
    let zoom = Math.max(preferredZoom, target.zoom);
    for (const neighbor of neighbors) {
      const dx = Math.abs(nodes[neighbor].x - anchor.x);
      const dy = Math.abs(nodes[neighbor].y - anchor.y);
      if (dx) zoom = Math.min(zoom, Math.max(12, width / 2 - 26) / (dx * fit));
      if (dy) zoom = Math.min(zoom, Math.max(12, height / 2 - 26) / (dy * fit));
    }
    target = { zoom, x: -(anchor.x - WIDTH / 2) * zoom * fit, y: -(anchor.y - HEIGHT / 2) * zoom * fit };
    requestDraw();
  }

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function hit({ x, y }, radius) {
    let closest = null;
    for (const index of visible) {
      const [sx, sy] = screen(nodes[index]);
      const distance = Math.hypot(x - sx, y - sy);
      if (distance >= radius) continue;
      closest = index;
      radius = distance;
    }
    return closest;
  }

  function hideTooltip() {
    tooltip.hidden = true;
    if (hoveredEdge) {
      hoveredEdge = null;
      requestDraw();
    }
  }

  function showTooltip(cursor) {
    const node = hit(cursor, 8);
    let edge = null;
    if (node === null) {
      let distance = 25;
      for (const candidate of edges) {
        const closest = edgeDistanceSquared(cursor.x, cursor.y, screen(nodes[candidate.source]), screen(nodes[candidate.target]));
        if (closest >= distance) continue;
        edge = candidate;
        distance = closest;
      }
    }
    if (node === null && !edge) { hideTooltip(); return; }
    if (edge !== hoveredEdge) {
      hoveredEdge = edge;
      requestDraw();
    }
    const text = edge ? `${books[edge.source].title} ↔ ${books[edge.target].title} · ${percent(edge.score)}` : books[node].title;
    if (tooltip.textContent !== text) tooltip.textContent = text;
    tooltip.hidden = false;
    const left = Math.max(6, Math.min(cursor.x + 12, width - tooltip.offsetWidth - 6));
    const top = cursor.y + 14 + tooltip.offsetHeight > height ? cursor.y - tooltip.offsetHeight - 8 : cursor.y + 14;
    tooltip.style.transform = `translate(${left}px, ${Math.max(6, top)}px)`;
  }

  function pinch() {
    const [a, b] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }

  function pointerDown(event) {
    if (event.button !== 0 || pointers.size >= 2) return;
    const cursor = point(event);
    focus = null;
    hideTooltip();
    target = { ...view };
    pointers.set(event.pointerId, cursor);
    canvas.setPointerCapture(event.pointerId);
    gesture = pointers.size === 2 ? { pinching: true } : {
      node: hit(cursor, event.pointerType === "touch" ? 18 : 12), start: cursor, moved: false,
    };
  }

  function pointerMove(event) {
    const before = pointers.get(event.pointerId);
    if (!before) {
      if (!pointers.size && event.pointerType !== "touch") showTooltip(point(event));
      return;
    }
    const previousPinch = pointers.size === 2 ? pinch() : null;
    const cursor = point(event);
    pointers.set(event.pointerId, cursor);
    if (previousPinch) {
      const next = pinch();
      zoomBy(next.distance / previousPinch.distance, next.x, next.y, true, previousPinch.x, previousPinch.y);
      return;
    }
    if (gesture.pinching) return;
    const origin = gesture.moved ? before : gesture.start;
    const dx = cursor.x - origin.x;
    const dy = cursor.y - origin.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    gesture.moved = true;
    if (gesture.node === null) {
      view.x += dx;
      view.y += dy;
      target = { ...view };
    } else {
      const node = nodes[gesture.node];
      node.x += dx / (fit * view.zoom);
      node.y += dy / (fit * view.zoom);
    }
    requestDraw();
  }

  function pointerEnd(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (event.type === "pointerup" && !gesture.pinching && !gesture.moved) selectBook(gesture.node);
    if (!pointers.size) gesture = null;
  }

  function keyboard(event) {
    const deltas = { ArrowLeft: [36, 0], ArrowRight: [-36, 0], ArrowUp: [0, 36], ArrowDown: [0, -36] };
    if (Object.hasOwn(deltas, event.key)) {
      focus = null;
      hideTooltip();
      const [dx, dy] = deltas[event.key];
      if (event.altKey && selected !== null) {
        nodes[selected].x -= dx / (fit * view.zoom);
        nodes[selected].y -= dy / (fit * view.zoom);
      } else {
        target.x += dx;
        target.y += dy;
      }
      requestDraw();
    } else if (event.key === "+" || event.key === "=") zoomBy(1.25);
    else if (event.key === "-") zoomBy(0.8);
    else if (event.key === "Home") reset();
    else return;
    event.preventDefault();
  }

  if (context) {
    new ResizeObserver(resize).observe(canvas);
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerleave", hideTooltip);
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(event, pointerEnd);
    canvas.addEventListener("keydown", keyboard);
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const cursor = point(event);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      zoomBy(Math.exp(-delta * 0.0015), cursor.x, cursor.y);
    }, { passive: false });
    refreshColors();
  }

  return { update, zoomBy, reset, center, refreshColors };
}
