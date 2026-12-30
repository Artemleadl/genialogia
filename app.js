(() => {
  'use strict';

  const CARD_W = 236;
  const CARD_H = 114;
  const SPOUSE_GAP = 26;
  const BLOCK_GAP = 36;
  const GEN_HEIGHT = 196;
  const STAGE_PAD_X = 90;
  const STAGE_PAD_Y = 56;

  const GEN_LABELS = {
    '-9': 'Поколение −9 · Прапрапрапрапрапрадеды',
    '-8': 'Поколение −8 · Прапрапрапрапрадеды',
    '-7': 'Поколение −7 · Прапрапрапрадеды',
    '-6': 'Поколение −6 · Прапрапрадеды',
    '-5': 'Поколение −5 · Прапрадеды',
    '-4': 'Поколение −4 · Прадеды и прабабушки',
    '-3': 'Поколение −3 · Деды и бабушки',
    '-2': 'Поколение −2 · Родители родителей'
  };

  const CONF_META = {
    confirmed: { short: 'Д', label: 'Подтверждено документом', cls: 'conf-confirmed' },
    probable: { short: 'С', label: 'Семейные данные / вероятно', cls: 'conf-probable' },
    family: { short: 'С', label: 'Семейная схема', cls: 'conf-family' },
    hypothesis: { short: '?', label: 'Гипотеза', cls: 'conf-hypothesis' },
    rejected: { short: '✕', label: 'Отклонено', cls: 'conf-rejected' }
  };

  const state = {
    data: null,
    personsById: new Map(),
    parentsOf: new Map(),
    childrenOf: new Map(),
    branchOf: new Map(),
    connectedIds: new Set(),
    directAncestorIds: new Set(),
    expandedParents: new Set(),
    treeScope: 'direct', // 'direct' | 'all'
    publicMode: false,
    activeBranch: 'all',
    activeView: 'tree',
    highlightedId: null,
    highlightMediaOnly: false,
    layout: null,
    zoom: 1,
    panX: 0,
    panY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0
  };

  const els = {
    metaSummary: document.getElementById('meta-summary'),
    countTree: document.getElementById('count-tree'),
    countDirectory: document.getElementById('count-directory'),
    countHypotheses: document.getElementById('count-hypotheses'),
    tabBtns: document.querySelectorAll('.tab-btn'),
    viewPanels: document.querySelectorAll('.view-panel'),
    searchInput: document.getElementById('global-search'),
    searchResults: document.getElementById('search-results'),
    publicToggle: document.getElementById('public-mode-toggle'),
    themeToggle: document.getElementById('theme-toggle'),
    branchChips: document.querySelectorAll('.branch-filters .chip'),
    scopeBtns: document.querySelectorAll('.scope-btn'),
    chipMarkelov: document.getElementById('chip-markelov'),
    chipPaternal: document.getElementById('chip-paternal'),
    mediaHighlightBtn: document.getElementById('media-highlight-btn'),
    clearHighlightBtn: document.getElementById('clear-highlight-btn'),
    canvasViewport: document.getElementById('canvas-viewport'),
    canvasStage: document.getElementById('canvas-stage'),
    generationGuides: document.getElementById('generation-guides'),
    treeEdges: document.getElementById('tree-edges'),
    treeNodes: document.getElementById('tree-nodes'),
    zoomIn: document.getElementById('zoom-in'),
    zoomOut: document.getElementById('zoom-out'),
    zoomFit: document.getElementById('zoom-fit'),
    zoomLevel: document.getElementById('zoom-level'),
    dirConfidence: document.getElementById('dir-confidence'),
    dirScope: document.getElementById('dir-scope'),
    dirStats: document.getElementById('dir-stats'),
    directoryGrid: document.getElementById('directory-grid'),
    hypothesesContainer: document.getElementById('hypotheses-container'),
    placesContainer: document.getElementById('places-container'),
    storyContainer: document.getElementById('story-container'),
    countPlaces: document.getElementById('count-places'),
    dialog: document.getElementById('person-dialog'),
    dialogBadges: document.getElementById('dialog-badges'),
    dialogName: document.getElementById('dialog-person-name'),
    dialogRole: document.getElementById('dialog-person-role'),
    dialogBody: document.getElementById('dialog-body'),
    btnFocusTree: document.getElementById('btn-focus-tree'),
    lightbox: document.getElementById('media-lightbox'),
    lightboxImg: document.getElementById('lightbox-img'),
    lightboxTitle: document.getElementById('lightbox-title'),
    lightboxCaption: document.getElementById('lightbox-caption'),
    lightboxSource: document.getElementById('lightbox-source'),
    lightboxRecordBadge: document.getElementById('lightbox-record-badge'),
    lightboxDrawBtn: document.getElementById('lightbox-draw-btn'),
    lightboxZoomBtn: document.getElementById('lightbox-zoom-btn'),
    lightboxStage: document.getElementById('lightbox-stage'),
    lightboxFrame: document.getElementById('lightbox-frame'),
    lightboxHighlightBox: document.getElementById('lightbox-highlight-box')
  };

  const HIGHLIGHT_STORAGE_KEY = 'genialogia-scan-highlights-v1';
  let currentLightboxFile = null;
  let isDrawMode = false;

  function loadSavedHighlight(file) {
    try {
      const map = JSON.parse(localStorage.getItem(HIGHLIGHT_STORAGE_KEY) || '{}');
      return map[file] || null;
    } catch {
      return null;
    }
  }

  function saveHighlight(file, box) {
    try {
      const map = JSON.parse(localStorage.getItem(HIGHLIGHT_STORAGE_KEY) || '{}');
      map[file] = box;
      localStorage.setItem(HIGHLIGHT_STORAGE_KEY, JSON.stringify(map));
    } catch {}
  }

  function applyHighlightBox(h) {
    if (!els.lightboxHighlightBox) return;
    if (h && typeof h.x === 'number' && typeof h.y === 'number') {
      els.lightboxHighlightBox.style.left = `${h.x}%`;
      els.lightboxHighlightBox.style.top = `${h.y}%`;
      els.lightboxHighlightBox.style.width = `${h.w || 30}%`;
      els.lightboxHighlightBox.style.height = `${h.h || 12}%`;
      els.lightboxHighlightBox.hidden = false;
    } else {
      els.lightboxHighlightBox.hidden = true;
    }
  }

  function extractRecordMarker(item) {
    const text = `${item?.title || ''} ${item?.caption || ''}`;
    const m = text.match(/(№\s*\d+|строк[аи]\s*\d+)/i);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  }

  function openLightbox(item) {
    if (!els.lightbox || !item?.file) return;
    currentLightboxFile = item.file;
    isDrawMode = false;
    if (els.lightboxDrawBtn) els.lightboxDrawBtn.classList.remove('is-active');
    if (els.lightboxStage) els.lightboxStage.classList.remove('is-drawing');

    els.lightboxImg.src = item.file;
    els.lightboxImg.alt = item.title || '';
    els.lightboxTitle.textContent = item.title || 'Архивный снимок';
    els.lightboxCaption.textContent = item.caption || '';

    const marker = extractRecordMarker(item);
    if (els.lightboxRecordBadge) {
      if (marker) {
        els.lightboxRecordBadge.textContent = `Найти на листе: ${marker}`;
        els.lightboxRecordBadge.hidden = false;
      } else {
        els.lightboxRecordBadge.hidden = true;
      }
    }

    if (els.lightboxStage) {
      els.lightboxStage.classList.remove('is-zoomed');
    }
    if (els.lightboxZoomBtn) {
      els.lightboxZoomBtn.textContent = 'Крупнее 1:1';
    }

    applyHighlightBox(loadSavedHighlight(item.file) || item.highlight || null);

    if (item.source) {
      els.lightboxSource.href = item.source;
      els.lightboxSource.hidden = false;
    } else {
      els.lightboxSource.hidden = true;
    }
    if (!els.lightbox.open) {
      els.lightbox.showModal();
    }
  }

  if (els.lightboxDrawBtn && els.lightboxFrame) {
    els.lightboxDrawBtn.addEventListener('click', () => {
      isDrawMode = !isDrawMode;
      els.lightboxDrawBtn.classList.toggle('is-active', isDrawMode);
      if (els.lightboxStage) els.lightboxStage.classList.toggle('is-drawing', isDrawMode);
    });

    let drawStart = null;
    els.lightboxFrame.addEventListener('pointerdown', (e) => {
      if (!isDrawMode || !currentLightboxFile) return;
      e.preventDefault();
      const rect = els.lightboxFrame.getBoundingClientRect();
      drawStart = {
        x: ((e.clientX - rect.left) / rect.width) * 100,
        y: ((e.clientY - rect.top) / rect.height) * 100,
        rect
      };
      els.lightboxFrame.setPointerCapture(e.pointerId);
    });

    els.lightboxFrame.addEventListener('pointermove', (e) => {
      if (!drawStart) return;
      const curX = Math.max(0, Math.min(100, ((e.clientX - drawStart.rect.left) / drawStart.rect.width) * 100));
      const curY = Math.max(0, Math.min(100, ((e.clientY - drawStart.rect.top) / drawStart.rect.height) * 100));
      const box = {
        x: Math.min(drawStart.x, curX),
        y: Math.min(drawStart.y, curY),
        w: Math.max(2, Math.abs(curX - drawStart.x)),
        h: Math.max(2, Math.abs(curY - drawStart.y))
      };
      applyHighlightBox(box);
    });

    els.lightboxFrame.addEventListener('pointerup', (e) => {
      if (!drawStart) return;
      const curX = Math.max(0, Math.min(100, ((e.clientX - drawStart.rect.left) / drawStart.rect.width) * 100));
      const curY = Math.max(0, Math.min(100, ((e.clientY - drawStart.rect.top) / drawStart.rect.height) * 100));
      const box = {
        x: Math.round(Math.min(drawStart.x, curX) * 10) / 10,
        y: Math.round(Math.min(drawStart.y, curY) * 10) / 10,
        w: Math.round(Math.max(3, Math.abs(curX - drawStart.x)) * 10) / 10,
        h: Math.round(Math.max(3, Math.abs(curY - drawStart.y)) * 10) / 10
      };
      drawStart = null;
      saveHighlight(currentLightboxFile, box);
      applyHighlightBox(box);
      isDrawMode = false;
      els.lightboxDrawBtn.classList.remove('is-active');
      if (els.lightboxStage) els.lightboxStage.classList.remove('is-drawing');
    });
  }

  if (els.lightboxZoomBtn) {
    els.lightboxZoomBtn.addEventListener('click', () => {
      if (!els.lightboxStage) return;
      const zoomed = els.lightboxStage.classList.toggle('is-zoomed');
      els.lightboxZoomBtn.textContent = zoomed ? 'Вместить' : 'Крупнее 1:1';
    });
  }

  if (els.mediaHighlightBtn) {
    els.mediaHighlightBtn.addEventListener('click', () => {
      state.highlightMediaOnly = !state.highlightMediaOnly;
      if (state.highlightMediaOnly) {
        state.highlightedId = null;
      }
      els.mediaHighlightBtn.classList.toggle('is-active', state.highlightMediaOnly);
      applyHighlight();
    });
  }

  async function loadData() {
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('./people.json', { cache: 'no-store' });
        if (res.ok) {
          return await res.json();
        }
      } catch {
        // Fallback to embedded data.js
      }
    }
    if (window.GENEALOGY_DATA) {
      return window.GENEALOGY_DATA;
    }
    throw new Error('Не удалось загрузить people.json');
  }

  function buildGraph(data) {
    state.data = data;
    state.personsById.clear();
    state.parentsOf.clear();
    state.childrenOf.clear();
    state.connectedIds.clear();
    state.branchOf.clear();

    for (const p of data.persons) {
      state.personsById.set(p.id, p);
      state.parentsOf.set(p.id, []);
      state.childrenOf.set(p.id, []);
    }

    for (const r of data.relations) {
      if (!state.personsById.has(r.parent) || !state.personsById.has(r.child)) continue;
      state.parentsOf.get(r.child).push({ id: r.parent, evidence: r.evidence, source: r.source });
      state.childrenOf.get(r.parent).push({ id: r.child, evidence: r.evidence, source: r.source });
      state.connectedIds.add(r.parent);
      state.connectedIds.add(r.child);
    }

    // Compute direct ancestors from Gen -2 roots
    state.directAncestorIds.clear();
    const q = ['vladimir-potapov', 'lidiya-makarova', 'rudelfina'];
    while (q.length) {
      const cur = q.shift();
      if (!state.personsById.has(cur) || state.directAncestorIds.has(cur)) continue;
      state.directAncestorIds.add(cur);
      for (const p of state.parentsOf.get(cur) || []) {
        q.push(p.id);
      }
    }

    classifyBranches();
  }

  function classifyBranches() {
    const seeds = [
      { id: 'rudelfina', branch: 'markelov' },
      { id: 'ivan-makarov', branch: 'makarov' },
      { id: 'mariya-danilova', branch: 'makarov' },
      { id: 'lidiya-makarova', branch: 'makarov' },
      { id: 'sofya-kuznetsova', branch: 'kuznetsov' },
      { id: 'mihail-potapov', branch: 'potapov' },
      { id: 'vladimir-potapov', branch: 'potapov' }
    ];

    const markAncestorsAndDescendants = (startId, branch) => {
      const q = [startId];
      const visited = new Set();
      while (q.length) {
        const cur = q.shift();
        if (visited.has(cur)) continue;
        visited.add(cur);
        if (!state.branchOf.has(cur)) {
          state.branchOf.set(cur, branch);
        }
        for (const p of state.parentsOf.get(cur) || []) {
          if (!visited.has(p.id)) q.push(p.id);
        }
        // Also mark siblings (children of parents)
        for (const p of state.parentsOf.get(cur) || []) {
          for (const ch of state.childrenOf.get(p.id) || []) {
            if (!visited.has(ch.id) && ch.id !== 'vladimir-potapov') {
              q.push(ch.id);
            }
          }
        }
      }
    };

    for (const s of seeds) {
      if (state.personsById.has(s.id)) {
        markAncestorsAndDescendants(s.id, s.branch);
      }
    }

    // Fallback by surname / note for any remaining persons
    for (const p of state.data.persons) {
      if (state.branchOf.has(p.id)) continue;
      const text = `${p.display} ${p.role || ''} ${p.note || ''}`.toLowerCase();
      if (text.includes('маркел') || text.includes('землянц') || text.includes('родионов') || text.includes('ткачёв') || text.includes('беляев') || text.includes('бобрик') || text.includes('трофим') || text.includes('усинц')) {
        state.branchOf.set(p.id, 'markelov');
      } else if (text.includes('макаров') || text.includes('данилов')) {
        state.branchOf.set(p.id, 'makarov');
      } else if (text.includes('кузнецов') || text.includes('чеботарев') || text.includes('турутин')) {
        state.branchOf.set(p.id, 'kuznetsov');
      } else {
        state.branchOf.set(p.id, 'potapov');
      }
    }
  }

  function isVisibleInCurrentMode(person) {
    const branch = state.branchOf.get(person.id);
    if (state.publicMode && branch === 'markelov') return false;
    return true;
  }

  function isVisibleInTree(person) {
    if (!isVisibleInCurrentMode(person)) return false;
    if (!state.connectedIds.has(person.id)) return false;
    if (state.activeBranch !== 'all') {
      const b = state.branchOf.get(person.id);
      if (state.activeBranch === 'paternal') {
        if (b !== 'markelov') return false;
      } else if (state.activeBranch === 'maternal') {
        if (b === 'markelov') return false;
      } else if (b !== state.activeBranch) {
        return false;
      }
    }
    if (state.treeScope === 'direct') {
      if (state.directAncestorIds.has(person.id)) return true;
      // Also show if any of their parents is expanded
      const hasExpandedParent = (state.parentsOf.get(person.id) || []).some(p => state.expandedParents.has(p.id));
      return hasExpandedParent;
    }
    return true;
  }

  function formatYear(dateStr) {
    if (!dateStr) return '?';
    const m = /^(\d{4})/.exec(dateStr);
    return m ? m[1] : dateStr;
  }

  function formatFullDate(obj) {
    if (!obj || !obj.date) return 'неизвестно';
    const parts = obj.date.split('-');
    let formatted = obj.date;
    if (parts.length === 3) {
      formatted = `${parts[2]}.${parts[1]}.${parts[0]}`;
    } else if (parts.length === 2) {
      formatted = `${parts[1]}.${parts[0]}`;
    }
    const tags = [];
    if (obj.calendar === 'старый стиль') tags.push('ст. ст.');
    if (obj.approx) tags.push('прибл.');
    if (obj.date_if_new_style) tags.push(`иначе ${obj.date_if_new_style}`);
    return tags.length ? `${formatted} (${tags.join(', ')})` : formatted;
  }

  function computeTreeLayout() {
    const visiblePersons = state.data.persons.filter(isVisibleInTree);
    const visibleSet = new Set(visiblePersons.map(p => p.id));

    // Group by generation
    const gensMap = new Map();
    for (const p of visiblePersons) {
      const g = p.generation ?? -2;
      if (!gensMap.has(g)) gensMap.set(g, []);
      gensMap.get(g).push(p);
    }
    const gens = Array.from(gensMap.keys()).sort((a, b) => a - b); // -8 .. -2

    // Build partner edges within visibleSet
    const partnerAdj = new Map();
    const addPartner = (a, b) => {
      if (!visibleSet.has(a) || !visibleSet.has(b) || a === b) return;
      if (!partnerAdj.has(a)) partnerAdj.set(a, new Set());
      if (!partnerAdj.has(b)) partnerAdj.set(b, new Set());
      partnerAdj.get(a).add(b);
      partnerAdj.get(b).add(a);
    };

    // Couples from shared children
    const unionMap = new Map(); // key: sorted parent ids joined by '|' -> { parents: [], children: [] }
    for (const childId of visibleSet) {
      const ps = (state.parentsOf.get(childId) || [])
        .map(x => x.id)
        .filter(pid => visibleSet.has(pid));
      if (ps.length === 0) continue;
      if (ps.length === 2) {
        addPartner(ps[0], ps[1]);
      }
      const key = [...ps].sort().join('|');
      if (!unionMap.has(key)) {
        unionMap.set(key, { key, parents: [...ps].sort(), children: [] });
      }
      unionMap.get(key).children.push(childId);
    }

    // Also group spouses in same generation into blocks
    const blocksByGen = new Map();
    const personBlock = new Map();

    for (const g of gens) {
      const list = gensMap.get(g);
      const seen = new Set();
      const blocks = [];

      for (const p of list) {
        if (seen.has(p.id)) continue;
        // Connected component of partners in same generation
        const comp = [];
        const q = [p.id];
        seen.add(p.id);
        while (q.length) {
          const cur = q.shift();
          comp.push(cur);
          for (const nb of partnerAdj.get(cur) || []) {
            if (!seen.has(nb) && (state.personsById.get(nb).generation ?? -2) === g) {
              seen.add(nb);
              q.push(nb);
            }
          }
        }
        // If 3 people (e.g. Aleksandr + 2 wives), put the shared hub in the middle
        if (comp.length === 3) {
          comp.sort((a, b) => (partnerAdj.get(b)?.size || 0) - (partnerAdj.get(a)?.size || 0));
          const hub = comp[0];
          comp.splice(0, 1);
          comp.splice(1, 0, hub);
        } else if (comp.length === 2) {
          // Order consistently: Potapov/Kuznetsov/Makarov/Markelov order
          const branchOrder = { potapov: 0, kuznetsov: 1, makarov: 2, markelov: 3 };
          comp.sort((a, b) => (branchOrder[state.branchOf.get(a)] ?? 9) - (branchOrder[state.branchOf.get(b)] ?? 9));
        }

        const block = {
          id: comp.join('+'),
          gen: g,
          members: comp,
          x: 0,
          width: comp.length * CARD_W + (comp.length - 1) * SPOUSE_GAP
        };
        blocks.push(block);
        for (const m of comp) personBlock.set(m, block);
      }
      blocksByGen.set(g, blocks);
    }

    // Initial ordering at bottom-most generation
    const posX = new Map();
    const assignInitialGen = (g) => {
      const blocks = blocksByGen.get(g) || [];
      const branchOrder = { potapov: 0, kuznetsov: 1, makarov: 2, markelov: 3 };
      blocks.sort((a, b) => {
        const ba = branchOrder[state.branchOf.get(a.members[0])] ?? 9;
        const bb = branchOrder[state.branchOf.get(b.members[0])] ?? 9;
        return ba - bb;
      });
      let curX = STAGE_PAD_X;
      for (const blk of blocks) {
        blk.x = curX;
        blk.members.forEach((m, idx) => {
          posX.set(m, curX + idx * (CARD_W + SPOUSE_GAP));
        });
        curX += blk.width + BLOCK_GAP;
      }
    };

    const resolveOverlaps = (blocks) => {
      blocks.sort((a, b) => a.x - b.x);
      let cursor = STAGE_PAD_X;
      for (const blk of blocks) {
        if (blk.x < cursor) blk.x = cursor;
        blk.members.forEach((m, idx) => {
          posX.set(m, blk.x + idx * (CARD_W + SPOUSE_GAP));
        });
        cursor = blk.x + blk.width + BLOCK_GAP;
      }
    };

    if (gens.length > 0) {
      assignInitialGen(gens[gens.length - 1]);

      // Bottom-up barycenter pass (from children to parents)
      for (let i = gens.length - 2; i >= 0; i--) {
        const g = gens[i];
        const blocks = blocksByGen.get(g);
        for (const blk of blocks) {
          const childXs = [];
          for (const m of blk.members) {
            for (const ch of state.childrenOf.get(m) || []) {
              if (posX.has(ch.id)) childXs.push(posX.get(ch.id) + CARD_W / 2);
            }
          }
          if (childXs.length) {
            const avg = childXs.reduce((s, v) => s + v, 0) / childXs.length;
            blk.x = avg - blk.width / 2;
          } else {
            blk.x = STAGE_PAD_X;
          }
        }
        resolveOverlaps(blocks);
      }

      // Top-down refinement pass (center children under parents)
      for (let i = 1; i < gens.length; i++) {
        const g = gens[i];
        const blocks = blocksByGen.get(g);
        for (const blk of blocks) {
          const parentXs = [];
          for (const m of blk.members) {
            for (const pr of state.parentsOf.get(m) || []) {
              if (posX.has(pr.id)) parentXs.push(posX.get(pr.id) + CARD_W / 2);
            }
          }
          if (parentXs.length) {
            const avg = parentXs.reduce((s, v) => s + v, 0) / parentXs.length;
            blk.x = avg - blk.width / 2;
          }
        }
        resolveOverlaps(blocks);
      }
    }

    // Compute final coordinates
    const nodePos = new Map();
    let maxX = 800;
    const minGen = gens.length ? gens[0] : -8;
    for (const g of gens) {
      const y = STAGE_PAD_Y + (g - minGen) * GEN_HEIGHT;
      for (const blk of blocksByGen.get(g)) {
        blk.members.forEach((m, idx) => {
          const x = blk.x + idx * (CARD_W + SPOUSE_GAP);
          nodePos.set(m, { x, y, gen: g });
          if (x + CARD_W + STAGE_PAD_X > maxX) maxX = x + CARD_W + STAGE_PAD_X;
        });
      }
    }
    const maxY = STAGE_PAD_Y + Math.max(1, gens.length) * GEN_HEIGHT + 60;

    return { gens, minGen, nodePos, unionMap, partnerAdj, maxX, maxY };
  }

  function renderTree() {
    const layout = computeTreeLayout();
    state.layout = layout;
    const { gens, minGen, nodePos, unionMap, maxX, maxY } = layout;

    els.canvasStage.style.width = `${maxX}px`;
    els.canvasStage.style.height = `${maxY}px`;

    // Generation bands
    els.generationGuides.innerHTML = '';
    for (const g of gens) {
      const y = STAGE_PAD_Y + (g - minGen) * GEN_HEIGHT - 22;
      const band = document.createElement('div');
      band.className = 'gen-band';
      band.style.top = `${y}px`;
      band.style.width = `${maxX}px`;
      band.style.height = `${GEN_HEIGHT}px`;
      const label = document.createElement('span');
      label.className = 'gen-label';
      label.textContent = GEN_LABELS[String(g)] || `Поколение ${g}`;
      band.appendChild(label);
      els.generationGuides.appendChild(band);
    }

    // Edges SVG
    const svgNS = 'http://www.w3.org/2000/svg';
    els.treeEdges.setAttribute('width', String(maxX));
    els.treeEdges.setAttribute('height', String(maxY));
    els.treeEdges.innerHTML = '';

    // Orthogonal bus-line edges
    const unions = Array.from(unionMap.values());
    const genBusCounter = new Map();

    for (const union of unions) {
      const pCoords = union.parents.map(pid => nodePos.get(pid)).filter(Boolean);
      if (!pCoords.length) continue;

      let unionX, unionY;
      if (pCoords.length === 2) {
        pCoords.sort((a, b) => a.x - b.x);
        const leftRightEdge = pCoords[0].x + CARD_W;
        const rightLeftEdge = pCoords[1].x;
        unionX = (leftRightEdge + rightLeftEdge) / 2;
        unionY = pCoords[0].y + CARD_H / 2;

        // Spouse horizontal line
        const spouseLine = document.createElementNS(svgNS, 'line');
        spouseLine.setAttribute('x1', String(leftRightEdge));
        spouseLine.setAttribute('y1', String(unionY));
        spouseLine.setAttribute('x2', String(rightLeftEdge));
        spouseLine.setAttribute('y2', String(unionY));
        spouseLine.classList.add('edge-spouse');
        spouseLine.dataset.nodes = union.parents.join(',');
        els.treeEdges.appendChild(spouseLine);

        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(unionX));
        dot.setAttribute('cy', String(unionY));
        dot.setAttribute('r', '4.5');
        dot.classList.add('union-node');
        els.treeEdges.appendChild(dot);
      } else {
        unionX = pCoords[0].x + CARD_W / 2;
        unionY = pCoords[0].y + CARD_H;
      }

      const parentGen = pCoords[0].gen;
      const busIdx = genBusCounter.get(parentGen) || 0;
      genBusCounter.set(parentGen, busIdx + 1);

      const childNodes = union.children
        .map(cid => ({ id: cid, pos: nodePos.get(cid) }))
        .filter(item => item.pos);

      if (!childNodes.length) continue;

      const minChildY = Math.min(...childNodes.map(c => c.pos.y));
      const baseGapTop = pCoords[0].y + CARD_H + 14;
      const baseGapBot = minChildY - 14;
      const busY = baseGapTop + ((busIdx % 5) * ((baseGapBot - baseGapTop) / 5));

      for (const { id: childId, pos: cPos } of childNodes) {
        const cx = cPos.x + CARD_W / 2;
        const cy = cPos.y;
        const r = Math.min(8, Math.abs(cx - unionX) / 2, Math.abs(busY - unionY) / 2, Math.abs(cy - busY) / 2);

        let d;
        if (Math.abs(cx - unionX) < 2) {
          d = `M ${unionX} ${unionY} L ${cx} ${cy}`;
        } else {
          const dir = cx > unionX ? 1 : -1;
          d = [
            `M ${unionX} ${unionY}`,
            `L ${unionX} ${busY - r}`,
            `Q ${unionX} ${busY} ${unionX + dir * r} ${busY}`,
            `L ${cx - dir * r} ${busY}`,
            `Q ${cx} ${busY} ${cx} ${busY + r}`,
            `L ${cx} ${cy}`
          ].join(' ');
        }

        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', d);
        path.classList.add('edge-path');

        const rels = (state.parentsOf.get(childId) || []).filter(rel => union.parents.includes(rel.id));
        const hasDoc = rels.some(rel => rel.evidence === 'document');
        const childObj = state.personsById.get(childId);
        if (childObj?.confidence === 'hypothesis') {
          path.classList.add('edge-hypothesis');
        } else if (!hasDoc) {
          path.classList.add('edge-family');
        }

        path.dataset.nodes = [...union.parents, childId].join(',');
        els.treeEdges.appendChild(path);
      }
    }

    // Cards
    els.treeNodes.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const [pid, pos] of nodePos.entries()) {
      const p = state.personsById.get(pid);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'person-card';
      if (p.confidence === 'hypothesis') card.classList.add('is-hypothesis');
      if (p.photo || p.scans?.length) card.classList.add('has-media');
      card.dataset.id = pid;
      card.dataset.branch = state.branchOf.get(pid) || 'potapov';
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;

      const conf = CONF_META[p.confidence] || CONF_META.probable;
      const bYear = formatYear(p.birth?.date);
      const dYear = p.death?.date ? formatYear(p.death.date) : null;
      const years = dYear ? `${bYear} – ${dYear}` : (bYear !== '?' ? `р. ${bYear}` : 'даты неизвестны');
      const isOldStyle = p.birth?.calendar === 'старый стиль';
      const srcCount = p.sources?.length || 0;
      const scanCount = p.scans?.length || 0;
      const allChildren = state.childrenOf.get(pid) || [];
      const hiddenCollateralCount = state.treeScope === 'direct'
        ? allChildren.filter(ch => !state.directAncestorIds.has(ch.id)).length
        : 0;
      const isExpanded = state.expandedParents.has(pid);

      card.innerHTML = `
        <div class="card-top">
          <span class="card-role">${escapeHtml(p.role || 'предок')}</span>
          <span class="card-badges-right">
            ${(p.photo || scanCount) ? `<span class="badge-media" title="Есть фото или архивные сканы">📷 ${p.photo ? (scanCount + 1) : scanCount}</span>` : ''}
            <span class="badge-conf ${conf.cls}" title="${escapeHtml(conf.label)}">${conf.short}</span>
          </span>
        </div>
        <div class="card-head-row">
          ${p.photo ? `<img class="card-avatar" src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.display)}" loading="lazy">` : ''}
          <div class="card-head-text">
            <h3 class="card-name">${escapeHtml(p.display)}</h3>
            <div class="card-dates">
              <span>${escapeHtml(years)}</span>
              ${isOldStyle ? '<span class="tag-os" title="Старый стиль">ст. ст.</span>' : ''}
            </div>
          </div>
        </div>
        ${p.birth?.place ? `<div class="card-place" title="${escapeHtml(p.birth.place)}">${escapeHtml(p.birth.place)}</div>` : ''}
        ${(srcCount || scanCount || hiddenCollateralCount) ? `
          <div class="card-footer">
            <span>${scanCount ? `Фото/сканов: ${scanCount}` : (srcCount ? `Источников: ${srcCount}` : '')}</span>
            ${hiddenCollateralCount ? `<span class="card-expand-pill" role="button" tabindex="0" data-expand-id="${escapeHtml(pid)}">${isExpanded ? 'Скрыть детей' : `+${hiddenCollateralCount} в семье`}</span>` : ''}
          </div>
        ` : ''}
      `;

      const expandBtn = card.querySelector('[data-expand-id]');
      if (expandBtn) {
        expandBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (state.expandedParents.has(pid)) {
            state.expandedParents.delete(pid);
          } else {
            state.expandedParents.add(pid);
          }
          renderTree();
        });
      }

      card.addEventListener('click', () => openPersonDialog(pid));
      frag.appendChild(card);
    }
    els.treeNodes.appendChild(frag);
    applyHighlight();
  }

  function applyHighlight() {
    const id = state.highlightedId;
    els.clearHighlightBtn.hidden = !id && !state.highlightMediaOnly;
    if (els.mediaHighlightBtn) {
      els.mediaHighlightBtn.classList.toggle('is-active', state.highlightMediaOnly);
    }

    const cards = els.treeNodes.querySelectorAll('.person-card');
    const edges = els.treeEdges.querySelectorAll('.edge-path, .edge-spouse');

    if (state.highlightMediaOnly && !id) {
      cards.forEach(c => {
        const p = state.personsById.get(c.dataset.id);
        const hasMedia = Boolean(p && (p.photo || p.scans?.length));
        c.classList.toggle('is-highlighted', hasMedia);
        c.classList.toggle('is-dimmed', !hasMedia);
      });
      edges.forEach(e => {
        e.classList.remove('is-highlighted');
        e.classList.add('is-dimmed');
      });
      return;
    }

    if (!id) {
      cards.forEach(c => c.classList.remove('is-dimmed', 'is-highlighted'));
      edges.forEach(e => e.classList.remove('is-dimmed', 'is-highlighted'));
      return;
    }

    const related = new Set([id]);
    // Collect all ancestors and all descendants
    const walkUp = (cur) => {
      for (const p of state.parentsOf.get(cur) || []) {
        if (!related.has(p.id)) {
          related.add(p.id);
          walkUp(p.id);
        }
      }
    };
    const walkDown = (cur) => {
      for (const ch of state.childrenOf.get(cur) || []) {
        if (!related.has(ch.id)) {
          related.add(ch.id);
          walkDown(ch.id);
        }
      }
    };
    walkUp(id);
    walkDown(id);

    cards.forEach(c => {
      const cid = c.dataset.id;
      c.classList.toggle('is-highlighted', cid === id);
      c.classList.toggle('is-dimmed', !related.has(cid));
    });

    edges.forEach(e => {
      const nodes = (e.dataset.nodes || '').split(',');
      const active = nodes.length > 0 && nodes.every(n => related.has(n));
      e.classList.toggle('is-highlighted', active);
      e.classList.toggle('is-dimmed', !active);
    });
  }

  function fitTreeToView(forceFullFit = false) {
    if (!state.layout) return;
    const vw = els.canvasViewport.clientWidth;
    const vh = els.canvasViewport.clientHeight;
    if (!vw || !vh) return;
    const { maxX, maxY } = state.layout;
    const fitScale = Math.min(vw / maxX, vh / maxY, 1) * 0.92;
    if (forceFullFit) {
      state.zoom = Math.max(0.2, Math.min(1.4, fitScale));
      state.panX = (vw - maxX * state.zoom) / 2;
      state.panY = Math.max(16, (vh - maxY * state.zoom) / 2);
    } else {
      // Keep text comfortably readable on initial load (at least 68%)
      state.zoom = Math.max(0.68, Math.min(1.1, fitScale));
      const anchor = state.layout.nodePos.get('mihail-potapov')
        || state.layout.nodePos.get('vladimir-potapov')
        || Array.from(state.layout.nodePos.values())[0];
      if (fitScale >= 0.68) {
        state.panX = (vw - maxX * state.zoom) / 2;
        state.panY = Math.max(16, (vh - maxY * state.zoom) / 2);
      } else if (anchor) {
        state.panX = vw / 2 - (anchor.x + CARD_W / 2) * state.zoom;
        state.panY = vh * 0.65 - (anchor.y + CARD_H / 2) * state.zoom;
      }
    }
    updateTransform();
  }

  function focusOnPerson(pid) {
    if (state.activeView !== 'tree') {
      switchView('tree');
    }
    const pos = state.layout?.nodePos.get(pid);
    if (!pos) return;
    const vw = els.canvasViewport.clientWidth;
    const vh = els.canvasViewport.clientHeight;
    state.zoom = Math.max(state.zoom, 0.95);
    state.panX = vw / 2 - (pos.x + CARD_W / 2) * state.zoom;
    state.panY = vh / 2 - (pos.y + CARD_H / 2) * state.zoom;
    updateTransform();
  }

  function updateTransform() {
    els.canvasStage.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    els.zoomLevel.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function renderDirectory() {
    const confFilter = els.dirConfidence.value;
    const scopeFilter = els.dirScope.value;
    const q = els.searchInput.value.trim().toLowerCase();

    const list = state.data.persons.filter(p => {
      if (!isVisibleInCurrentMode(p)) return false;
      if (confFilter !== 'all' && p.confidence !== confFilter) return false;
      const isConn = state.connectedIds.has(p.id);
      if (scopeFilter === 'connected' && !isConn) return false;
      if (scopeFilter === 'isolated' && isConn) return false;
      if (q) {
        const hay = `${p.display} ${p.role || ''} ${p.birth?.place || ''} ${p.birth?.date || ''} ${p.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    els.dirStats.textContent = `Показано: ${list.length}`;
    els.directoryGrid.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (const p of list) {
      const conf = CONF_META[p.confidence] || CONF_META.probable;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dir-card${p.confidence === 'rejected' ? ' is-rejected' : ''}`;
      card.innerHTML = `
        <div class="card-top">
          <span class="card-role">${escapeHtml(p.role || 'запись')}</span>
          <span class="badge-conf ${conf.cls}">${conf.short}</span>
        </div>
        <div class="card-head-row">
          ${p.photo ? `<img class="card-avatar" src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.display)}" loading="lazy">` : ''}
          <div class="card-head-text">
            <h3 class="card-name">${escapeHtml(p.display)}</h3>
            <div class="card-dates">
              <span>${escapeHtml(formatYear(p.birth?.date))} – ${p.death?.date ? escapeHtml(formatYear(p.death.date)) : '…'}</span>
              ${p.birth?.place ? `<span>· ${escapeHtml(p.birth.place)}</span>` : ''}
            </div>
          </div>
        </div>
        ${p.note ? `<div class="dir-card-note">${escapeHtml(p.note)}</div>` : ''}
        ${p.scans?.length ? `<div class="detail-sub">Архивных сканов: ${p.scans.length}</div>` : ''}
      `;
      card.addEventListener('click', () => openPersonDialog(p.id));
      frag.appendChild(card);
    }
    els.directoryGrid.appendChild(frag);
  }

  function renderHypotheses() {
    const list = state.data.hypotheses || [];
    els.hypothesesContainer.innerHTML = '';
    for (const h of list) {
      const card = document.createElement('article');
      card.className = 'hyp-card';
      const variantsHtml = (h.variants || []).map(v => {
        const againstHtml = v.against?.length
          ? `<ul class="hyp-against">${v.against.map(a => `<li>Против: ${escapeHtml(a)}</li>`).join('')}</ul>`
          : '';
        return `<li class="hyp-variant"><strong>${escapeHtml(v.claim)}</strong> <span class="tag-os">${escapeHtml(v.status)}</span>${againstHtml}</li>`;
      }).join('');

      card.innerHTML = `
        <h2>${escapeHtml(h.question)}</h2>
        <ul class="hyp-variants">${variantsHtml}</ul>
        <div class="hyp-settle">Что решит вопрос: ${escapeHtml(h.would_settle || '—')}</div>
      `;
      els.hypothesesContainer.appendChild(card);
    }
  }

  const PLACES_CHRONICLES = [
    {
      title: 'с. Троицкое (Дмитриево-Троицкое) Сызранского уезда',
      era: 'ок. 1774 – 1920-е гг.',
      ancestors: 'Потаповы (Пыруновы), Кузнецовы, Чеботаревы, Турутины, Ореховы',
      summary: 'Основано в 1712 г. сподвижником Петра I С. К. Дмитриевым. Здесь стоят два каменных храма XVIII века (Троицкая и Богородицкая церкви), где поколения предков крестились и венчались. До 1861 г. крестьяне принадлежали поэту М. А. Дмитриеву и его дяде, министру и поэту И. И. Дмитриеву (автору мемуаров «Взгляд на мою жизнь»). Село пережило голод 1891–1892 гг., «Чапанную войну» марта 1919 г. и голод 1921–1922 гг.',
      quote: '«Отчизна моя — Симбирская губерния…» — И. И. Дмитриев, уроженец с. Богородского (Троицкого)',
      photos: [
        {
          file: 'archive/places/troitskoe-church-01.jpg',
          title: 'Храм в с. Троицкое Сызранского района',
          caption: 'Каменный храм XVIII века, построенный при Дмитриевых — приход Потаповых, Кузнецовых и Чеботаревых.'
        },
        {
          file: 'archive/places/simbirsk-peasant-woman-1891.jpg',
          title: 'Крестьянка Симбирской губернии, 12 июня 1891 г.',
          caption: 'Подлинная фотография 1891 года — эпоха молодости Сергея Потапова, Кузьмы Кузнецова и Марии Чеботаревой.'
        },
        {
          file: 'archive/places/simbirsk-peasants-carrick-1862.jpg',
          title: 'Крестьяне Симбирской губернии на базаре, 1862 г. (фото В. Каррика)',
          caption: 'Снимок Вильяма Каррика сразу после отмены крепостного права — так выглядели современники Филимона Пырунова и Логина Кузнецова.'
        }
      ]
    },
    {
      title: 'д. Демидовка и с. Трубетчина (Поповка)',
      era: 'сер. XIX в. – 1878 г.',
      ancestors: 'Флоровы (Гурины), Рассабины (линия матери Кузьмы Кузнецова)',
      summary: 'Приход Казанской церкви с. Трубетчина (1759 г.), к которому была приписана д. Демидовка — имение графини С. А. Бобринской. По метрикам видно, что между январём 1854 и августом 1855 года Василия Ивановича Флорова забрали в рекруты в разгар Крымской войны: его жена Екатерина Емельяновна записана уже «солдаткой».',
      photos: [
        {
          file: 'archive/places/simbirsk-road-carrick-1870.jpg',
          title: 'Крестьянин Симбирской губернии в дороге, ок. 1870 г. (фото В. Каррика)',
          caption: 'Симбирский тракт и крестьянский быт времён Василия Флорова и Натальи Васильевны.'
        },
        {
          file: 'archive/places/simbirsk-wood-carrick.jpg',
          title: 'Лесная сцена в Симбирской губернии (фото В. Каррика)',
          caption: 'Природа и люди Симбирского края второй половины XIX века.'
        }
      ]
    },
    {
      title: 'с. Муранка, река Уса и Муранский бор',
      era: '1906 – 1950-е гг.',
      ancestors: 'Макаровы и Даниловы (Мария Данилова 1906, Лидия Макарова 1944)',
      summary: 'Старинное село на реке Усе в Усольской вотчине графов Орловых-Давыдовых, окружённое реликтовым Муранским бором. В 1895 г. здесь проводил раскопки французский археолог барон Жозеф де Бай. В марте 1919 г. окрестности Усы стали центром «Чапанной войны». В 1953 г. историческую часть Муранки перенесли выше перед заполнением Куйбышевского водохранилища.',
      quote: '«Из-за острова на стрежень, на простор речной волны…» — Д. Н. Садовников («Русская земля, Жегули и Усолье на Волге»)',
      photos: [
        {
          file: 'archive/places/syzran-debaye-1895.jpg',
          title: 'Поволжье на снимке барона Жозефа де Бая, 1895 г.',
          caption: 'Фотография из коллекции барона де Бая 1895 года — того самого года, когда он работал в Муранке и Сызранском крае.'
        }
      ]
    },
    {
      title: 'пригород Кашпир, г. Сызрань и мещанская среда',
      era: '1757 – 1940-е гг.',
      ancestors: 'Землянсковы-Землянцевы (с 1757, Кашпир), Шадровы, Урядковы, Бобриковы (Павел 1884, Виктор 1894–1937), Трофимовы, Усинцевы, Маркеловы',
      summary: 'Старинная крепость пригород Кашпир (осн. 1683 г. на Волге) — родина пяти поколений Землянсковых (с 1757 г.). В конце XIX в. Сызрань стала 4-м мукомольным центром Российской империи; 5 июля 1906 г. Великий пожар сжёг около 5500 домов, после чего центр отстроился в камне. В 1918 г. у Александровского моста шли бои с Чехословацким корпусом, а в 1937 г. был расстрелян прапорщик Виктор Николаевич Бобриков (1894–1937).',
      photos: [
        {
          file: 'archive/places/syzran-sobornaya-1910s.jpg',
          title: 'Соборная площадь Сызрани (до 1920 г.)',
          caption: 'Старая открытка Сызрани — такой видели свой город мещане Бобриковы, Землянцевы и юный Виктор Маркелов.'
        },
        {
          file: 'archive/places/syzran-bridge-old01.jpg',
          title: 'Александровский (Сызранский) мост через Волгу, нач. XX в.',
          caption: 'Самый длинный мост Европы (открыт в 1880 г. по проекту Н. Белелюбского) — главные ворота Сызрани.'
        },
        {
          file: 'archive/places/syzran-bridge-old02.jpg',
          title: 'Железнодорожный мост у Сызрани, до 1917 г.',
          caption: 'Вид на волжские фермы Сызранского моста на дореволюционной открытке.'
        },
        {
          file: 'archive/places/syzran-bridge-1880.jpg',
          title: 'Александровский мост в год открытия, 1880 г.',
          caption: 'Исторический снимок 1880 года — время молодости Гавриила Землянцева и Николая Бобрикова.'
        }
      ]
    },
    {
      title: 'д. Жихаревка (Ратовка) и с. Репьёвка',
      era: 'сер. XIX в. – 1918 г.',
      ancestors: 'Маркеловы (Сергей Фёдорович, Семён Сергеевич, Александр), Евдокия Петровна',
      summary: 'Владельческая деревня при Куваевом ключе в Репьевской волости (к 1913 г. — 131 двор, ~1200 жителей). Прихожане каменной Успенской церкви с. Репьёвка (1793 г., усадьба дворян Бестужевых). В соседних с. Жемковка и с. Заборовка фиксируются Усинцевы и венчание учителя Алексея Маркелова (1910), чья судьба, по гипотезе, оборвалась на Алтае в 1938 г.',
      photos: [
        {
          file: 'archive/places/simbirsk-kamenka-fair-carrick.jpg',
          title: 'Ярмарка в Симбирской губернии (фото В. Каррика)',
          caption: 'Торговая площадь симбирского села 1860–1870-х гг. — живой портрет эпохи Сергея Фёдоровича и Семёна Маркеловых.'
        }
      ]
    },
    {
      title: 'Фронтовые дороги: 717 сп (Себеж 1941), 1161 сп (Лозичное) и 1132 сп (Тернополь 1944)',
      era: '1939 – 1945 гг.',
      ancestors: 'Виктор Александрович Маркелов (1911–1941), Борис Алексеевич Маркелов (1918–?)',
      summary: 'В сентябре 1939 г. в Стерлитамаке сформирована 170-я стрелковая дивизия (717-й полк стоял в Давлеканово). В начале июля 1941 г. политрук 4-й роты 717 сп Виктор Маркелов принял удар дивизии СС «Мёртвая голова» у Себежа («линия Сталина») и пропал без вести. Его двоюродный брат, сапёр Борис Маркелов, 4 февраля 1944 г. в 1161 сп 351 сд у с. Лозичное (под Шепетовкой) под огнём пропускал танки через минные поля (медаль «За отвагу»), а в марте 1944 г. в 1132 сп 336-й Житомирской дивизии прошёл тяжёлые бои под Тернополем.',
      photos: [
        {
          file: 'archive/markelov-viktor-portret.jpg',
          title: 'Виктор Александрович Маркелов (1911 – июль 1941)',
          caption: 'Портрет прадеда из семейного архива.'
        }
      ]
    }
  ];

  function renderPlaces() {
    if (!els.placesContainer) return;
    if (els.countPlaces) {
      els.countPlaces.textContent = String(PLACES_CHRONICLES.length);
    }
    els.placesContainer.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (const pl of PLACES_CHRONICLES) {
      const card = document.createElement('article');
      card.className = 'place-card';
      card.innerHTML = `
        <div class="place-head">
          <div>
            <h2>${escapeHtml(pl.title)}</h2>
            <div class="place-meta"><strong>Эпоха в роду:</strong> ${escapeHtml(pl.era)} · <strong>Семьи:</strong> ${escapeHtml(pl.ancestors)}</div>
          </div>
        </div>
        <p class="place-summary">${escapeHtml(pl.summary)}</p>
        ${pl.quote ? `<blockquote class="place-quote">${escapeHtml(pl.quote)}</blockquote>` : ''}
        <div class="place-photos">
          ${pl.photos.map((ph, idx) => `
            <button type="button" class="place-photo-card" data-photo-idx="${idx}" title="${escapeHtml(ph.title)}">
              <img src="${escapeHtml(ph.file)}" alt="${escapeHtml(ph.title)}" loading="lazy">
              <span class="place-photo-title">${escapeHtml(ph.title)}</span>
              <span class="place-photo-cap">${escapeHtml(ph.caption)}</span>
            </button>
          `).join('')}
        </div>
      `;
      card.querySelectorAll('[data-photo-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = pl.photos[Number(btn.dataset.photoIdx)];
          if (item) openLightbox(item);
        });
      });
      frag.appendChild(card);
    }
    els.placesContainer.appendChild(frag);
  }

  const STORY_CHAPTERS = [
  {
    "id": "ch-0",
    "kicker": "Пролог",
    "title": "Карта на столе",
    "meta": "",
    "quote": "",
    "paternal": false,
    "paragraphs": [
      "Всё начинается с тишины за столом, когда перед тобой лежит старая карточка: прадед в гимнастёрке смотрит прямо и спокойно, словно знает про тебя что-то такое, чего ты сам ещё не знаешь. Рядом — обрывки семейных разговоров, которые в каждом поколении пересказывали на свой лад: будто в роду были свои помещики, да после семнадцатого года записались крестьянами; будто, по неподтверждённой семейной легенде, другого прадеда-купца в революцию сожгли в топке паровоза.",
      "Но стоит распахнуть тяжёлые переплёты старых метрических книг, где выцветшие чернила до сих пор пахнут сыростью церковных кладовых, и за сухими строчками начинают дышать живые люди. Ты вдруг слышишь, как скрипят полозья по февральскому насту у Троицкого, как гудят паровые мельницы над Волгой, как бьёт набат в Усолье и как трещат сосны над поднимающейся водой у Муранки. Четыре реки держат эту память — Тишерек, Уса, Крымза и великая Волга."
    ],
    "ambient": "audio/ambient/amb-00.m4a?v=2",
    "ambientLabel": "Пролог: страницы, стол и далёкие полозья",
    "audio": "audio/chapters/chapter-00.m4a?v=5"
  },
  {
    "id": "ch-1",
    "kicker": "Глава I",
    "title": "Два каменных храма над Тишереком",
    "meta": "Село Троицкое (Дмитриево-Троицкое) · ок. 1774 – 1861",
    "quote": "«Отчизна моя — Симбирская губерния…» — Иван Иванович Дмитриев",
    "paternal": false,
    "paragraphs": [
      "На запад от Волги, в степной низине у неглубокой речки Большой Тишерек, в 1712 году стараниями симбирского коменданта Семёна Кондратьевича Дмитриева выросло село Троицкое (Дмитриево-Троицкое). Сердцем его стали два белых каменных храма — Троицкий и Богородицкий, со стенами в полтора аршина толщиной. За церковной оградой темнел старый барский сад: среди волжской степи там шумели редкие кедры, пихты и лиственницы, а сама усадьба Дмитриевых устояла даже в пугачёвщину (и сгорела лишь в тридцатые годы XX века). Высоко на втором ярусе Троицкой колокольни, прямо под гулкими медными колоколами, пряталась крошечная келья без окон: по местному церковному преданию, там когда-то доживала свой век вдова воеводы Екатерина Дмитриева. В соседнем Богородицком храме крестили будущего поэта, баснописца и министра юстиции Ивана Ивановича Дмитриева — автора знаменитого романса «Стонет сизый голубочек», басен и мемуаров «Взгляд на мою жизнь» — и его племянника Михаила Александровича, оставившего книги воспоминаний «Мелочи из запаса моей памяти» и «Главы из воспоминаний моей жизни» (ныне при сельской библиотеке хранится их небольшой музейный уголок).",
      "А внизу, вдоль берега Тишерека, тянулись крестьянские порядки — избы, топившиеся по-чёрному и по-белому, плетни, колодцы-журавли, запах кизячного дыма на рассвете и звон кос на покосе. Здесь жили наши предки: пахали чернозём, возили оброк, сходились на сельском сходе и в зимний мясоед играли свадьбы. Елисей Филиппович Чеботарев помнил ещё екатерининский век. Логин Иванович Кузнецов пахал эту землю до самой вольной, а в марте 1846 года за одну неделю похоронил сорокалетнюю жену Аксинью от горячки, оставшись с пятилетним Василием на руках. В январский мороз 1841 года восемнадцатилетний Филимон, сын Потапа Пырунова, вёл под венец семнадцатилетнюю Дарью Орехову — в тулупах, под полозьями скрипел снег у церковной паперти, и никто тогда не знал, что от отчества его детей («Сергей Филимонов, Потапов») вырастет новая фамилия, а старая сотрётся с языка. Позже в семье говорили про «помещиков в роду» — но в исповедной росписи 1832 года рядом с Потапом Пыруновым рукой священника выведено честно: крестьянин поэта, коллежского советника Михаила Александровича Дмитриева. Через сто лет, в тридцатые годы, оба храма закроют под молокозавод и склады, и Богородицкую церковь даже попытаются взорвать, но кладка XVIII века не поддастся ни пороху, ни времени."
    ],
    "ambient": "audio/ambient/amb-01.m4a?v=2",
    "ambientLabel": "Троицкое: колокола и полозья по насту",
    "photo": {
      "src": "archive/places/troitskoe-church-01.jpg",
      "title": "Храм в с. Троицкое Сызранского района",
      "cap": "Каменный храм XVIII века, построенный при Дмитриевых — приход Потаповых, Кузнецовых и Чеботаревых."
    },
    "audio": "audio/chapters/chapter-01.m4a?v=4"
  },
  {
    "id": "ch-2",
    "kicker": "Глава II",
    "title": "Солдатка из Демидовки",
    "meta": "Деревня Демидовка и село Трубетчина · 1849 – 1878",
    "quote": "",
    "paternal": false,
    "paragraphs": [
      "В двух переходах от Троицкого, среди ровных полей графини Софьи Бобринской и владений князей Трубецких, стояла деревня Демидовка, приписанная к старинной Казанской церкви села Трубетчина (Поповка), выстроенной ещё в 1759 году. Сельская жизнь здесь текла от пахоты до жнитва, а в перерывах между страдой крестьяне тянули барщину и справляли приходские праздники. Осенью 1849 года, когда отзвенели последние телеги с жатвы и убрали снопы в овины, двадцатитрёхлетний Василий, сын Ивана Флоровича Гурина, и крестьянка Екатерина — дочь Емельяна Рассабина и Марии Ивановны Глаковой — обвенчались под сводами Казанской церкви. Через четыре года в январе у них родился первенец Иоанн, но зима и младенческие хвори не пощадили ребёнка — мальчик не пережил и первой осени.",
      "А между тем январём 1854-го и летом 1855 года на далёком Чёрном море горел Севастополь, шли бои на Дунае, и по симбирским сёлам прошёл тяжёлый экстренный рекрутский набор. На сходе кидали жребий, крестьянские общины отдавали молодых мужиков в солдаты: на приёме им сбривали головы, бабы голосили у околицы, и обозы тянулись на сборные пункты. Василий ушёл на службу (точный номер его полка ещё ждёт своего часа в рекрутских списках Государственного архива Ульяновской области). Когда 23 августа 1855 года у Екатерины родилась дочь Наталья, наша прапрапрабабушка, в графе отца стояла пустота — мать записали коротко и горько: «солдатка». В крестьянской избе остаться одной без мужика и без рабочей руки на тягло было тяжелее всего: приходилось поднимать дочь с помощью родни и вдовьего надела. К 1878 году Василий в документах значился уже умершим солдатом. Двадцать три года спустя Наталья выходила замуж в Троицкое за вдовца Василия Кузнецова как «дочь умершего солдата», и от их союза в ноябре 1884 года родился Кузьма — отец бабушки Софьи."
    ],
    "ambient": "audio/ambient/amb-02.m4a?v=2",
    "ambientLabel": "Демидовка: поле и телега",
    "photo": {
      "src": "archive/places/simbirsk-road-carrick-1870.jpg",
      "title": "Крестьянин Симбирской губернии, ок. 1870 г. (фото В. Каррика)",
      "cap": "Симбирский тракт и крестьянский быт времён Василия Флорова и Натальи Васильевны."
    },
    "audio": "audio/chapters/chapter-02.m4a?v=4"
  },
  {
    "id": "ch-3",
    "kicker": "Глава III",
    "title": "Куваев Ключ и Успенский звон",
    "meta": "Деревня Жихаревка (Ратовка) и село Репьёвка · 1850-е – 1917",
    "quote": "",
    "paternal": true,
    "paragraphs": [
      "Западнее, в степном овраге у студёного родника с живой водой, прозванного Куваевым Ключом, раскинулась владельческая деревня Жихаревка (Ратовка). По воскресеньям мужики и бабы шли оттуда пешком к большой каменной Успенской церкви села Репьёвка (построенной в 1793 году на месте старого села, основанного ещё в 1674 году стольниками Милославским и Л. К. Репьёвым). Дорога вела мимо тенистого барского парка Бестужевых и их знаменитого конного двора, где ещё помнили породистых рысаков, а в 1830-е годы подолгу гостил и слал отсюда письма поэт Николай Михайлович Языков.",
      "В Жихаревке всё держалось на артельной родственной поруке: братья Маркеловы — Семён, Дмитрий и Тимофей, сыновья Сергея Фёдоровича — жили рядом, вместе пахали, ходили друг к другу на свадьбы поручителями и держали над купелью племянников. Но теснота земельных наделов после отмены крепостного права гнала сыновей из деревни в разные стороны света: старший Александр (ок. 1882 г.р.), чей призывной возраст пришёлся на годы Русско-японской войны, отслужил своё и в 1907 году как запасной солдат уехал на заработки в шумную Сызрань, где женился на городской мещанке Марии Землянцевой; а Алексей Семёнович Маркелов (вероятно, его младший брат — эта родственная связь остаётся архивной гипотезой) выучился грамоте, в 1910 году венчался в селе Заборовка со Смольковой и стал земским учителем — сначала в Чекалине, потом в Богородской школе, где при свете керосиновой лампы учил крестьянских ребятишек в лаптях считать и писать вплоть до семнадцатого года."
    ],
    "ambient": "audio/ambient/amb-03.m4a?v=2",
    "ambientLabel": "Жихаревка: Куваев Ключ и конный двор",
    "photo": {
      "src": "archive/places/simbirsk-kamenka-fair-carrick.jpg",
      "title": "Ярмарка в Симбирской губернии (фото В. Каррика)",
      "cap": "Торговая площадь симбирского села 1860–1870-х гг. — мир Сергея Фёдоровича и Семёна Маркеловых."
    },
    "audio": "audio/chapters/chapter-03.m4a?v=4"
  },
  {
    "id": "ch-4",
    "kicker": "Глава IV",
    "title": "Крепость Кашпир, запах муки и пепел июля",
    "meta": "Пригород Кашпир, Сызрань и Самара · 1757 – 1917",
    "quote": "",
    "paternal": true,
    "paragraphs": [
      "Высоко над Волгой, там, где в 1683 году воевода князь Григорий Козловский рубил дубовые стены Кашпирской крепости, а с 1713 года чтили Феодоровскую икону Божией Матери и в 1795-м поставили деревянный Успенский храм, с середины восемнадцатого века жили Землянсковы — Григорий, Василий, Софон и Карп, ушедший в 1859 году с молодой женой Марией Шадровой вниз, в большую Сызрань (а скончавшийся в 1895 году в Самаре). Город с сорокапятитысячным населением жил и пах свежим помолом: Сызрань была четвёртым мукомольным центром Российской империи, по берегам Сызранки и Крымзы день и ночь дымили паровые мельницы, к пристаням подходили гружённые зерном баржи, а над Волгой с 1880 года шагнул железный Александровский мост инженера Н. А. Белелюбского — тогда самый длинный в Европе, связавший Волгу с Сибирью. После военной реформы 1874 года (шесть лет действительной службы и девять лет в запасе) сыновья сызранских мещан проходили через армию и возвращались к городским ремёслам и конторам: старший сын Карпа, запасной унтер-офицер Ефим Карпович Землянцев, женился на Анне Курамшиной, его брат Иван Карпович числился запасным рядовым, а другая ветвь — Агапия Гавриловна Землянцева — жила далеко на востоке, в селе Покровка Оренбургской губернии.",
      "За купеческим достатком мещанская жизнь на городских окраинах — вроде Колосовой улицы — была безжалостной. За тринадцать месяцев 1885–1886 годов сызранская девушка Наталья, дочь крестьянина из села Жемковка Козьмы Григорьевича Усинцева, потеряла всех: сначала от кашля угас семимесячный сын, потом от летнего поноса трёхмесячная дочь, а следом от чахотки сгорел двадцатитрёхлетний муж. Выстояв, она вышла за самарского запасного младшего писаря Степана Николаевича Трофимова, но чахотка настигла и его, а в семнадцатом году унесла их дочь Елену, умершую в возрасте 26 лет по метрической записи — жену Павла Николаевича Бобрикова (сына Николая Егоровича Бобрикова), оставившую двухлетнюю Валентину. В декабре 1894 года в земской больнице от гангрены после перелома ноги умер тридцатидвухлетний Гавриил Землянцев, оставив вдову Феодосию Урядкову, а его сестра Анна уехала с мужем вниз по Волге в Астрахань. Рядом в сызранских домах жили и Турутины — Ирина Михайловна (1850–1893) и Михаил Турутин. Где-то рядом в тех же сызранских торгах звучали имена купцов Родионовых, державших кирпичные заводы в Старых Костычах (прямое родство их с ветвью нашего деда Евгения Родионова пока не установлено).",
      "А 5 июля 1906 года в знойный полдень в Ильинской слободе загорелся двор — по городской легенде, огонь вспыхнул при варке варенья. Сухой степной ветер за полчаса перебросил пламя через Крымзу — и город запылал как свечка. За одни сутки выгорело пять с половиной тысяч деревянных домов, мельницы, банки, больницы и библиотеки, более тридцати тысяч человек остались без крова, бросив пожитки, бежали к Волге, и не менее тысячи погибли. Но Сызрань поднялась из пепла уже каменной — со стройными купеческими особняками модерна и эклектики вроде домов Мясниковых и Стерлядкиных, — и в этом новом каменном городе в январе 1911 года в Успенской церкви крестили Виктора Александровича Маркелова."
    ],
    "ambient": "audio/ambient/amb-04.m4a?v=2",
    "ambientLabel": "Сызрань: паровые мельницы и Волга",
    "photo": {
      "src": "archive/places/syzran-sobornaya-1910s.jpg",
      "title": "Соборная площадь Сызрани (до 1920 г.)",
      "cap": "Дореволюционная открытка Сызрани — такой видели свой город мещане Землянцевы, Бобриковы и юный Виктор Маркелов."
    },
    "audio": "audio/chapters/chapter-04.m4a?v=4"
  },
  {
    "id": "ch-5",
    "kicker": "Глава V",
    "title": "Чапан, голод и два имени",
    "meta": "Троицкое и Муранка · 1891 – 1922",
    "quote": "",
    "paternal": false,
    "paragraphs": [
      "В 1891 году земля в Поволжье потрескалась от жары и не родила хлеба. В избах Троицкого пекли чёрные лепёшки из лебеды, жёлудя и мякины, а по утрам выстраивались очереди к земским столовым. Зимы тоже не щадили: в марте 1902 года в метрическую книгу Троицкого вклеили подлинную бумагу пристава № 468 — в ночь на 18 марта в селе угорели в избе трое сельских подростков: шестнадцатилетние Степан Захаров и Михаил Печников и четырнадцатилетний Иван Усов (рано закрытая вьюшка в морозную ночь не оставляла шанса). Но среди этой нужды росла новая жизнь: в 1905 году обвенчались Кузьма Кузнецов и Мария Чеботарева, через год родилась Софья (12 сентября 1906), а в октябре 1909 года у Сергея Филимоновича Потапова (1864 г.р. — по возрасту он прошёл призыв около 1885–1886 гг. и с 1884 по 1909 год в церковных книгах писался «солдатом», хотя номер его полка в метриках не указывали) родился Михаил — пусть и теряя братьев и сестёр от оспы и младенческой горячки.",
      "Весной девятнадцатого года, 7 марта, в соседнее Усолье на ста подводах прискакали мужики из Новодевичья и ударили в набат. По сёлам прокатилась «Чапанная война» — крестьяне в овчинных тулупах-чапанах вышли с вилами и охотничьими ружьями против продотрядов под отчаянным лозунгом: «За Советы, но без коммунистов!». Восстали Усолье, Усинское, Муранка и Троицкая волость. Через неделю регулярные части и ЧК под руководством М. В. Фрунзе жестоко подавили бунт, а через два года на опустошённую деревню пришёл великий голод 1921 года, когда детей спасали только похлёбка из столовых Нансена и американской АРА. Софье было пятнадцать, Михаилу — двенадцать. Они выжили — и встретились."
    ],
    "ambient": "audio/ambient/amb-05.m4a?v=2",
    "ambientLabel": "Усолье и Троицкое: набат и печь",
    "photo": {
      "src": "archive/places/simbirsk-peasant-woman-1891.jpg",
      "title": "Крестьянка Симбирской губернии, 12 июня 1891 г.",
      "cap": "Подлинный снимок 1891 года — ровно в год засухи и голода в Симбирской губернии."
    },
    "audio": "audio/chapters/chapter-05.m4a?v=4"
  },
  {
    "id": "ch-5a",
    "kicker": "Глава Vа",
    "title": "Подрыв моста, обвинение в диверсии и расстрелы 1937–1938 годов",
    "meta": "Гражданская война, дела о диверсиях и репрессии · 1918 – 1938",
    "quote": "",
    "paternal": true,
    "paragraphs": [
      "Лето 1918 года раскололо Волгу надвое. После восстания в Самаре 8 июня поднялось знамя антибольшевистского КОМУЧа, и костяком командного состава его Народной армии стали молодые прапорщики военного времени — вчерашние студенты и сельские учителя, в годы Первой мировой прошедшие ускоренные 2–4-месячные офицерские выпуски. В августе отряды В. О. Каппеля и чехословаки взяли Казань. 11 августа 1918 года в Успенской церкви Сызрани у купели племянницы Раисы стоял тихий богородский учитель Алексей Маркелов (ещё в апреле 1918-го при рождении сына Бориса он был записан учителем, а военный курс мог пройти по архивной зацепке в 1-й Московской школе прапорщиков или Чугуевском военном училище) — но в августовской книге против его имени священник вывел: «прапорщик Народной армии»; номер его полка в метрике не указан. А на Колосовой улице Сызрани, в доме 102, ждали вестей от Виктора Николаевича Бобрикова (1894–1937, возможного младшего брата прадеда Павла) — выпускника ускоренных курсов Казанского военного училища, ушедшего офицером в армию адмирала Колчака. Когда осенью красная Симбирская дивизия Гая пошла на штурм, грохот взрыва потряс Волгу: отступающие чехословацкие сапёры подорвали два пролёта Александровского моста (рабочие вскоре восстановили его за считаные недели).",
      "Война ушла в прошлое, но не отпустила их. В 1921 году в списках Рязанского губернского концлагеря значился «пленный белогвардеец Виктор Бобриков с Колосовой улицы, дом 102». Отбыв срок, он вернулся в Сызрань и шестнадцать лет тихо работал счетоводом — пока 2 февраля 1937 года за ним не пришли ночью; 5 сентября его расстреляли (и реабилитировали лишь 7 декабря 1998 года — его следственное дело хранится в архивах УФСБ по Самарской области и СОГАСПИ).",
      "А след учителя Алексея Маркелова, если верна алтайская нить из «Открытого списка», увёл за тысячи вёрст от Волги — в село Шилово Калманского района под Барнаулом, где бывший прапорщик переводил стрелки на железнодорожной станции. 14 января 1938 года его забрали и приговорили к высшей мере тройкой при УНКВД по Новосибирской области по обвинению в железнодорожной диверсии (статья 58-9 — вредительство и подрыв путей сообщения), контрреволюционной организации (58-11) и саботаже (58-14); 2 февраля 1938 года его расстреляли. И только через девятнадцать лет, 17 сентября 1957 года, Военный трибунал Сибирского военного округа полностью реабилитировал его за отсутствием состава преступления (архивно-следственное дело находится в УФСБ по Алтайскому краю и ГААК)."
    ],
    "ambient": "audio/ambient/amb-5a.m4a?v=2",
    "ambientLabel": "1918–1938: мост и паровоз",
    "photo": {
      "src": "archive/places/syzran-bridge-old02.jpg",
      "title": "Александровский (Сызранский) мост через Волгу, до 1917 г.",
      "cap": "В октябре 1918 года два пролёта этого моста были подорваны при отступлении антибольшевистских сил из Сызрани."
    },
    "audio": "audio/chapters/chapter-5a.m4a?v=4"
  },
  {
    "id": "ch-6",
    "kicker": "Глава VI",
    "title": "Июль под Себежем и февраль у Лозичного",
    "meta": "717 сп 170 сд (1941), 1161 сп 351 сд и 1132 сп 336 сд (1944–1945)",
    "quote": "",
    "paternal": true,
    "paragraphs": [
      "В сентябре 1939 года в Башкирии сформировали 170-ю стрелковую дивизию (1-го формирования): штаб стоял в Стерлитамаке, а её 717-й стрелковый полк дислоцировался в Давлеканово. Туда и призвали из Стерлитамака Виктора Александровича Маркелова — с 25 января 1940 года он стал политруком четвёртой роты, а дома в Сызрани ждали жена Валентина Бобрикова и маленькая Рудельфина. 23 июня 1941 года эшелоны дивизии в составе 62-го стрелкового корпуса 22-й армии генерала Ф. А. Ершакова покатили на запад. К концу июня полк разгрузился у станций Кузнецовка, Идрица и Себеж (Псковская область) и занял бетонные капониры Себежского укрепрайона («линия Сталина»). В первые дни июля на эти позиции обрушился лобовой удар вермахта — танки и моторизованная дивизия СС «Мёртвая голова». Охваченные с флангов, бойцы с тяжёлыми потерями уходили просёлками на Идрицу, Новосокольники и Великие Луки, а остатки 1-го формирования дивизии осенью погибли в Вяземском котле; там, в июльском дыму под Себежем, оборвался след политрука Виктора Маркелова — в Сызрань, на улицу Дзержинского, ушла похоронка «пропал без вести».",
      "А его вероятный двоюродный брат — сапёр Борис Алексеевич Маркелов (сын учителя и прапорщика Алексея Маркелова; если верна алтайская гипотеза — расстрелянного в 1938 году стрелочника), призванный в том же 1939 году, вынес всю войну на своих плечах. К февралю 1944 года он служил командиром отделения сапёров в 1161-м стрелковом полку 351-й стрелковой дивизии (2-го формирования, командир — генерал-майор Е. В. Козик) на 1-м Украинском фронте. В Ровно-Луцкой операции дивизия вела ожесточённые бои южнее Шепетовки — у сёл Лозичное, Ничпалы, Хролин и Траулин. 4 февраля 1944 года, когда немецкие танки и пехота шли в непрерывные контратаки у села Лозичное, Борис Маркелов под пулемётным огнём ползком разминировал проходы, пропуская наши танки вперёд; раненый, он не ушёл в санчасть, пока машины не прошли, и приказом от 17 февраля 1944 года получил медаль «За отвагу». Уже в марте 1944 года в рядах 1132-го стрелкового полка 336-й Житомирской Краснознамённой ордена Суворова дивизии (получившей почётное имя после освобождения Житомира 1 января) он штурмовал подступы к Тернополю в Проскуровско-Черновицкой операции (за те бои 29 марта 1944 года был награждён медалью «За боевые заслуги»), а летом в Львовско-Сандомирской операции прошёл Западную Украину и форсировал водные преграды в Польше до самой Вислы — вернувшись с двумя медалями «За боевые заслуги» и орденом Красной Звезды."
    ],
    "ambient": "audio/ambient/amb-06.m4a?v=2",
    "ambientLabel": "1941–1945: сосновый лес и фронт",
    "photo": {
      "src": "archive/markelov-viktor-portret.jpg",
      "title": "Виктор Александрович Маркелов (1911 – июль 1941)",
      "cap": "Политрук 4-й роты 717-го стрелкового полка 170-й стрелковой дивизии. Портрет из семейного архива."
    },
    "audio": "audio/chapters/chapter-06.m4a?v=4"
  },
  {
    "id": "ch-7",
    "kicker": "Глава VII и Эпилог",
    "title": "Сосны над поднимающейся водой",
    "meta": "Муранка — Сызрань · 1944 – 2026",
    "quote": "«Из-за острова на стрежень, на простор речной волны…» — Дмитрий Садовников",
    "paternal": false,
    "paragraphs": [
      "На север от Сызрани, где тихая Уса огибает вековые сосны Муранского бора, всё дышит старинными сказами из «Сказок и преданий Самарского края» и книги «Русская земля, Жегули и Усолье на Волге» Дмитрия Садовникова: о богатырях Жигуле и Соколе, не удержавших беглянку-Волгу, о кладах Степана Разина, горе Стрельной, ночных огоньках над Молодецким курганом, затонувших лодках и отшельниках, о смотровой башенке на горе Светёлке, о землях усольской вотчины Орловых-Давыдовых (с 1768 года) и лесничем В. Я. Анисимове (1844) и о Муранском могильнике XIV века — грунтовом мордовском могильнике эрзи и золотоордынском селище, находки из которых барон де Бай в 1895 году увёз в Париж (а сама Муранка, чьё имя связывают с «муреном», сменила Сенгилеевский уезд на Сызранский в 1924-м, а затем вошла в Шигонский район). Здесь, в селе Муранка, откуда в 1941 году ушёл на фронт и не вернулся Пётр Иванович Макаров (1915–1941), военной весной 7 апреля 1944 года у Ивана Макарова и Марии Даниловой родилась Лидия Ивановна.",
      "Когда Лиде исполнилось девять лет, в 1953 году на Усу пошла большая вода Куйбышевского моря. Муранку разбирали по бревну и переносили на высокий берег под сень столетних сосен, а старое село уходило под воду. К тому времени в семье уже помнили о не вернувшихся с Великой Отечественной войны муранцах (среди них — Пётр Иванович Макаров, 1915–1941) и о погибшем уже после Победы, 12 июля 1945 года, сызранском сержанте Василии Михайловиче Потапове (точное родство которого с нашей линией Потаповых ещё предстоит выяснить). Позже Лидия встретила Владимира Потапова — сына Михаила и Софьи из Троицкого, — а их дочь Ирина соединила судьбу с Андреем Родионовым, внуком того самого политрука Виктора Маркелова. И все четыре реки памяти — Тишерек, Уса, Крымза и Волга — сошлись в одном поколении, чтобы эта история наконец прозвучала вслух."
    ],
    "ambient": "audio/ambient/amb-07.m4a?v=2",
    "ambientLabel": "Муранка: треск сосен и большая вода",
    "photo": {
      "src": "archive/places/syzran-debaye-1895.jpg",
      "title": "Поволжье на снимке барона Жозефа де Бая, 1895 г.",
      "cap": "Снимок 1895 года — того самого года, когда барон де Бай проводил раскопки в Муранке."
    },
    "audio": "audio/chapters/chapter-07.m4a?v=4",
    "eraAudioLabel": "Архивная запись: «Из-за острова на стрежень» (сл. Д. Садовникова, исп. Ф. Шаляпин, до 1938 г.):",
    "eraAudio": "audio/era/iz-za-ostrova-chaliapin.ogg"
  }
];

  function renderStory() {
    if (!els.storyContainer) return;
    els.storyContainer.innerHTML = `
      <header class="story-header">
        <div class="story-kicker">Документально-литературная хроника</div>
        <h1>По рекам и годам: история одного рода</h1>
        <p class="story-lead">От берегов Тишерека и сосен Муранского бора до каменной Сызрани и фронтовых лесов под Себежем. Все имена, даты и события сверены с архивом (239 персон, 190 связей, 130 сканов).</p>
      </header>
    `;
    const frag = document.createDocumentFragment();
    for (const ch of STORY_CHAPTERS) {
      const num = ch.num || ch.kicker || '';
      const paras = ch.text || ch.paragraphs || [];
      const photoFile = ch.photo ? (ch.photo.file || ch.photo.src || '') : '';
      const photoCap = ch.photo ? (ch.photo.caption || ch.photo.cap || '') : '';
      const sec = document.createElement('section');
      sec.className = 'story-chapter';
      if (ch.ambient) sec.dataset.ambient = ch.ambient;
      if (ch.ambientLabel) sec.dataset.ambientLabel = ch.ambientLabel;
      sec.innerHTML = `
        <div class="story-ch-num">${escapeHtml(num)}${ch.meta ? ` · ${escapeHtml(ch.meta)}` : ''}</div>
        <h2>${escapeHtml(ch.title)}</h2>
        ${ch.audio ? `
          <div class="chapter-audio" style="margin:8px 0 12px;">
            <span class="chapter-audio-label" style="display:block;font-size:12px;color:var(--text-secondary);margin-bottom:4px;">Слушать главу:</span>
            <audio controls preload="metadata" src="${escapeHtml(ch.audio)}" style="width:100%;max-width:460px;"></audio>
          </div>
        ` : ''}
        ${ch.quote ? `<blockquote class="place-quote">${escapeHtml(ch.quote)}</blockquote>` : ''}
        ${ch.eraAudio ? `
          <div class="chapter-audio" style="margin-bottom:14px;">
            <span class="chapter-audio-label" style="display:block;font-size:12px;color:var(--text-secondary);margin-bottom:4px;">${escapeHtml(ch.eraAudioLabel || 'Архивная аудиозапись:')}</span>
            <audio controls preload="metadata" src="${escapeHtml(ch.eraAudio)}" style="width:100%;max-width:460px;"></audio>
          </div>
        ` : ''}
        <div class="story-body-grid${ch.photo ? ' has-photo' : ''}">
          <div class="story-paragraphs">
            ${paras.map(p => `<p>${escapeHtml(p)}</p>`).join('')}
          </div>
          ${ch.photo ? `
            <button type="button" class="story-figure" title="${escapeHtml(ch.photo.title)}">
              <img src="${escapeHtml(photoFile)}" alt="${escapeHtml(ch.photo.title)}" loading="lazy">
              <span class="story-fig-title">${escapeHtml(ch.photo.title)}</span>
              <span class="story-fig-cap">${escapeHtml(photoCap)}</span>
            </button>
          ` : ''}
        </div>
      `;
      const figBtn = sec.querySelector('.story-figure');
      if (figBtn && ch.photo) {
        figBtn.addEventListener('click', () => openLightbox({ file: photoFile, title: ch.photo.title, caption: photoCap }));
      }
      frag.appendChild(sec);
    }
    els.storyContainer.appendChild(frag);
    const chapterAudios = Array.from(els.storyContainer.querySelectorAll('section.story-chapter audio'));
    chapterAudios.forEach(au => {
      au.addEventListener('play', () => {
        chapterAudios.forEach(other => {
          if (other !== au && !other.paused) other.pause();
        });
      });
    });
  }

  function openPersonDialog(pid) {
    const p = state.personsById.get(pid);
    if (!p) return;

    const conf = CONF_META[p.confidence] || CONF_META.probable;
    const branchNames = {
      potapov: 'Ветвь Потаповых / Пыруновых',
      kuznetsov: 'Ветвь Кузнецовых / Чеботаревых',
      makarov: 'Ветвь Макаровых / Даниловых',
      markelov: 'Ветвь Маркеловых / Землянцевых'
    };
    const bName = branchNames[state.branchOf.get(pid)] || '';

    els.dialogBadges.innerHTML = `
      <span class="pill-tag ${conf.cls}">${escapeHtml(conf.label)}</span>
      ${bName ? `<span class="pill-tag" style="background:var(--bg-subtle);color:var(--text-secondary)">${escapeHtml(bName)}</span>` : ''}
      ${p.generation ? `<span class="pill-tag" style="background:var(--bg-subtle);color:var(--text-secondary)">Поколение ${p.generation}</span>` : ''}
    `;

    els.dialogName.textContent = p.display;
    els.dialogRole.textContent = p.role || 'Родственник';

    const parents = (state.parentsOf.get(pid) || []).map(r => state.personsById.get(r.id)).filter(Boolean);
    const children = (state.childrenOf.get(pid) || []).map(r => state.personsById.get(r.id)).filter(Boolean);

    const makeRelChips = (arr) => arr.length
      ? `<div class="rel-chips">${arr.map(x => `<button type="button" class="rel-chip" data-jump-id="${escapeHtml(x.id)}">${escapeHtml(x.display)}</button>`).join('')}</div>`
      : '<div class="detail-sub">Не указаны в реестре</div>';

    const sourcesHtml = p.sources?.length
      ? `<div class="detail-box"><div class="detail-label">Архивные источники</div><div class="source-list">${p.sources.map((url, i) => `<a class="source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Открыть запись № ${i + 1} (FamilySearch) ↗</a>`).join('')}</div></div>`
      : '';

    const portraitHtml = p.photo
      ? `<div class="detail-box dialog-portrait-box"><button type="button" class="dialog-portrait-btn" data-open-portrait="1" aria-label="Открыть портрет крупно"><img src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.display)}"></button><div class="detail-sub">Нажмите на портрет, чтобы открыть крупно</div></div>`
      : '';

    const orderedScans = (p.scans || []).slice().sort((a, b) => {
      const aList = /-list\.jpg$/i.test(a.file) ? 1 : 0;
      const bList = /-list\.jpg$/i.test(b.file) ? 1 : 0;
      return aList - bList;
    });

    const scansHtml = orderedScans.length
      ? `<div class="detail-box"><div class="detail-label">Фото и архивные сканы (${orderedScans.length})</div><div class="scan-grid">${orderedScans.map((s, idx) => {
          const marker = extractRecordMarker(s);
          return `<button type="button" class="scan-thumb" data-scan-idx="${idx}" title="${escapeHtml(s.title)}">${marker ? `<span class="scan-badge">${escapeHtml(marker)}</span>` : ''}<img src="${escapeHtml(s.file)}" alt="${escapeHtml(s.title)}" loading="lazy"><span class="scan-title">${escapeHtml(s.title)}</span></button>`;
        }).join('')}</div></div>`
      : '';

    els.dialogBody.innerHTML = `
      ${portraitHtml}
      <div class="detail-grid">
        <div class="detail-box">
          <div class="detail-label">Рождение</div>
          <div class="detail-value">${escapeHtml(formatFullDate(p.birth))}</div>
          ${p.birth?.place ? `<div class="detail-sub">${escapeHtml(p.birth.place)}</div>` : ''}
        </div>
        <div class="detail-box">
          <div class="detail-label">Смерть</div>
          <div class="detail-value">${escapeHtml(formatFullDate(p.death))}</div>
        </div>
      </div>

      ${p.note ? `<div class="detail-box"><div class="detail-label">Примечание исследователя</div><div>${escapeHtml(p.note)}</div></div>` : ''}

      <div class="detail-box">
        <div class="detail-label">Родители</div>
        ${makeRelChips(parents)}
      </div>

      <div class="detail-box">
        <div class="detail-label">Дети (${children.length})</div>
        ${makeRelChips(children)}
      </div>

      ${scansHtml}
      ${sourcesHtml}
    `;

    const portraitBtn = els.dialogBody.querySelector('[data-open-portrait]');
    if (portraitBtn && p.photo) {
      portraitBtn.addEventListener('click', () => openLightbox({
        file: p.photo,
        title: p.display,
        caption: p.role || 'Портрет из семейного архива',
        source: p.sources?.[0] || ''
      }));
    }

    els.dialogBody.querySelectorAll('[data-scan-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.scanIdx);
        const item = orderedScans[idx];
        if (item) openLightbox(item);
      });
    });

    els.dialogBody.querySelectorAll('[data-jump-id]').forEach(btn => {
      btn.addEventListener('click', () => openPersonDialog(btn.dataset.jumpId));
    });

    const inTree = Boolean(state.layout?.nodePos.has(pid));
    els.btnFocusTree.hidden = !inTree;
    els.btnFocusTree.onclick = () => {
      state.highlightedId = pid;
      els.dialog.close();
      applyHighlight();
      focusOnPerson(pid);
    };

    if (!els.dialog.open) {
      els.dialog.showModal();
    }
  }

  function updateCounts() {
    const visiblePersons = state.data.persons.filter(isVisibleInCurrentMode);
    const inTreeCount = visiblePersons.filter(p => state.connectedIds.has(p.id)).length;
    els.countTree.textContent = String(inTreeCount);
    els.countDirectory.textContent = String(visiblePersons.length);
    els.countHypotheses.textContent = String((state.data.hypotheses || []).length);

    const meta = state.data.meta || {};
    els.metaSummary.textContent = `Реестр v${meta.version || '—'} · обн. ${meta.updated || '—'} · ${visiblePersons.length} персон`;
  }

  function switchView(viewName) {
    state.activeView = viewName;
    els.tabBtns.forEach(b => b.classList.toggle('is-active', b.dataset.view === viewName));
    els.viewPanels.forEach(p => {
      const active = p.id === `view-${viewName}`;
      p.hidden = !active;
      p.classList.toggle('is-active', active);
    });
    if (viewName === 'directory') renderDirectory();
  }

  function setupInteractions() {
    // Tabs
    els.tabBtns.forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Public mode toggle (hide father's line)
    els.publicToggle.addEventListener('change', () => {
      state.publicMode = els.publicToggle.checked;
      els.chipMarkelov.hidden = state.publicMode;
      if (els.chipPaternal) els.chipPaternal.hidden = state.publicMode;
      if (state.publicMode && (state.activeBranch === 'markelov' || state.activeBranch === 'paternal')) {
        state.activeBranch = 'all';
        els.branchChips.forEach(c => c.classList.toggle('is-active', c.dataset.branch === 'all'));
      }
      state.highlightedId = null;
      updateCounts();
      renderTree();
      fitTreeToView();
      if (state.activeView === 'directory') renderDirectory();
    });

    // Scope switch (Direct ancestors vs All connected)
    els.scopeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        state.treeScope = btn.dataset.scope;
        els.scopeBtns.forEach(b => b.classList.toggle('is-active', b === btn));
        state.highlightedId = null;
        renderTree();
        fitTreeToView();
      });
    });

    // Branch filters
    els.branchChips.forEach(chip => {
      chip.addEventListener('click', () => {
        state.activeBranch = chip.dataset.branch;
        els.branchChips.forEach(c => c.classList.toggle('is-active', c === chip));
        state.highlightedId = null;
        renderTree();
        fitTreeToView();
      });
    });

    els.clearHighlightBtn.addEventListener('click', () => {
      state.highlightedId = null;
      state.highlightMediaOnly = false;
      applyHighlight();
    });

    // Theme toggle (following modern-web-guidance dark-mode-toggle)
    els.themeToggle.addEventListener('click', () => {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const osDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const current = meta.content === 'dark' || (meta.content === 'light dark' && osDark) ? 'dark' : 'light';
      const target = current === 'dark' ? 'light' : 'dark';
      const osCurrent = osDark ? 'dark' : 'light';
      try {
        if (target === osCurrent) {
          localStorage.removeItem('color-scheme');
          meta.content = 'light dark';
        } else {
          localStorage.setItem('color-scheme', target);
          meta.content = target;
        }
      } catch {
        meta.content = target === osCurrent ? 'light dark' : target;
      }
    });

    // Global Search
    els.searchInput.addEventListener('input', () => {
      const q = els.searchInput.value.trim().toLowerCase();
      if (state.activeView === 'directory') renderDirectory();
      if (!q) {
        els.searchResults.hidden = true;
        return;
      }
      const matches = state.data.persons
        .filter(p => isVisibleInCurrentMode(p))
        .filter(p => `${p.display} ${p.birth?.place || ''} ${p.birth?.date || ''}`.toLowerCase().includes(q))
        .slice(0, 12);

      els.searchResults.innerHTML = '';
      if (!matches.length) {
        els.searchResults.innerHTML = '<div class="search-item"><span class="search-item-meta">Ничего не найдено</span></div>';
      } else {
        for (const m of matches) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'search-item';
          item.innerHTML = `
            <span class="search-item-title">${escapeHtml(m.display)}</span>
            <span class="search-item-meta">${escapeHtml(m.role || '')} · ${escapeHtml(formatYear(m.birth?.date))}${m.birth?.place ? ` · ${escapeHtml(m.birth.place)}` : ''}</span>
          `;
          item.addEventListener('click', () => {
            els.searchResults.hidden = true;
            if (state.layout?.nodePos.has(m.id)) {
              state.highlightedId = m.id;
              applyHighlight();
              focusOnPerson(m.id);
            } else {
              openPersonDialog(m.id);
            }
          });
          els.searchResults.appendChild(item);
        }
      }
      els.searchResults.hidden = false;
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-box')) {
        els.searchResults.hidden = true;
      }
    });

    // Directory filters
    els.dirConfidence.addEventListener('change', renderDirectory);
    els.dirScope.addEventListener('change', renderDirectory);

    // Canvas Pan & Zoom
    const vp = els.canvasViewport;
    vp.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.person-card') || e.target.closest('.zoom-controls')) return;
      state.isDragging = true;
      state.dragStartX = e.clientX - state.panX;
      state.dragStartY = e.clientY - state.panY;
      vp.setPointerCapture(e.pointerId);
    });

    vp.addEventListener('pointermove', (e) => {
      if (!state.isDragging) return;
      state.panX = e.clientX - state.dragStartX;
      state.panY = e.clientY - state.dragStartY;
      updateTransform();
    });

    vp.addEventListener('pointerup', (e) => {
      if (state.isDragging) {
        state.isDragging = false;
        vp.releasePointerCapture(e.pointerId);
      }
    });

    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const nextZoom = Math.max(0.2, Math.min(2.2, state.zoom * factor));
      state.panX = mx - (mx - state.panX) * (nextZoom / state.zoom);
      state.panY = my - (my - state.panY) * (nextZoom / state.zoom);
      state.zoom = nextZoom;
      updateTransform();
    }, { passive: false });

    const zoomBy = (factor) => {
      const vw = vp.clientWidth / 2;
      const vh = vp.clientHeight / 2;
      const nextZoom = Math.max(0.2, Math.min(2.2, state.zoom * factor));
      state.panX = vw - (vw - state.panX) * (nextZoom / state.zoom);
      state.panY = vh - (vh - state.panY) * (nextZoom / state.zoom);
      state.zoom = nextZoom;
      updateTransform();
    };

    els.zoomIn.addEventListener('click', () => zoomBy(1.2));
    els.zoomOut.addEventListener('click', () => zoomBy(0.83));
    els.zoomFit.addEventListener('click', () => fitTreeToView(true));

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select')) return;
      if (e.key === '/') {
        e.preventDefault();
        els.searchInput.focus();
      } else if (e.key === '=' || e.key === '+') {
        zoomBy(1.18);
      } else if (e.key === '-') {
        zoomBy(0.85);
      } else if (e.key === '0') {
        fitTreeToView();
      }
    });

    // Fallback for dialog light-dismiss where closedby="any" is unsupported (e.g. Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      els.dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, els.dialog); });
      els.dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, els.dialog)) els.dialog.close();
      });
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function init() {
    try {
      const data = await loadData();
      buildGraph(data);
      updateCounts();
      renderTree();
      renderHypotheses();
      renderPlaces();
      renderStory();
      setupInteractions();
      requestAnimationFrame(fitTreeToView);
    } catch (err) {
      els.metaSummary.textContent = err.message;
    }
  }

  init();
})();
