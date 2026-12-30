(() => {
  'use strict';

  const W = 2600;
  const H = 1950;
  const TRUNK_X = 1300;
  const BANNER_Y = 1605;
  const CANOPY_CENTER_Y = 1445;

  const els = {
    svg: document.getElementById('poster-svg'),
    scope: document.getElementById('poster-scope'),
    titleInput: document.getElementById('poster-title-input'),
    siblingsCheck: document.getElementById('poster-siblings'),
    rolesCheck: document.getElementById('poster-roles'),
    hideLivingDatesCheck: document.getElementById('poster-hide-living-dates'),
    btnSvg: document.getElementById('btn-export-svg'),
    btnPng: document.getElementById('btn-export-png'),
    btnPrint: document.getElementById('btn-print')
  };

  let rawData = null;
  let bgDataUrl = 'assets/oak-bg.jpg';

  async function loadData() {
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('./people.json', { cache: 'no-store' });
        if (res.ok) return await res.json();
      } catch {
        // Fallback to data.js
      }
    }
    if (window.GENEALOGY_DATA) return window.GENEALOGY_DATA;
    throw new Error('Не удалось загрузить данные');
  }

  async function preloadBgDataUrl() {
    try {
      const res = await fetch('assets/oak-bg.jpg');
      if (!res.ok) return;
      const blob = await res.blob();
      bgDataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
    } catch {
      // Keep relative path fallback
    }
  }

  function svgEl(tag, attrs = {}, textContent = null) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    if (textContent !== null) el.textContent = textContent;
    return el;
  }

  function extractYear(dateStr) {
    if (!dateStr) return null;
    const m = /(1\d{3}|20\d{2})/.exec(String(dateStr));
    return m ? m[1] : null;
  }

  function formatYears(p, hideLivingDates) {
    if (hideLivingDates && p.living) return '';
    const b = extractYear(p.birth?.date);
    const d = extractYear(p.death?.date);
    if (b && d) return `${b}–${d}`;
    if (b) return `р. ${b}`;
    if (d) return `ум. ${d}`;
    return '';
  }

  function shortDisplayName(name) {
    // Keep Surname + Name (+ Patronymic if fits) cleanly
    const clean = name.replace(/\s*\([^)]*\)/g, '').trim();
    const parts = clean.split(/\s+/);
    if (parts.length <= 2) return [clean];
    return [parts[0], parts.slice(1).join(' ')];
  }

  function buildCoupleTree(scope, showSiblings, showRoles) {
    const personsById = new Map(rawData.persons.map(p => [p.id, p]));
    const parentsOf = new Map();
    const childrenOf = new Map();
    for (const r of rawData.relations) {
      if (!personsById.has(r.parent) || !personsById.has(r.child)) continue;
      if (!parentsOf.has(r.child)) parentsOf.set(r.child, []);
      parentsOf.get(r.child).push(r.parent);
      if (!childrenOf.has(r.parent)) childrenOf.set(r.parent, new Set());
      childrenOf.get(r.parent).add(r.child);
    }

    // Add self, brothers, and parents for the personal family tree poster (living: true)
    const livingPersons = [
      {
        id: 'vlad-yatmankin',
        display: 'Ятманкин Владислав Игоревич',
        role: 'брат (по матери)',
        generation: 0,
        living: true,
        birth: { date: null }
      },
      {
        id: 'artem-rodionov',
        display: 'Родионов Артём Андреевич',
        role: 'я',
        generation: 0,
        living: true,
        birth: { date: '1988-10-06' }
      },
      {
        id: 'gleb-rodionov',
        display: 'Родионов Глеб Андреевич',
        role: 'брат (по отцу)',
        generation: 0,
        living: true,
        birth: { date: null }
      },
      {
        id: 'irina-potapova',
        display: 'Потапова Ирина Владимировна',
        role: 'мама',
        generation: -1,
        living: true,
        birth: { date: '1967-07-24' }
      },
      {
        id: 'andrey-rodionov',
        display: 'Родионов Андрей Евгеньевич',
        role: 'папа',
        generation: -1,
        living: true,
        birth: { date: null }
      }
    ];
    for (const lp of livingPersons) {
      if (!personsById.has(lp.id)) personsById.set(lp.id, lp);
    }
    parentsOf.set('irina-potapova', ['vladimir-potapov', 'lidiya-makarova']);
    parentsOf.set('vlad-yatmankin', ['irina-potapova']);
    if (scope === 'full') {
      parentsOf.set('andrey-rodionov', ['rudelfina']);
      parentsOf.set('artem-rodionov', ['irina-potapova', 'andrey-rodionov']);
      parentsOf.set('gleb-rodionov', ['andrey-rodionov']);
    } else {
      parentsOf.set('artem-rodionov', ['irina-potapova']);
    }

    // Build couple/unit nodes starting from Gen 0 (Vlad, Artem, Gleb)
    const units = new Map();
    const personUnit = new Map();
    const edges = [];

    function createUnit(memberIds, genHint) {
      const validIds = memberIds.filter(id => personsById.has(id) && !personUnit.has(id));
      if (!validIds.length) return null;
      const members = validIds.map(id => personsById.get(id));
      const unitId = validIds.join('+');
      const gen = members[0].generation ?? genHint;
      const unit = {
        id: unitId,
        members,
        gen,
        parents: [],
        otherChildren: [],
        weight: 0
      };
      units.set(unitId, unit);
      for (const id of validIds) personUnit.set(id, unit);

      members.forEach((m, slotIdx) => {
        const ps = (parentsOf.get(m.id) || []).filter(pid => !personUnit.has(pid));
        if (ps.length) {
          const parentUnit = createUnit(ps, gen - 1);
          if (parentUnit) {
            unit.parents.push({ slot: members.length === 2 ? slotIdx : 0.5, target: parentUnit });
            edges.push({ from: unit, slot: members.length === 2 ? slotIdx : 0.5, to: parentUnit });
          }
        }
      });

      unit.weight = unit.parents.length
        ? unit.parents.reduce((s, p) => s + p.target.weight, 0)
        : 1;
      return unit;
    }

    const uArtem = createUnit(['artem-rodionov'], 0);
    const uVlad = createUnit(['vlad-yatmankin'], 0);
    const uGleb = scope === 'full' ? createUnit(['gleb-rodionov'], 0) : null;

    // Connect Vlad (and Gleb) to Mama / Papa unit
    const uParents = personUnit.get('irina-potapova');
    if (uVlad && uParents) {
      edges.push({ from: uVlad, slot: 0.5, to: uParents, toSlot: uParents.members.length === 2 ? 0 : 0.5 });
    }
    if (uGleb && uParents) {
      edges.push({ from: uGleb, slot: 0.5, to: uParents, toSlot: 1 });
    }

    // Collect collateral siblings & descendants of each canopy unit, including role-matched collateral branches
    const roleToAnchor = [
      [/Надежда Филимоновна|Марфа Филимоновна|Василий Филимонович|Филимон Васильевич|Филимон Пырунов/i, 'filimon-potapov'],
      [/Фёдор Потапович|Маркел Потапович/i, 'potap-pyrunov'],
      [/Наталья Сергеевна, сестра Михаила/i, 'sergey-potapov'],
      [/Иван Турутин|Михаил Турутин/i, 'mihail-turutin'],
      [/Сергей Чеботарев|Анна Сергеевна Чеботарева/i, 'sergey-chebotarev'],
      [/Егор Чеботарев|Иулиан Чеботарев|Григорий Чеботарев/i, 'aleksandr-chebotarev'],
      [/вероятный брат Елисея/i, 'elisey-chebotarev'],
      [/Александр Васильевич Кузнецов/i, 'vasiliy-loginov'],
      [/Филипп Логинович|Пётр Логинович/i, 'login-kuznetsov'],
      [/Максим Дмитриевич Орехов/i, 'dmitriy-osipov'],
      [/Михаил Ткачёв|Алексей Маркелов/i, 'semen-markelov'],
      [/Анна Карповна Землянцева|вероятная жена Карпа/i, 'karp-zemlyantsev'],
      [/Вера Гавриловна Землянцева/i, 'gavriil-zemlyantsev'],
      [/кандидат, родство не доказано/i, 'vladimir-potapov']
    ];

    if (showSiblings) {
      // First pass: direct children/grandchildren from relations
      const unitByMember = new Map();
      for (const u of units.values()) {
        for (const m of u.members) unitByMember.set(m.id, u);
      }

      const assignedExtra = new Set();
      for (const u of units.values()) {
        if (u.gen > -2) continue;
        const allChIds = new Set();
        for (const m of u.members) {
          for (const cid of childrenOf.get(m.id) || []) {
            if (!personUnit.has(cid)) {
              allChIds.add(cid);
              assignedExtra.add(cid);
              for (const gcid of childrenOf.get(cid) || []) {
                if (!personUnit.has(gcid)) { allChIds.add(gcid); assignedExtra.add(gcid); }
              }
              for (const cpid of parentsOf.get(cid) || []) {
                if (!personUnit.has(cpid)) { allChIds.add(cpid); assignedExtra.add(cpid); }
              }
            }
          }
        }
        if (scope === 'full' && u.members.some(m => m.id === 'valentina-pavlovna') && personsById.has('german-grigorov') && !personUnit.has('german-grigorov')) {
          allChIds.add('german-grigorov');
          assignedExtra.add('german-grigorov');
        }
        u._extraIds = allChIds;
      }

      // Second pass: attach all remaining non-rejected persons by role to their parent/ancestor unit
      for (const p of rawData.persons) {
        if (p.confidence === 'rejected' || personUnit.has(p.id) || assignedExtra.has(p.id)) continue;
        const roleStr = `${p.role || ''} ${p.display || ''}`;
        for (const [re, anchorId] of roleToAnchor) {
          if (re.test(roleStr)) {
            const targetUnit = unitByMember.get(anchorId);
            if (targetUnit && targetUnit._extraIds) {
              targetUnit._extraIds.add(p.id);
              assignedExtra.add(p.id);
            }
            break;
          }
        }
      }

      for (const u of units.values()) {
        if (!u._extraIds) continue;
        u.otherChildren = Array.from(u._extraIds)
          .map(cid => personsById.get(cid))
          .filter(Boolean)
          .sort((a, b) => (extractYear(a.birth?.date) || '9999').localeCompare(extractYear(b.birth?.date) || '9999'));
      }
    }

    const rootUnits = [uArtem].filter(Boolean);

    const totalWeight = rootUnits.reduce((s, u) => s + u.weight, 0) || 1;
    const MIN_A = (-165 * Math.PI) / 180;
    const MAX_A = (-15 * Math.PI) / 180;

    function assignAngles(unit, a0, a1) {
      unit.angle = (a0 + a1) / 2;
      if (!unit.parents.length) return;
      let cur = a0;
      const span = a1 - a0;
      for (const p of unit.parents) {
        const pSpan = span * (p.target.weight / unit.weight);
        assignAngles(p.target, cur, cur + pSpan);
        cur += pSpan;
      }
    }

    let curA = MIN_A;
    for (const ru of rootUnits) {
      const span = (MAX_A - MIN_A) * (ru.weight / totalWeight);
      assignAngles(ru, curA, curA + span);
      curA += span;
    }

    // Radii tuned for 2600x1950 oak canopy (Gen 0 at bottom roots, Gen -1 above banner, Gen -2..-8 in canopy)
    const RADII = {
      '-2': 250,
      '-3': 470,
      '-4': 680,
      '-5': 895,
      '-6': 1100,
      '-7': 1270,
      '-8': 1365
    };

    for (const u of units.values()) {
      u.w = u.members.length === 2 ? 316 : 196;
      u.h = 68;

      // Pre-compute sibling lines & exact bounding box BEFORE relaxation
      u.sibLines = [];
      u.ribW = 0;
      u.ribH = 0;
      if (u.otherChildren && u.otherChildren.length) {
        const items = u.otherChildren.map(ch => {
          const clean = ch.display.replace(/\s*\([^)]*\)/g, '').trim();
          const parts = clean.split(/\s+/);
          const firstName = parts.length >= 2 && !['Имя', 'не'].includes(parts[0]) ? parts[1] : parts[0];
          const yr = extractYear(ch.birth?.date);
          return yr ? `${firstName} ${yr}` : firstName;
        });
        const lineText = `Дети (${items.length}): ${items.join(' · ')}`;
        const maxChars = 46;
        let cur = '';
        for (const token of lineText.split(' · ')) {
          const sep = cur ? ' · ' : '';
          if ((cur + sep + token).length > maxChars && cur) {
            u.sibLines.push(cur);
            cur = token;
          } else {
            cur = cur + sep + token;
          }
        }
        if (cur) u.sibLines.push(cur);
        u.ribW = Math.max(u.w - 6, 300);
        u.ribH = u.sibLines.length * 10.5 + 8;
      }

      const roleExtra = showRoles ? 18 : 0;
      u.extraBottom = roleExtra + (u.ribH ? u.ribH + 6 : 0);
      u.boxW = Math.max(u.w, u.ribW);

      if (u.id === 'artem-rodionov') {
        u.x = TRUNK_X;
        u.y = 1755;
      } else if (u.id === 'vlad-yatmankin') {
        u.x = scope === 'full' ? 915 : 975;
        u.y = 1720;
      } else if (u.id === 'gleb-rodionov') {
        u.x = 1685;
        u.y = 1720;
      } else if (u.gen === -1) {
        u.x = TRUNK_X;
        u.y = 1435;
      } else {
        const r = RADII[String(u.gen)] || 1000;
        u.x = TRUNK_X + Math.cos(u.angle) * r * 1.13;
        u.y = CANOPY_CENTER_Y + Math.sin(u.angle) * r * 0.90;
      }
    }

    // Asymmetric pairwise relaxation using exact plaque + role + sibling ribbon bounds
    const canopyNodes = Array.from(units.values()).filter(u => u.gen <= -2);
    const padX = 22;
    const padY = 18;
    for (let iter = 0; iter < 260; iter++) {
      for (let i = 0; i < canopyNodes.length; i++) {
        for (let j = i + 1; j < canopyNodes.length; j++) {
          const a = canopyNodes[i];
          const b = canopyNodes[j];

          const aTop = a.y - a.h / 2 - padY / 2;
          const aBot = a.y + a.h / 2 + a.extraBottom + padY / 2;
          const bTop = b.y - b.h / 2 - padY / 2;
          const bBot = b.y + b.h / 2 + b.extraBottom + padY / 2;

          const minDx = (a.boxW + b.boxW) / 2 + padX;
          const dx = b.x - a.x;
          const overlapX = minDx - Math.abs(dx);
          const overlapY = Math.min(aBot, bBot) - Math.max(aTop, bTop);

          if (overlapX > 0 && overlapY > 0) {
            if (overlapX < overlapY) {
              const push = (dx >= 0 ? 1 : -1) * overlapX * 0.5;
              a.x -= push;
              b.x += push;
            } else {
              const aCenterY = (aTop + aBot) / 2;
              const bCenterY = (bTop + bBot) / 2;
              const push = (bCenterY >= aCenterY ? 1 : -1) * overlapY * 0.5;
              a.y -= push;
              b.y += push;
            }
          }
        }
      }
      for (const u of canopyNodes) {
        u.x = Math.max(u.boxW / 2 + 55, Math.min(W - u.boxW / 2 - 55, u.x));
        u.y = Math.max(u.h / 2 + 55, Math.min(1345 - u.h / 2 - u.extraBottom, u.y));
      }
    }

    // Collect remaining non-rejected persons from people.json (not yet rendered in plaques or sibling ribbons)
    const renderedInTree = new Set();
    for (const u of units.values()) {
      for (const m of u.members) renderedInTree.add(m.id);
      for (const ch of (u.otherChildren || [])) renderedInTree.add(ch.id);
    }

    const extraMaternal = [];
    const extraPaternal = [];
    for (const p of rawData.persons) {
      if (p.confidence === 'rejected' || renderedInTree.has(p.id)) continue;
      const t = `${p.display} ${p.role || ''} ${p.note || ''}`.toLowerCase();
      const isPaternal = ['маркел', 'землянц', 'родионов', 'бобрик', 'усинц', 'григоров', 'ткачёв', 'беляев'].some(k => t.includes(k));
      if (isPaternal) {
        if (scope === 'full') extraPaternal.push(p);
      } else {
        extraMaternal.push(p);
      }
    }

    return { rootUnits, units, edges, extraMaternal, extraPaternal };
  }

  // Ornate vintage plaque path with scalloped/notched corners like reference image
  function ornatePlaquePath(x, y, w, h) {
    const c = 11; // corner notch
    const ear = 5;
    return [
      `M ${x + c} ${y}`,
      `L ${x + w / 2 - 10} ${y}`,
      `L ${x + w / 2} ${y - ear}`,
      `L ${x + w / 2 + 10} ${y}`,
      `L ${x + w - c} ${y}`,
      `Q ${x + w - c} ${y + c}, ${x + w} ${y + c}`,
      `L ${x + w} ${y + h - c}`,
      `Q ${x + w - c} ${y + h - c}, ${x + w - c} ${y + h}`,
      `L ${x + w / 2 + 10} ${y + h}`,
      `L ${x + w / 2} ${y + h + ear}`,
      `L ${x + w / 2 - 10} ${y + h}`,
      `L ${x + c} ${y + h}`,
      `Q ${x + c} ${y + h - c}, ${x} ${y + h - c}`,
      `L ${x} ${y + c}`,
      `Q ${x + c} ${y + c}, ${x + c} ${y}`,
      'Z'
    ].join(' ');
  }

  function drawBraidedRope(group, x1, y1, x2, y2) {
    const dy = y2 - y1;
    const dx = x2 - x1;
    const cx1 = x1 + dx * 0.12;
    const cy1 = y1 + dy * 0.58;
    const cx2 = x2 - dx * 0.12;
    const cy2 = y2 - dy * 0.58;
    const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

    // Outer dark sepia rope border
    group.appendChild(svgEl('path', {
      d, fill: 'none', stroke: '#4a331f', 'stroke-width': 11, 'stroke-linecap': 'round'
    }));
    // Inner warm rope core
    group.appendChild(svgEl('path', {
      d, fill: 'none', stroke: '#d6ba8b', 'stroke-width': 7.2, 'stroke-linecap': 'round'
    }));
    // Braided twist marks
    group.appendChild(svgEl('path', {
      d, fill: 'none', stroke: '#6c4d2f', 'stroke-width': 6.5, 'stroke-dasharray': '3.5 7.5', 'stroke-linecap': 'round'
    }));
  }

  function renderPoster() {
    if (!rawData) return;
    const scope = els.scope.value;
    const titleText = (els.titleInput.value || 'ИСТОРИЯ НАШЕЙ СЕМЬИ').trim();
    const showSiblings = els.siblingsCheck.checked;
    const showRoles = els.rolesCheck.checked;
    const hideLivingDates = els.hideLivingDatesCheck.checked;

    const model = buildCoupleTree(scope, showSiblings, showRoles);
    const svg = els.svg;
    svg.innerHTML = '';

    const defs = svgEl('defs');
    const shadow = svgEl('filter', { id: 'plaque-shadow', x: '-10%', y: '-12%', width: '120%', height: '130%' });
    shadow.appendChild(svgEl('feDropShadow', { dx: 0, dy: 4, stdDeviation: 4, 'flood-color': '#2c1c0e', 'flood-opacity': '0.32' }));
    defs.appendChild(shadow);
    svg.appendChild(defs);

    // 1. Illustrated Oak Background
    svg.appendChild(svgEl('image', {
      href: bgDataUrl,
      x: 0, y: 0, width: W, height: H,
      preserveAspectRatio: 'xMidYMid slice'
    }));

    // 2. Braided Rope Connectors
    const ropeGroup = svgEl('g', { opacity: '0.95' });
    // Connect child unit slot to parent unit
    for (const edge of model.edges) {
      const fromX = edge.from.members.length === 2
        ? edge.from.x + (edge.slot === 0 ? -edge.from.w / 4 : edge.from.w / 4)
        : edge.from.x;
      const fromY = edge.from.y - edge.from.h / 2;
      let toX = edge.to.x;
      if (typeof edge.toSlot === 'number' && edge.to.members.length === 2) {
        toX = edge.to.x + (edge.toSlot === 0 ? -edge.to.w / 4 : edge.to.w / 4);
      }
      const toY = edge.to.y + edge.to.h / 2;
      drawBraidedRope(ropeGroup, fromX, fromY, toX, toY);
    }
    svg.appendChild(ropeGroup);

    // 3. Ornate Vintage Plaques
    const plaquesGroup = svgEl('g');
    for (const u of model.units.values()) {
      const x = u.x - u.w / 2;
      const y = u.y - u.h / 2;
      const g = svgEl('g', { filter: 'url(#plaque-shadow)' });

      // Plaque body
      g.appendChild(svgEl('path', {
        d: ornatePlaquePath(x, y, u.w, u.h),
        fill: '#fbf2de',
        stroke: '#4d3520',
        'stroke-width': 2.6
      }));

      // Inner hairline frame matching ornate notched corners
      g.appendChild(svgEl('path', {
        d: ornatePlaquePath(x + 5, y + 5, u.w - 10, u.h - 10),
        fill: 'none', stroke: '#b8986b', 'stroke-width': 0.9
      }));

      if (u.members.length === 2) {
        // Vertical center divider
        g.appendChild(svgEl('line', {
          x1: u.x, y1: y + 6, x2: u.x, y2: y + u.h - 6,
          stroke: '#7b5c3c', 'stroke-width': 1.4
        }));
      }

      u.members.forEach((m, idx) => {
        const slotW = u.members.length === 2 ? u.w / 2 : u.w;
        const cx = u.members.length === 2
          ? (idx === 0 ? u.x - slotW / 2 : u.x + slotW / 2)
          : u.x;

        const lines = shortDisplayName(m.display);
        const years = formatYears(m, hideLivingDates);
        const roleTxt = (m.role || '').toUpperCase();

        if (lines.length === 1) {
          g.appendChild(svgEl('text', {
            x: cx, y: u.y - 2, 'text-anchor': 'middle',
            fill: '#2b1d12', 'font-family': 'Cormorant Garamond, Georgia, serif',
            'font-size': 15.5, 'font-weight': 700
          }, lines[0]));
        } else {
          const l1Size = lines[0].length > 20 ? 12.5 : 14.5;
          const l2Size = lines[1].length > 20 ? 12.2 : 14.5;
          g.appendChild(svgEl('text', {
            x: cx, y: u.y - 9, 'text-anchor': 'middle',
            fill: '#2b1d12', 'font-family': 'Cormorant Garamond, Georgia, serif',
            'font-size': l1Size, 'font-weight': 700
          }, lines[0]));
          g.appendChild(svgEl('text', {
            x: cx, y: u.y + 7, 'text-anchor': 'middle',
            fill: '#2b1d12', 'font-family': 'Cormorant Garamond, Georgia, serif',
            'font-size': l2Size, 'font-weight': 700
          }, lines[1]));
        }

        if (years) {
          g.appendChild(svgEl('text', {
            x: cx, y: y + u.h - 10, 'text-anchor': 'middle',
            fill: '#6c5238', 'font-family': 'Inter, sans-serif',
            'font-size': 10.5, 'font-weight': 600
          }, years));
        }

        // Small role tag tab under plaque (never truncated)
        if (showRoles && roleTxt) {
          const shortRole = roleTxt
            .replace('ВЕРОЯТНЫЙ ОТЕЦ ДМИТРИЯ', 'ВЕРОЯТНЫЙ ОТЕЦ')
            .replace('ВЕРОЯТНАЯ БАБКА ВАЛЕНТИНЫ', 'ВЕРОЯТНАЯ БАБУШКА')
            .replace('ВЕРОЯТНЫЙ ДЕД ВАЛЕНТИНЫ', 'ВЕРОЯТНЫЙ ДЕД')
            .replace('ВЕРОЯТНАЯ МАТЬ ВИКТОРА', 'ВЕРОЯТНАЯ МАТЬ')
            .replace('ВЕРОЯТНЫЙ ОТЕЦ ВИКТОРА', 'ВЕРОЯТНЫЙ ОТЕЦ')
            .replace('ВЕРОЯТНАЯ МАТЬ ВАЛЕНТИНЫ', 'ВЕРОЯТНАЯ МАТЬ')
            .replace('ВЕРОЯТНЫЙ ОТЕЦ ВАЛЕНТИНЫ', 'ВЕРОЯТНЫЙ ОТЕЦ')
            .replace('ОТЕЦ НАТАЛЬИ ВАСИЛЬЕВНЫ', 'ОТЕЦ НАТАЛЬИ')
            .replace('МАТЬ НАТАЛЬИ ВАСИЛЬЕВНЫ', 'МАТЬ НАТАЛЬИ')
            .replace('ВЕРОЯТНЫЙ ОТЕЦ ГАВРИИЛА', 'ВЕРОЯТНЫЙ ОТЕЦ');
          const tabW = Math.min(slotW - 6, Math.max(54, shortRole.length * 5.6 + 16));
          const tabH = 16;
          const tx = cx - tabW / 2;
          const ty = y + u.h - 1;
          g.appendChild(svgEl('rect', {
            x: tx, y: ty, width: tabW, height: tabH, rx: 4,
            fill: '#f4e6c8', stroke: '#5c4026', 'stroke-width': 1.4
          }));
          g.appendChild(svgEl('text', {
            x: cx, y: ty + 11.5, 'text-anchor': 'middle',
            fill: '#4d3520', 'font-family': 'Inter, sans-serif',
            'font-size': shortRole.length > 22 ? 7.2 : 8.0, 'font-weight': 700, 'letter-spacing': '0.03em'
          }, shortRole));
        }
      });

      // Render sibling scroll below plaque (all children, zero truncation)
      if (u.sibLines && u.sibLines.length) {
        const rx = u.x - u.ribW / 2;
        const ry = y + u.h + (showRoles ? 17 : 5);

        g.appendChild(svgEl('rect', {
          x: rx, y: ry, width: u.ribW, height: u.ribH, rx: 5,
          fill: '#f5e9cf', stroke: '#8a6b48', 'stroke-width': 1
        }));
        u.sibLines.forEach((ln, lIdx) => {
          g.appendChild(svgEl('text', {
            x: u.x, y: ry + 11.5 + lIdx * 10.5, 'text-anchor': 'middle',
            fill: '#4d3520', 'font-family': 'Inter, sans-serif',
            'font-size': 8.0, 'font-weight': 500
          }, ln));
        });
      }

      plaquesGroup.appendChild(g);
    }
    svg.appendChild(plaquesGroup);

    // 4. Central Roots Title Banner ("ИСТОРИЯ НАШЕЙ СЕМЬИ")
    const bw = 560;
    const bh = 84;
    const bx = TRUNK_X - bw / 2;
    const by = BANNER_Y - bh / 2;
    const banner = svgEl('g', { filter: 'url(#plaque-shadow)' });
    banner.appendChild(svgEl('path', {
      d: ornatePlaquePath(bx, by, bw, bh),
      fill: '#fbf2de', stroke: '#4a321d', 'stroke-width': 3.2
    }));
    banner.appendChild(svgEl('path', {
      d: ornatePlaquePath(bx + 7, by + 6, bw - 14, bh - 12),
      fill: 'none', stroke: '#b8986b', 'stroke-width': 1.2
    }));
    banner.appendChild(svgEl('text', {
      x: TRUNK_X, y: by + 44, 'text-anchor': 'middle',
      fill: '#2b1d12', 'font-family': 'Cormorant Garamond, Georgia, serif',
      'font-size': 33, 'font-weight': 700, 'letter-spacing': '0.08em'
    }, titleText));

    const sub = scope === 'maternal'
      ? 'Потаповы · Кузнецовы · Чеботаревы · Макаровы'
      : 'Потаповы · Кузнецовы · Макаровы · Маркеловы · Землянцевы';
    banner.appendChild(svgEl('text', {
      x: TRUNK_X, y: by + 67, 'text-anchor': 'middle',
      fill: '#6c5238', 'font-family': 'Cormorant Garamond, Georgia, serif',
      'font-style': 'italic', 'font-size': 16.5
    }, sub));
    svg.appendChild(banner);

    // 5. Flanking Bottom-Left & Bottom-Right Collateral Family Plaques (so 100% of archive is on poster)
    const drawExtraPlaque = (title, list, centerX, centerY, pw, ph) => {
      if (!list || !list.length) return;
      const x = centerX - pw / 2;
      const y = centerY - ph / 2;
      const pg = svgEl('g', { filter: 'url(#plaque-shadow)' });
      pg.appendChild(svgEl('path', {
        d: ornatePlaquePath(x, y, pw, ph),
        fill: '#fbf2de', stroke: '#4d3520', 'stroke-width': 2.2
      }));
      pg.appendChild(svgEl('rect', {
        x: x + 6, y: y + 5, width: pw - 12, height: ph - 10, rx: 5,
        fill: 'none', stroke: '#b8986b', 'stroke-width': 0.9
      }));
      pg.appendChild(svgEl('text', {
        x: centerX, y: y + 20, 'text-anchor': 'middle',
        fill: '#2b1d12', 'font-family': 'Cormorant Garamond, Georgia, serif',
        'font-size': 14, 'font-weight': 700, 'letter-spacing': '0.04em'
      }, `${title} (${list.length})`));

      const names = list.map(p => {
        const clean = p.display.replace(/\s*\([^)]*\)/g, '').trim();
        const yr = p.birth?.date ? ` ${p.birth.date.slice(0, 4)}` : '';
        return `${clean}${yr}`;
      });
      const fullStr = names.join(' · ');
      const maxCharsPerLine = Math.floor((pw - 32) / 4.6);
      const lines = [];
      let cur = '';
      for (const item of names) {
        const sep = cur ? ' · ' : '';
        if ((cur + sep + item).length > maxCharsPerLine && cur) {
          lines.push(cur);
          cur = item;
        } else {
          cur = cur + sep + item;
        }
      }
      if (cur) lines.push(cur);

      const maxLines = Math.floor((ph - 34) / 11.5);
      lines.slice(0, maxLines).forEach((ln, idx) => {
        pg.appendChild(svgEl('text', {
          x: centerX, y: y + 36 + idx * 11.5, 'text-anchor': 'middle',
          fill: '#4d3520', 'font-family': 'Inter, sans-serif',
          'font-size': 8.2, 'font-weight': 500
        }, ln));
      });
      svg.appendChild(pg);
    };

    // Restore clean bottom-left & bottom-right spacing (no giant text dumps)
    if (showSiblings && (model.extraMaternal.length || model.extraPaternal.length)) {
      drawExtraPlaque('ПРОЧИЕ ЗАПИСИ', [...model.extraMaternal, ...model.extraPaternal], 325, 1650, 420, 90);
    }
  }

  function exportSvg() {
    const serializer = new XMLSerializer();
    const svgStr = '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(els.svg);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `istoriya-semi-${els.scope.value}.svg`);
  }

  function exportPng() {
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(els.svg);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = W * 2; // 4800 x 3600 (print ready)
      canvas.height = H * 2;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(pngBlob => {
        if (pngBlob) triggerDownload(pngBlob, `istoriya-semi-${els.scope.value}-4k.png`);
      }, 'image/png');
    };
    img.src = url;
  }

  function triggerDownload(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  async function init() {
    rawData = await loadData();
    await preloadBgDataUrl();
    renderPoster();
    els.scope.addEventListener('change', renderPoster);
    els.titleInput.addEventListener('input', renderPoster);
    els.siblingsCheck.addEventListener('change', renderPoster);
    els.rolesCheck.addEventListener('change', renderPoster);
    els.hideLivingDatesCheck.addEventListener('change', renderPoster);
    els.btnSvg.addEventListener('click', exportSvg);
    els.btnPng.addEventListener('click', exportPng);
    els.btnPrint.addEventListener('click', () => window.print());
  }

  init().catch(console.error);
})();
