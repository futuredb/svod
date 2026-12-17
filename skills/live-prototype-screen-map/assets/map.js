const nodes = window.MASCOT_MAP;
const groups = window.MASCOT_GROUPS;
const chapters = window.MASCOT_CHAPTERS || [];
const $ = id => document.getElementById(id);
const viewport = $('viewport');
const size = $('size');
const canvas = $('canvas');
const svg = $('links');
const byId = new Map(nodes.map(node => [node.id, node]));
const byGroup = new Map(groups.map(group => [group.id, group]));
const byChapter = new Map(chapters.map(chapter => [chapter.id, chapter]));
const screenPlural = new Intl.PluralRules('ru');
const screenCount = count => `${count} ${{ one: 'экран', few: 'экрана', many: 'экранов' }[screenPlural.select(count)] || 'экранов'}`;
const world = {
  width: Math.max(...groups.map(group => group.x + group.width)) + 100,
  height: Math.max(...groups.map(group => group.y + group.height)) + 100
};
const cards = new Map();
let zoom = .6, padX = 0, padY = 0;

canvas.style.width = world.width + 'px';
canvas.style.height = world.height + 'px';
svg.setAttribute('viewBox', `0 0 ${world.width} ${world.height}`);
canvas.style.transform = `scale(${zoom})`;

function prototypeRoute(node) {
  const params = new URLSearchParams({ screen: node.screen });
  if (node.variant) params.set('variant', node.variant);
  if (node.detail) params.set('detail', node.detail);
  return 'index.html?' + params;
}

for (const chapter of chapters) {
  const band = document.createElement('section');
  band.className = 'map-chapter';
  band.dataset.chapter = chapter.id;
  band.style.cssText = `left:${chapter.x}px;top:${chapter.y}px;width:${chapter.width}px;height:${chapter.height}px`;
  const code = document.createElement('span');
  code.textContent = chapter.code;
  const title = document.createElement('h2');
  title.textContent = chapter.title;
  band.append(code, title);
  canvas.append(band);
  $('groupNav').append(new Option(`Раздел ${chapter.code} · ${chapter.title}`, `chapter:${chapter.id}`));
}

for (const group of groups) {
  const panel = document.createElement('section');
  panel.className = 'map-group';
  panel.dataset.group = group.id;
  panel.style.cssText = `left:${group.x}px;top:${group.y}px;width:${group.width}px;height:${group.height}px`;
  const title = document.createElement('h2');
  title.textContent = group.title;
  const summary = document.createElement('p');
  summary.textContent = `${group.subtitle} · ${screenCount(group.ids.length)}`;
  panel.append(title, summary);
  canvas.append(panel);
  const option = new Option(group.title, group.id);
  $('groupNav').append(option);
}

for (const node of nodes) {
  const card = document.createElement('article');
  card.id = 'screen-' + node.id;
  card.className = 'map-node' + (node.primary ? ' primary' : '');
  card.dataset.id = node.id;
  card.style.left = node.x + 'px';
  card.style.top = node.y + 'px';
  const caption = document.createElement('div');
  caption.className = 'map-caption';
  caption.tabIndex = 0;
  caption.setAttribute('role', 'button');
  caption.setAttribute('aria-label', `Показать переходы экрана ${node.code || node.id}`);
  caption.addEventListener('click', () => focusNode(node.id));
  caption.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    focusNode(node.id);
  });
  card.addEventListener('focusin', event => {
    if (event.target !== actionToggle) setActiveSource(node.id);
  });
  const number = document.createElement('span');
  number.className = 'number';
  number.textContent = node.code || String(node.id).padStart(2, '0');
  const title = document.createElement('h3');
  title.textContent = node.title;
  const description = document.createElement('p');
  description.className = 'description';
  description.textContent = node.description || '';
  const source = document.createElement('span');
  source.className = 'source' + (node.kind === 'Figma' ? ' figma' : '');
  source.textContent = node.kind;
  const actionToggle = document.createElement('button');
  actionToggle.type = 'button';
  actionToggle.className = 'map-action-toggle';
  actionToggle.textContent = `Действия · ${node.actions.length}`;
  actionToggle.setAttribute('aria-label', `Показать ${node.actions.length} действий экрана ${node.code || node.id}`);
  actionToggle.setAttribute('aria-expanded', 'false');
  actionToggle.setAttribute('aria-controls', `map-actions-${node.id}`);
  actionToggle.addEventListener('click', () => activeSourceId === node.id ? setActiveSource(null) : focusNode(node.id));
  const phone = document.createElement('div');
  phone.className = 'map-phone';
  const shot = document.createElement('img');
  shot.src = `map-shots/${String(node.id).padStart(2, '0')}.png`;
  shot.alt = `Экран ${number.textContent}. ${node.title}`;
  const open = document.createElement('a');
  open.href = prototypeRoute(node);
  open.target = '_blank';
  open.rel = 'noopener';
  open.setAttribute('aria-label', `Открыть экран ${number.textContent} в прототипе`);
  phone.append(shot, open);
  caption.append(number, title, description, source);
  const branches = document.createElement('div');
  branches.className = 'map-branches';
  branches.id = `map-actions-${node.id}`;
  branches.setAttribute('aria-label', `Переходы экрана ${node.code || node.id}`);
  const branchHead = document.createElement('div');
  branchHead.className = 'map-branches-head';
  const branchTitle = document.createElement('strong');
  branchTitle.textContent = 'Действия этого экрана';
  const branchClose = document.createElement('button');
  branchClose.type = 'button';
  branchClose.textContent = '×';
  branchClose.setAttribute('aria-label', 'Скрыть действия');
  branchClose.addEventListener('click', () => setActiveSource(null));
  branchHead.append(branchTitle, branchClose);
  branches.append(branchHead);
  const branchList = document.createElement('div');
  branchList.className = 'map-branches-list';
  for (const [action, target, actionArea] of node.actions) {
    const targetNode = byId.get(target);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'map-branch';
    row.setAttribute('aria-label', `${action}. Перейти к ${targetNode.code}: ${targetNode.title}`);
    const actionName = document.createElement('span');
    actionName.className = 'map-branch-action';
    actionName.textContent = action;
    const destination = document.createElement('span');
    destination.className = 'map-branch-destination';
    destination.textContent = `↗ ${targetNode.code} · ${targetNode.title}`;
    row.append(actionName, destination);
    row.addEventListener('pointerenter', () => showLocalAction(node.id, actionArea));
    row.addEventListener('pointerleave', () => actionFrame.remove());
    row.addEventListener('focus', () => showLocalAction(node.id, actionArea));
    row.addEventListener('blur', () => actionFrame.remove());
    row.addEventListener('click', () => focusNode(target));
    branchList.append(row);
  }
  branches.append(branchList);
  card.append(caption, actionToggle, phone, branches);
  cards.set(node.id, card);
  canvas.append(card);
}

function nodeRect(id) {
  const card = cards.get(id);
  return { x: card.offsetLeft, y: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight };
}

const allTransitions = nodes.flatMap(node => node.actions
  .map(([action, target, actionArea]) => ({
    from: node.id,
    to: target,
    action,
    actionArea,
    label: `${node.code || node.id} → ${byId.get(target).code || target} · ${action} · ${byId.get(target).title}`
  })));
const mainRoutePairs = new Set((window.MASCOT_MAIN_ROUTES || []).map(([from, to]) => `${from}:${to}`));
const overviewTransitions = allTransitions
  .filter(transition => mainRoutePairs.has(`${transition.from}:${transition.to}`))
  .map(transition => ({ ...transition, route: true }));
const cardRects = new Map(nodes.map(node => [node.id, nodeRect(node.id)]));
let transitions = overviewTransitions;
window.drawScreenConnections(svg, transitions, cardRects);
$('mapStats').textContent = `${screenCount(nodes.length)} · ${chapters.length} раздела · ${groups.length} этапов`;

const actionFrame = document.createElement('span');
actionFrame.className = 'map-action-frame';
actionFrame.setAttribute('aria-hidden', 'true');
let hoveredLink = null;
let focusedLink = null;
let highlightedLink = null;
let activeSourceId = null;

function showLocalAction(from, actionArea) {
  actionFrame.remove();
  if (!actionArea) return;
  const [left, top, width, height] = actionArea.map(value => value * 100 + '%');
  Object.assign(actionFrame.style, { left, top, width, height });
  cards.get(from).querySelector('.map-phone').append(actionFrame);
}

function setActiveSource(id) {
  if (activeSourceId === id) return;
  const previousCard = cards.get(activeSourceId);
  previousCard?.classList.remove('active-source');
  previousCard?.querySelector('.map-action-toggle')?.setAttribute('aria-expanded', 'false');
  activeSourceId = id;
  const currentCard = cards.get(id);
  currentCard?.classList.add('active-source');
  currentCard?.querySelector('.map-action-toggle')?.setAttribute('aria-expanded', 'true');
  actionFrame.remove();
  hoveredLink = focusedLink = highlightedLink = null;
  transitions = overviewTransitions;
  window.drawScreenConnections(svg, transitions, cardRects);
  if (id == null) {
    delete svg.dataset.active;
  } else {
    svg.dataset.active = id;
    svg.querySelectorAll(`.map-link[data-from="${id}"]`).forEach(link => link.classList.add('is-source'));
  }
}

function highlightAction() {
  const link = hoveredLink || focusedLink;
  if (link === highlightedLink) return;
  highlightedLink?.classList.remove('is-highlighted');
  highlightedLink = link;
  if (!link) {
    actionFrame.remove();
    return;
  }
  const { from, actionArea } = transitions[Number(link.dataset.index)];
  if (!actionArea) {
    actionFrame.remove();
    link.classList.add('is-highlighted');
    return;
  }
  const [left, top, width, height] = actionArea.map(value => value * 100 + '%');
  Object.assign(actionFrame.style, { left, top, width, height });
  cards.get(from).querySelector('.map-phone').append(actionFrame);
  link.classList.add('is-highlighted');
}

svg.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  hoveredLink = event.target.closest('.map-link');
  highlightAction();
});
svg.addEventListener('pointerout', event => {
  hoveredLink = event.relatedTarget instanceof Element ? event.relatedTarget.closest('.map-link') : null;
  highlightAction();
});
svg.addEventListener('focusin', event => {
  focusedLink = event.target.closest('.map-link:focus-visible');
  highlightAction();
});
svg.addEventListener('focusout', () => {
  focusedLink = null;
  highlightAction();
});

function updateSize() {
  padX = viewport.clientWidth;
  padY = viewport.clientHeight;
  canvas.style.left = padX + 'px';
  canvas.style.top = padY + 'px';
  size.style.width = world.width * zoom + padX * 2 + 'px';
  size.style.height = world.height * zoom + padY * 2 + 'px';
}

function setZoom(next) {
  const cx = (viewport.scrollLeft + viewport.clientWidth / 2 - padX) / zoom;
  const cy = (viewport.scrollTop + viewport.clientHeight / 2 - padY) / zoom;
  zoom = Math.min(2.5, Math.max(.025, next));
  canvas.style.transform = `scale(${zoom})`;
  updateSize();
  viewport.scrollLeft = padX + cx * zoom - viewport.clientWidth / 2;
  viewport.scrollTop = padY + cy * zoom - viewport.clientHeight / 2;
  $('scale').textContent = Math.round(zoom * 100) + '%';
}

function fitRect(rect) {
  const top = document.querySelector('.map-header').getBoundingClientRect().bottom + 18;
  const bottom = 24;
  setZoom(Math.min(.8, Math.max(40, viewport.clientWidth - 64) / rect.width,
    Math.max(40, viewport.clientHeight - top - bottom) / rect.height));
  viewport.scrollLeft = padX + (rect.x + rect.width / 2) * zoom - viewport.clientWidth / 2;
  viewport.scrollTop = padY + (rect.y + rect.height / 2) * zoom - (top + viewport.clientHeight - bottom) / 2;
}

function focusGroup(id) {
  canvas.querySelector('.map-node.selected')?.classList.remove('selected');
  setActiveSource(null);
  if (id) {
    let rect = byGroup.get(id);
    if (id.startsWith('chapter:')) {
      const chapter = byChapter.get(id.slice(8));
      if (chapter) {
        const members = chapter.groups.map(groupId => byGroup.get(groupId)).filter(Boolean);
        const right = Math.max(...members.map(group => group.x + group.width));
        const bottom = Math.max(...members.map(group => group.y + group.height));
        rect = { x: chapter.x, y: chapter.y, width: right - chapter.x, height: bottom - chapter.y };
      }
    }
    if (rect) fitRect(rect);
  }
  else {
    $('groupNav').value = '';
    fitRect({ x: 15, y: 15, width: world.width - 30, height: world.height - 30 });
  }
}

function focusNode(id) {
  const rect = cardRects.get(id);
  if (!rect) return;
  canvas.querySelector('.map-node.selected')?.classList.remove('selected');
  cards.get(id).classList.add('selected');
  setActiveSource(id);
  $('groupNav').value = byId.get(id).group;
  fitRect({ x: rect.x - 45, y: rect.y - 60, width: 500, height: Math.max(560, rect.height + 120) });
}

$('groupNav').onchange = event => focusGroup(event.target.value);
$('minus').onclick = () => setZoom(zoom / 1.2);
$('plus').onclick = () => setZoom(zoom * 1.2);
$('scale').onclick = () => setZoom(1);
$('fit').onclick = () => focusGroup('');
svg.addEventListener('click', event => {
  const link = event.target.closest('.map-link');
  if (!link) return;
  event.preventDefault();
  focusNode(Number(link.dataset.to));
});

let pan = null;
viewport.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('a,button,select,.map-caption')) return;
  pan = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', event => {
  if (!pan) return;
  viewport.scrollLeft = pan.left - (event.clientX - pan.x);
  viewport.scrollTop = pan.top - (event.clientY - pan.y);
});
for (const event of ['pointerup', 'pointercancel']) {
  viewport.addEventListener(event, () => {
    pan = null;
    viewport.classList.remove('dragging');
  });
}
viewport.addEventListener('wheel', event => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  setZoom(zoom * Math.exp(-event.deltaY * .006));
}, { passive: false });
window.addEventListener('resize', () => focusGroup($('groupNav').value));

updateSize();
focusGroup('');
