(() => {
  'use strict';

  const CARD_W = 246;
  const CARD_H = 114;
  const SPOUSE_GAP = 34;
  const BLOCK_GAP = 48;
  const GEN_HEIGHT = 200;
  const STAGE_PAD_X = 90;
  const STAGE_PAD_Y = 64;

  const GEN_LABELS = {
    '-3': 'Поколение −3 · Бабушки и дедушки Юлии',
    '-2': 'Поколение −2 · Родители Юлии',
    '-1': 'Поколение −1 · Юлия и Аркадий Яговкины'
  };

  const CONF_META = {
    confirmed: { short: 'Д', label: 'Подтверждено документом', cls: 'conf-confirmed' },
    probable: { short: 'С', label: 'Семейные сведения', cls: 'conf-probable' },
    family: { short: 'С', label: 'Семейная схема', cls: 'conf-family' },
    hypothesis: { short: '?', label: 'Гипотеза', cls: 'conf-hypothesis' }
  };

  const BRANCH_ORDER = { volchek: 0, aleksashin: 1, dementiev: 2, yagovkin: 3 };

  const state = {
    data: null,
    personsById: new Map(),
    parentsOf: new Map(),
    childrenOf: new Map(),
    spousesOf: new Map(),
    activeBranch: 'all',
    activeView: 'tree',
    highlightedId: null,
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
    tabBtns: document.querySelectorAll('.tab-btn'),
    viewPanels: document.querySelectorAll('.view-panel'),
    searchInput: document.getElementById('global-search'),
    searchResults: document.getElementById('search-results'),
    themeToggle: document.getElementById('theme-toggle'),
    branchChips: document.querySelectorAll('.branch-filters .chip'),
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
    dirStats: document.getElementById('dir-stats'),
    directoryGrid: document.getElementById('directory-grid'),
    dialog: document.getElementById('person-dialog'),
    dialogBadges: document.getElementById('dialog-badges'),
    dialogName: document.getElementById('dialog-person-name'),
    dialogRole: document.getElementById('dialog-person-role'),
    dialogBody: document.getElementById('dialog-body'),
    btnFocusTree: document.getElementById('btn-focus-tree')
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatYear(dateStr) {
    if (!dateStr) return '?';
    const m = /^(\d{4})/.exec(dateStr);
    return m ? m[1] : dateStr;
  }

  function formatFullDate(obj) {
    if (!obj || !obj.date) return 'неизвестно';
    const parts = obj.date.split('-');
    if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
    if (parts.length === 2) return `${parts[1]}.${parts[0]}`;
    return obj.date;
  }

  function buildIndex(data) {
    state.data = data;
    state.personsById.clear();
    state.parentsOf.clear();
    state.childrenOf.clear();
    state.spousesOf.clear();

    for (const p of data.persons) {
      state.personsById.set(p.id, p);
      state.parentsOf.set(p.id, []);
      state.childrenOf.set(p.id, []);
      state.spousesOf.set(p.id, []);
    }

    for (const r of data.relations) {
      if (r.type === 'parent') {
        if (!state.personsById.has(r.parent) || !state.personsById.has(r.child)) continue;
        state.parentsOf.get(r.child).push({ id: r.parent, evidence: r.evidence, source: r.source });
        state.childrenOf.get(r.parent).push({ id: r.child, evidence: r.evidence, source: r.source });
      } else if (r.type === 'spouse') {
        if (!state.personsById.has(r.a) || !state.personsById.has(r.b)) continue;
        state.spousesOf.get(r.a).push({ id: r.b, evidence: r.evidence, source: r.source });
        state.spousesOf.get(r.b).push({ id: r.a, evidence: r.evidence, source: r.source });
      }
    }
  }

  function isVisibleInTree(person) {
    if (state.activeBranch === 'all') return true;
    return person.branch === state.activeBranch;
  }

  function computeTreeLayout() {
    const visiblePersons = state.data.persons.filter(isVisibleInTree);
    const visibleSet = new Set(visiblePersons.map(p => p.id));

    const gensMap = new Map();
    for (const p of visiblePersons) {
      const g = p.generation ?? -2;
      if (!gensMap.has(g)) gensMap.set(g, []);
      gensMap.get(g).push(p);
    }
    const gens = Array.from(gensMap.keys()).sort((a, b) => a - b);

    const partnerAdj = new Map();
    const addPartner = (a, b) => {
      if (!visibleSet.has(a) || !visibleSet.has(b) || a === b) return;
      if (!partnerAdj.has(a)) partnerAdj.set(a, new Set());
      if (!partnerAdj.has(b)) partnerAdj.set(b, new Set());
      partnerAdj.get(a).add(b);
      partnerAdj.get(b).add(a);
    };

    // Explicit spouse relations
    const spousePairs = new Map();
    for (const pid of visibleSet) {
      for (const sp of state.spousesOf.get(pid) || []) {
        if (!visibleSet.has(sp.id)) continue;
        addPartner(pid, sp.id);
        const key = [pid, sp.id].sort().join('|');
        if (!spousePairs.has(key)) {
          spousePairs.set(key, { key, parents: [pid, sp.id].sort(), children: [] });
        }
      }
    }

    // Unions from shared children
    const unionMap = new Map();
    for (const childId of visibleSet) {
      const ps = (state.parentsOf.get(childId) || [])
        .map(x => x.id)
        .filter(pid => visibleSet.has(pid));
      if (ps.length === 0) continue;
      if (ps.length === 2) addPartner(ps[0], ps[1]);
      const key = [...ps].sort().join('|');
      if (!unionMap.has(key)) {
        unionMap.set(key, { key, parents: [...ps].sort(), children: [] });
      }
      unionMap.get(key).children.push(childId);
    }

    // Merge childless spouse pairs into unionMap so spouse lines are drawn
    for (const [key, pair] of spousePairs.entries()) {
      if (!unionMap.has(key)) {
        unionMap.set(key, pair);
      }
    }

    const blocksByGen = new Map();
    for (const g of gens) {
      const list = gensMap.get(g);
      const seen = new Set();
      const blocks = [];

      for (const p of list) {
        if (seen.has(p.id)) continue;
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
        comp.sort((a, b) => {
          const ba = BRANCH_ORDER[state.personsById.get(a)?.branch] ?? 9;
          const bb = BRANCH_ORDER[state.personsById.get(b)?.branch] ?? 9;
          return ba - bb;
        });

        blocks.push({
          id: comp.join('+'),
          gen: g,
          members: comp,
          x: 0,
          width: comp.length * CARD_W + (comp.length - 1) * SPOUSE_GAP
        });
      }
      blocksByGen.set(g, blocks);
    }

    const posX = new Map();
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
      // Top-down or bottom-up: start from top-most generation so 4 grandparents space evenly
      const topGen = gens[0];
      const topBlocks = blocksByGen.get(topGen) || [];
      topBlocks.sort((a, b) => {
        const ba = BRANCH_ORDER[state.personsById.get(a.members[0])?.branch] ?? 9;
        const bb = BRANCH_ORDER[state.personsById.get(b.members[0])?.branch] ?? 9;
        return ba - bb;
      });
      let curX = STAGE_PAD_X;
      for (const blk of topBlocks) {
        blk.x = curX;
        blk.members.forEach((m, idx) => posX.set(m, curX + idx * (CARD_W + SPOUSE_GAP)));
        curX += blk.width + BLOCK_GAP;
      }

      // Top-down centering of children under parents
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
          } else {
            blk.x = STAGE_PAD_X;
          }
        }
        resolveOverlaps(blocks);
      }

      // Bottom-up refinement if needed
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
          }
        }
        resolveOverlaps(blocks);
      }
    }

    const nodePos = new Map();
    let maxX = 800;
    const minGen = gens.length ? gens[0] : -3;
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

    return { gens, minGen, nodePos, unionMap, maxX, maxY };
  }

  function renderTree() {
    const layout = computeTreeLayout();
    state.layout = layout;
    const { gens, minGen, nodePos, unionMap, maxX, maxY } = layout;

    els.canvasStage.style.width = `${maxX}px`;
    els.canvasStage.style.height = `${maxY}px`;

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

    const svgNS = 'http://www.w3.org/2000/svg';
    els.treeEdges.setAttribute('width', String(maxX));
    els.treeEdges.setAttribute('height', String(maxY));
    els.treeEdges.innerHTML = '';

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

      const childNodes = union.children
        .map(cid => ({ id: cid, pos: nodePos.get(cid) }))
        .filter(item => item.pos);
      if (!childNodes.length) continue;

      const parentGen = pCoords[0].gen;
      const busIdx = genBusCounter.get(parentGen) || 0;
      genBusCounter.set(parentGen, busIdx + 1);

      const minChildY = Math.min(...childNodes.map(c => c.pos.y));
      const baseGapTop = pCoords[0].y + CARD_H + 14;
      const baseGapBot = minChildY - 14;
      const busY = baseGapTop + ((busIdx % 4) * ((baseGapBot - baseGapTop) / 4));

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
        path.classList.add('edge-path', 'edge-family');
        path.dataset.nodes = [...union.parents, childId].join(',');
        els.treeEdges.appendChild(path);
      }
    }

    els.treeNodes.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const [pid, pos] of nodePos.entries()) {
      const p = state.personsById.get(pid);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'person-card';
      card.dataset.id = pid;
      card.dataset.branch = p.branch || 'volchek';
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;
      card.style.width = `${CARD_W}px`;

      const conf = CONF_META[p.confidence] || CONF_META.probable;
      const bDate = p.birth?.date ? formatFullDate(p.birth) : null;
      const dDate = p.death?.date ? formatFullDate(p.death) : null;
      const years = dDate ? `${bDate || '?'} — ${dDate}` : (bDate ? `р. ${bDate}` : 'даты неизвестны');

      card.innerHTML = `
        <div class="card-top">
          <span class="card-role">${escapeHtml(p.role || 'персона')}</span>
          <span class="card-badges-right">
            <span class="badge-conf ${conf.cls}" title="${escapeHtml(conf.label)}">${conf.short}</span>
          </span>
        </div>
        <div class="card-head-row">
          <div class="card-head-text">
            <h3 class="card-name">${escapeHtml(p.display)}</h3>
            <div class="card-dates"><span>${escapeHtml(years)}</span></div>
          </div>
        </div>
        ${p.birth?.place ? `<div class="card-place" title="${escapeHtml(p.birth.place)}">${escapeHtml(p.birth.place)}</div>` : ''}
      `;
      card.addEventListener('click', () => openPersonDialog(pid));
      frag.appendChild(card);
    }
    els.treeNodes.appendChild(frag);
    applyHighlight();
  }

  function applyHighlight() {
    const id = state.highlightedId;
    els.clearHighlightBtn.hidden = !id;
    const cards = els.treeNodes.querySelectorAll('.person-card');
    const edges = els.treeEdges.querySelectorAll('.edge-path, .edge-spouse');

    if (!id) {
      cards.forEach(c => c.classList.remove('is-dimmed', 'is-highlighted'));
      edges.forEach(e => e.classList.remove('is-dimmed', 'is-highlighted'));
      return;
    }

    const related = new Set([id]);
    for (const sp of state.spousesOf.get(id) || []) related.add(sp.id);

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
      const active = nodes.every(n => related.has(n));
      e.classList.toggle('is-highlighted', active);
      e.classList.toggle('is-dimmed', !active);
    });
  }

  function renderDirectory() {
    const list = state.data.persons;
    els.dirStats.textContent = `Всего в древе: ${list.length} персон`;
    els.directoryGrid.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (const p of list) {
      const card = document.createElement('article');
      card.className = 'dir-card';
      const conf = CONF_META[p.confidence] || CONF_META.probable;
      const bDate = formatFullDate(p.birth);
      const dDate = p.death?.date ? formatFullDate(p.death) : '—';
      card.innerHTML = `
        <div class="dir-card-head">
          <span class="badge-conf ${conf.cls}">${conf.short}</span>
          <span class="dir-role">${escapeHtml(p.role || '')} · поколение ${p.generation}</span>
        </div>
        <h3>${escapeHtml(p.display)}</h3>
        <div class="dir-meta">
          <div><strong>Рождение:</strong> ${escapeHtml(bDate)}</div>
          <div><strong>Смерть:</strong> ${escapeHtml(dDate)}</div>
        </div>
        ${p.note ? `<p class="dir-note">${escapeHtml(p.note)}</p>` : ''}
      `;
      card.addEventListener('click', () => openPersonDialog(p.id));
      frag.appendChild(card);
    }
    els.directoryGrid.appendChild(frag);
  }

  function openPersonDialog(id) {
    const p = state.personsById.get(id);
    if (!p) return;

    const conf = CONF_META[p.confidence] || CONF_META.probable;
    els.dialogBadges.innerHTML = `
      <span class="badge-conf ${conf.cls}">${conf.short}</span>
      <span class="dialog-conf-label">${escapeHtml(conf.label)}</span>
    `;
    els.dialogName.textContent = p.display;
    els.dialogRole.textContent = `${p.role || ''} · Поколение ${p.generation}`;

    const parents = (state.parentsOf.get(id) || []).map(x => state.personsById.get(x.id)).filter(Boolean);
    const children = (state.childrenOf.get(id) || []).map(x => state.personsById.get(x.id)).filter(Boolean);
    const spouses = (state.spousesOf.get(id) || []).map(x => state.personsById.get(x.id)).filter(Boolean);

    const makeLinks = (arr) => arr.length
      ? arr.map(x => `<button type="button" class="rel-chip" data-person-id="${escapeHtml(x.id)}">${escapeHtml(x.display)}</button>`).join('')
      : '<span class="muted">не указано</span>';

    els.dialogBody.innerHTML = `
      <div class="dialog-grid">
        <div class="dialog-field">
          <div class="field-label">Дата рождения</div>
          <div class="field-val">${escapeHtml(formatFullDate(p.birth))}</div>
        </div>
        <div class="dialog-field">
          <div class="field-label">Дата смерти</div>
          <div class="field-val">${escapeHtml(p.death?.date ? formatFullDate(p.death) : 'не указана')}</div>
        </div>
      </div>
      <div class="dialog-section">
        <h4>Родственные связи</h4>
        <div class="rel-row"><strong>Родители:</strong> <div class="rel-list">${makeLinks(parents)}</div></div>
        <div class="rel-row"><strong>Супруг(а):</strong> <div class="rel-list">${makeLinks(spouses)}</div></div>
        <div class="rel-row"><strong>Дети:</strong> <div class="rel-list">${makeLinks(children)}</div></div>
      </div>
      ${p.note ? `<div class="dialog-section"><h4>Примечание</h4><p>${escapeHtml(p.note)}</p></div>` : ''}
      ${p.sources?.length ? `<div class="dialog-section"><h4>Источники</h4><ul>${p.sources.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>` : ''}
    `;

    els.dialogBody.querySelectorAll('[data-person-id]').forEach(btn => {
      btn.addEventListener('click', () => openPersonDialog(btn.dataset.personId));
    });

    els.btnFocusTree.onclick = () => {
      els.dialog.close();
      switchView('tree');
      state.highlightedId = id;
      applyHighlight();
      focusOnNode(id);
    };

    if (!els.dialog.open) els.dialog.showModal();
  }

  function focusOnNode(id) {
    const pos = state.layout?.nodePos?.get(id);
    if (!pos) return;
    const rect = els.canvasViewport.getBoundingClientRect();
    state.zoom = 1;
    state.panX = rect.width / 2 - (pos.x + CARD_W / 2);
    state.panY = rect.height / 2 - (pos.y + CARD_H / 2);
    applyTransform();
  }

  function applyTransform() {
    els.canvasStage.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    els.zoomLevel.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function fitTree() {
    if (!state.layout) return;
    const rect = els.canvasViewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scaleX = (rect.width - 40) / state.layout.maxX;
    const scaleY = (rect.height - 40) / state.layout.maxY;
    state.zoom = Math.max(0.45, Math.min(1.15, Math.min(scaleX, scaleY)));
    state.panX = (rect.width - state.layout.maxX * state.zoom) / 2;
    state.panY = Math.max(16, (rect.height - state.layout.maxY * state.zoom) / 2);
    applyTransform();
  }

  function switchView(view) {
    state.activeView = view;
    els.tabBtns.forEach(b => b.classList.toggle('is-active', b.dataset.view === view));
    els.viewPanels.forEach(p => {
      const match = p.id === `view-${view}`;
      p.hidden = !match;
      p.classList.toggle('is-active', match);
    });
  }

  function setupInteractions() {
    els.tabBtns.forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    els.branchChips.forEach(chip => {
      chip.addEventListener('click', () => {
        state.activeBranch = chip.dataset.branch;
        els.branchChips.forEach(c => c.classList.toggle('is-active', c === chip));
        renderTree();
        fitTree();
      });
    });

    els.clearHighlightBtn.addEventListener('click', () => {
      state.highlightedId = null;
      applyHighlight();
    });

    els.zoomIn.addEventListener('click', () => {
      state.zoom = Math.min(2, state.zoom + 0.15);
      applyTransform();
    });
    els.zoomOut.addEventListener('click', () => {
      state.zoom = Math.max(0.3, state.zoom - 0.15);
      applyTransform();
    });
    els.zoomFit.addEventListener('click', fitTree);

    els.canvasViewport.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.person-card, .zoom-controls')) return;
      state.isDragging = true;
      state.dragStartX = e.clientX - state.panX;
      state.dragStartY = e.clientY - state.panY;
      els.canvasViewport.classList.add('is-dragging');
    });
    window.addEventListener('pointermove', (e) => {
      if (!state.isDragging) return;
      state.panX = e.clientX - state.dragStartX;
      state.panY = e.clientY - state.dragStartY;
      applyTransform();
    });
    window.addEventListener('pointerup', () => {
      state.isDragging = false;
      els.canvasViewport.classList.remove('is-dragging');
    });

    els.canvasViewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      const nextZoom = Math.max(0.3, Math.min(2.2, state.zoom + delta));
      const rect = els.canvasViewport.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      state.panX = mx - ((mx - state.panX) / state.zoom) * nextZoom;
      state.panY = my - ((my - state.panY) / state.zoom) * nextZoom;
      state.zoom = nextZoom;
      applyTransform();
    }, { passive: false });

    els.searchInput.addEventListener('input', () => {
      const q = els.searchInput.value.trim().toLowerCase().replace(/ё/g, 'е');
      if (!q) {
        els.searchResults.hidden = true;
        return;
      }
      const matches = state.data.persons.filter(p => {
        const hay = `${p.display} ${p.birth?.date || ''} ${p.death?.date || ''} ${p.note || ''}`.toLowerCase().replace(/ё/g, 'е');
        return hay.includes(q);
      });
      els.searchResults.innerHTML = matches.length
        ? matches.map(p => `<button type="button" class="search-item" data-id="${escapeHtml(p.id)}"><strong>${escapeHtml(p.display)}</strong><span>${escapeHtml(formatYear(p.birth?.date))}</span></button>`).join('')
        : '<div class="search-empty">Ничего не найдено</div>';
      els.searchResults.hidden = false;
      els.searchResults.querySelectorAll('.search-item').forEach(btn => {
        btn.addEventListener('click', () => {
          els.searchResults.hidden = true;
          openPersonDialog(btn.dataset.id);
        });
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== els.searchInput) {
        e.preventDefault();
        els.searchInput.focus();
      }
    });

    if (els.themeToggle) {
      els.themeToggle.addEventListener('click', () => {
        const meta = document.querySelector('meta[name="color-scheme"]');
        const isDark = meta.content === 'dark' || (meta.content === 'light dark' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        const next = isDark ? 'light' : 'dark';
        meta.content = next;
        try { localStorage.setItem('color-scheme', next); } catch {}
      });
    }
  }

  function init() {
    const data = window.YAGOVKIN_DATA;
    if (!data) return;
    buildIndex(data);
    els.countTree.textContent = String(data.persons.length);
    els.countDirectory.textContent = String(data.persons.length);
    renderTree();
    renderDirectory();
    setupInteractions();
    requestAnimationFrame(fitTree);
  }

  init();
})();
