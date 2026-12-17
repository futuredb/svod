// The ends of each path sit outside the cards, with a dot at the destination.
window.drawScreenConnections = function drawScreenConnections(svg, transitions, cards) {
  const ns = 'http://www.w3.org/2000/svg';
  const terminalGap = 12;
  const elbowGap = 25;
  const padding = 8;
  const obstructions = [...cards.values()].map(rect => ({
    left: rect.x - padding, top: rect.y - padding,
    right: rect.x + rect.width + padding, bottom: rect.y + rect.height + padding
  }));
  const used = new Map();
  const slots = new Map();

  function registerPort(id, side) {
    const key = id + ':' + side;
    const list = slots.get(key) || [];
    const port = { rect: cards.get(id), side, index: list.length, list };
    list.push(port);
    slots.set(key, list);
    return port;
  }

  const edges = transitions.map(item => {
    const a = cards.get(item.from), b = cards.get(item.to);
    const dx = b.x - a.x, dy = b.y - a.y;
    let from, to;
    if (item.from === item.to) {
      from = 'right'; to = 'bottom';
    } else if (Math.abs(dx) * 1.4 >= Math.abs(dy)) {
      from = dx >= 0 ? 'right' : 'left'; to = dx >= 0 ? 'left' : 'right';
    } else {
      from = dy >= 0 ? 'bottom' : 'top'; to = dy >= 0 ? 'top' : 'bottom';
    }
    const blocked = (rect, side) => {
      const x = side === 'left' ? rect.x - elbowGap : side === 'right' ? rect.x + rect.width + elbowGap : rect.x + rect.width / 2;
      const y = side === 'top' ? rect.y - elbowGap : side === 'bottom' ? rect.y + rect.height + elbowGap : rect.y + rect.height / 2;
      return obstructions.some(obstruction => x > obstruction.left && x < obstruction.right && y > obstruction.top && y < obstruction.bottom);
    };
    const sourceAlternates = [dy < 0 ? 'top' : 'bottom', dy < 0 ? 'bottom' : 'top', dx < 0 ? 'left' : 'right'];
    const targetAlternates = [dy < 0 ? 'bottom' : 'top', dy < 0 ? 'top' : 'bottom', dx < 0 ? 'right' : 'left'];
    if (blocked(a, from)) from = sourceAlternates.find(side => !blocked(a, side)) || from;
    if (blocked(b, to)) to = targetAlternates.find(side => !blocked(b, side)) || to;
    return { ...item, startPort: registerPort(item.from, from), endPort: registerPort(item.to, to) };
  });

  function anchor(port, gap) {
    const { rect, side, index, list } = port;
    const fraction = (index + 1) / (list.length + 1);
    if (side === 'left' || side === 'right') {
      const x = side === 'left' ? rect.x - gap : rect.x + rect.width + gap;
      return [x, rect.y + rect.height * (.25 + .62 * fraction)];
    }
    const y = side === 'top' ? rect.y - gap : rect.y + rect.height + gap;
    return [rect.x + rect.width * (.13 + .74 * fraction), y];
  }

  const columns = [...new Set(obstructions.flatMap(r => [r.left - 9, r.right + 9]))];
  const rows = [...new Set(obstructions.flatMap(r => [r.top - 9, r.bottom + 9]))];

  function clear(a, b) {
    if (a[0] === b[0]) {
      const low = Math.min(a[1], b[1]), high = Math.max(a[1], b[1]);
      return !obstructions.some(r => a[0] > r.left && a[0] < r.right && low < r.bottom && high > r.top);
    }
    const low = Math.min(a[0], b[0]), high = Math.max(a[0], b[0]);
    return !obstructions.some(r => a[1] > r.top && a[1] < r.bottom && low < r.right && high > r.left);
  }

  function score(points, reserve = false) {
    let result = (points.length - 2) * 27;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (!clear(a, b)) return Infinity;
      const vertical = a[0] === b[0];
      const axis = vertical ? 1 : 0;
      const low = Math.min(a[axis], b[axis]), high = Math.max(a[axis], b[axis]);
      if (low === high) continue;
      const key = (vertical ? 'v' : 'h') + Math.round(a[1 - axis] / 4);
      const segments = used.get(key) || [];
      if (reserve) {
        segments.push([low, high]);
        used.set(key, segments);
      } else {
        result += high - low;
        for (const [left, right] of segments) {
          result += Math.max(0, Math.min(high, right) - Math.max(low, left)) * .45;
        }
      }
    }
    return result;
  }

  function findRoute(start, end, index, self) {
    const [sx, sy] = start, [ex, ey] = end;
    let best = null, cost = Infinity;
    const consider = points => {
      const value = score(points);
      if (value < cost) { cost = value; best = points; }
    };
    const spread = ((index % 7) - 3) * 10;
    const localColumns = [sx, ex, (sx + ex) / 2 + spread, ...columns];
    const localRows = [sy, ey, (sy + ey) / 2 + spread, ...rows];
    if (!self) {
      consider([start, [ex, sy], end]);
      consider([start, [sx, ey], end]);
    }
    for (const x of localColumns) consider([start, [x, sy], [x, ey], end]);
    for (const y of localRows) consider([start, [sx, y], [ex, y], end]);
    if (!best) {
      for (const x of localColumns) for (const y of localRows) {
        consider([start, [x, sy], [x, y], [ex, y], end]);
        consider([start, [sx, y], [x, y], [x, ey], end]);
      }
    }
    if (best) score(best, true);
    return best;
  }

  function makePath(points) {
    const distinct = points.filter((p, i) => !i || p.some((value, axis) => value !== points[i - 1][axis]));
    let path = 'M ' + distinct[0].join(' ');
    for (let i = 1; i < distinct.length - 1; i++) {
      const [a, b, c] = distinct.slice(i - 1, i + 2);
      const before = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const after = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const radius = Math.min(8, before / 2, after / 2);
      const near = (p, length) => b.map((v, axis) => v + (p[axis] - v) * radius / length).join(' ');
      path += ` L ${near(a, before)} Q ${b.join(' ')} ${near(c, after)}`;
    }
    return path + ' L ' + distinct.at(-1).join(' ');
  }

  const fragment = document.createDocumentFragment();
  edges.forEach((edge, index) => {
    const start = anchor(edge.startPort, terminalGap);
    const end = anchor(edge.endPort, terminalGap);
    const outerStart = anchor(edge.startPort, elbowGap);
    const outerEnd = anchor(edge.endPort, elbowGap);
    const waypoints = findRoute(outerStart, outerEnd, index, edge.from === edge.to);
    const path = makePath([start, ...(waypoints || [outerStart, outerEnd]), end]);
    const link = document.createElementNS(ns, 'a');
    link.setAttribute('class', edge.route ? 'map-link route-link' : 'map-link');
    link.setAttribute('href', '#screen-' + edge.to);
    link.setAttribute('aria-label', edge.label);
    link.dataset.from = edge.from;
    link.dataset.to = edge.to;
    link.dataset.index = index;
    if (!waypoints) link.dataset.fallback = 'true';

    const label = document.createElementNS(ns, 'title');
    label.textContent = edge.label;
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('class', 'connection');
    line.setAttribute('d', path);
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('class', 'connection-dot');
    dot.setAttribute('cx', end[0]);
    dot.setAttribute('cy', end[1]);
    dot.setAttribute('r', 3);
    const hit = line.cloneNode();
    hit.setAttribute('class', 'connection-hit');
    const middle = line.getPointAtLength(line.getTotalLength() / 2);
    const action = document.createElementNS(ns, 'text');
    action.setAttribute('class', 'connection-label');
    action.setAttribute('x', middle.x);
    action.setAttribute('y', middle.y - 7);
    action.setAttribute('text-anchor', 'middle');
    action.setAttribute('aria-hidden', 'true');
    action.textContent = edge.action;

    link.append(label, line, dot, hit, action);
    fragment.append(link);
  });
  svg.replaceChildren(fragment);
};
