import { DATA, MONTHS_FULL, MONTHS_SHORT, type AccountRow } from './vetlife-data';

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const fmt = (val: number, dec = 0): string =>
  new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec
  }).format(val);

const fmtBRL = (val: number, dec = 2): string => {
  const sign = val < -0.004 ? '−' : '';
  return `${sign}R$ ${fmt(Math.abs(val), dec)}`;
};

const fmtBRLSigned = (val: number, dec = 2): string => {
  const sign = val > 0.004 ? '+' : val < -0.004 ? '−' : '';
  return `${sign}R$ ${fmt(Math.abs(val), dec)}`;
};

const fmtK = (val: number, dec = 1, signed = false): string => {
  const k = val / 1000;
  const sign = val < -0.004 ? '−' : (signed && val > 0.004 ? '+' : '');
  return `${sign}R$ ${fmt(Math.abs(k), dec)}k`;
};

function scaleLinear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0 || 1;
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0);
}

type ChildNodeLike = Node | string | null | undefined;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | null | undefined> = {},
  children: ChildNodeLike | ChildNodeLike[] = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') node.textContent = String(v);
    else if (k === 'html') node.innerHTML = String(v);
    else if (k === 'class') node.className = String(v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  const arr = Array.isArray(children) ? children : [children];
  for (const child of arr) {
    if (child !== null && child !== undefined) {
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | null | undefined> = {},
  children: (SVGElement | null | undefined) | (SVGElement | null | undefined)[] = []
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (k === 'text') node.textContent = String(v);
    else node.setAttribute(k, String(v));
  }
  const arr = Array.isArray(children) ? children : [children];
  for (const child of arr) {
    if (child !== null && child !== undefined) {
      node.appendChild(child);
    }
  }
  return node;
}

interface FigureCaptionOpts {
  fig: string;
  caption: string;
  source?: string;
  cols: { label: string; num?: boolean }[];
  rows?: string[][];
  getRows?: () => string[][];
}

function renderFigureCaption(targetId: string, opts: FigureCaptionOpts) {
  const host = document.getElementById(targetId);
  if (!host) return { refreshTable: () => {} };
  const tblId = `${targetId}-tbl`;
  const btn = el('button', {
    type: 'button',
    class: 'fig-table-btn',
    'aria-expanded': 'false',
    'aria-controls': tblId,
    text: 'Ver tabela de dados ↓'
  });
  const wrap = el('div', { class: 'fig-table-wrap', id: tblId, hidden: true });

  function buildTable() {
    wrap.innerHTML = '';
    const rows = typeof opts.getRows === 'function' ? opts.getRows() : (opts.rows || []);
    const thead = el('thead', {}, el('tr', {}, opts.cols.map(c =>
      el('th', { class: c.num ? 'is-num' : '', scope: 'col', text: c.label })
    )));
    const tbody = el('tbody', {}, rows.map(r =>
      el('tr', {}, r.map((cell, idx) =>
        el('td', { class: opts.cols[idx] && opts.cols[idx].num ? 'is-num' : '', text: String(cell) })
      ))
    ));
    wrap.appendChild(el('table', { class: 'data-table' }, [thead, tbody]));
  }

  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    if (!open) buildTable();
    btn.setAttribute('aria-expanded', String(!open));
    btn.textContent = open ? 'Ver tabela de dados ↓' : 'Ocultar tabela ↑';
    wrap.hidden = open;
  });

  const cap = el('div', { class: 'fig-caption' }, [
    el('div', { class: 'fig-meta' }, [
      el('span', { class: 'micro-upper', text: opts.fig }),
      el('span', { class: 'fig-text', text: opts.caption }),
      el('span', { class: 'mono-meta', text: opts.source || 'Fonte: Lançamentos financeiros SimplesVet · Vet Life Centro Veterinário (Jan–Nov/2026)' })
    ]),
    btn
  ]);
  host.innerHTML = '';
  host.appendChild(cap);
  host.appendChild(wrap);
  return {
    refreshTable: () => {
      if (btn.getAttribute('aria-expanded') === 'true') buildTable();
    }
  };
}

interface TooltipData {
  cat: string;
  val: string;
  sub: string;
}

interface TooltipController {
  show: (owner: Element | null, data: TooltipData, pointerEvent?: PointerEvent | MouseEvent) => void;
  hide: () => void;
}

let tooltipController: TooltipController;

function initTooltip(): TooltipController {
  const tt = document.getElementById('tt')!;
  const ttCat = document.getElementById('ttCat')!;
  const ttVal = document.getElementById('ttVal')!;
  const ttSub = document.getElementById('ttSub')!;
  const live = document.getElementById('liveRegion')!;
  let activeOwner: Element | null = null;

  function clampPosition(x: number, y: number) {
    const pad = 12;
    const rect = tt.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - pad;
    const maxY = window.innerHeight - rect.height - pad;
    return {
      x: Math.max(pad, Math.min(x, maxX)),
      y: Math.max(48, Math.min(y, maxY))
    };
  }

  function show(owner: Element | null, data: TooltipData, pointerEvent?: PointerEvent | MouseEvent) {
    if (activeOwner && activeOwner !== owner) {
      activeOwner.removeAttribute('aria-describedby');
    }
    activeOwner = owner;
    ttCat.textContent = data.cat || '';
    ttVal.textContent = data.val || '';
    ttSub.textContent = data.sub || '';
    tt.hidden = false;
    tt.classList.add('is-visible');
    if (owner) owner.setAttribute('aria-describedby', 'tt');
    live.textContent = [data.cat, data.val, data.sub].filter(Boolean).join('. ');

    let x: number;
    let y: number;
    if (pointerEvent && typeof pointerEvent.clientX === 'number') {
      x = pointerEvent.clientX + 16;
      y = pointerEvent.clientY + 16;
      const rect = tt.getBoundingClientRect();
      if (x + rect.width > window.innerWidth - 12) {
        x = pointerEvent.clientX - rect.width - 16;
      }
      if (y + rect.height > window.innerHeight - 12) {
        y = pointerEvent.clientY - rect.height - 16;
      }
    } else if (owner) {
      const or = owner.getBoundingClientRect();
      const tr = tt.getBoundingClientRect();
      x = or.left + or.width / 2 - tr.width / 2;
      y = or.top - tr.height - 10;
      if (y < 48) y = or.bottom + 10;
    } else {
      x = 16;
      y = 56;
    }
    const pos = clampPosition(x, y);
    tt.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
  }

  function hide() {
    if (activeOwner) {
      activeOwner.removeAttribute('aria-describedby');
      activeOwner = null;
    }
    tt.classList.remove('is-visible');
    tt.hidden = true;
  }

  window.addEventListener('scroll', hide, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as Node | null;
    if (activeOwner && target && !activeOwner.contains(target) && !tt.contains(target)) {
      hide();
    }
  });

  return { show, hide };
}

function countUp(node: Element) {
  const target = parseFloat(node.getAttribute('data-countup') || '');
  const decimals = parseInt(node.getAttribute('data-decimals') || '0', 10);
  if (Number.isNaN(target)) return;
  if (REDUCED_MOTION) {
    node.textContent = fmt(target, decimals);
    return;
  }
  const dur = 1100;
  const start = performance.now();
  function tick(now: number) {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = fmt(target * eased, decimals);
    if (t < 1) requestAnimationFrame(tick);
    else node.textContent = fmt(target, decimals);
  }
  requestAnimationFrame(tick);
}

/* Pager & Scroll Tracking */
function initPager() {
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.pager-link'));
  const circle = document.getElementById('pagerCircle');
  const folioL = document.getElementById('bandFolioLeft')!;
  const folioR = document.getElementById('bandFolioRight')!;
  const bandTitle = document.getElementById('bandTitle')!;
  const mobileNum = document.getElementById('pagerMobileNum')!;
  const toggleBtn = document.getElementById('pagerToggle')!;
  const dropdown = document.getElementById('pagerMenu')!;
  const dropdownList = document.getElementById('pagerDropdownList')!;
  const prevBtn = document.getElementById('pagerPrev')!;
  const nextBtn = document.getElementById('pagerNext')!;
  const sections = DATA.sections.map(s => document.getElementById(s.id)!);
  let activeIdx = 0;

  DATA.sections.forEach((s, idx) => {
    const a = el('a', { href: `#${s.id}`, 'data-msec': idx }, [
      el('span', { class: 'num', text: s.num }),
      el('span', { text: s.short })
    ]);
    a.addEventListener('click', (e) => {
      e.preventDefault();
      closeDropdown();
      jumpTo(idx);
    });
    dropdownList.appendChild(el('li', {}, a));
  });

  function updateCircle(idx: number) {
    const target = links[idx];
    if (!target || !circle) return;
    const x = idx * 24 + 2;
    circle.style.transform = `translate3d(${x}px, 0, 0)`;
  }

  function setActive(idx: number, updateHash = true) {
    if (idx < 0 || idx >= DATA.sections.length) return;
    const changed = idx !== activeIdx;
    activeIdx = idx;
    const sec = DATA.sections[idx];
    links.forEach((a, i) => {
      if (i === idx) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    dropdownList.querySelectorAll('a').forEach((a, i) => {
      if (i === idx) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    updateCircle(idx);
    folioL.textContent = sec.folioL;
    folioR.textContent = sec.folioR;
    mobileNum.textContent = sec.num;
    if (changed) {
      if (REDUCED_MOTION) {
        bandTitle.textContent = sec.short;
      } else {
        bandTitle.classList.add('is-fading');
        window.setTimeout(() => {
          bandTitle.textContent = sec.short;
          bandTitle.classList.remove('is-fading');
        }, 90);
      }
    }
    if (updateHash && window.location.hash !== `#${sec.id}`) {
      try {
        history.replaceState(null, '', `#${sec.id}`);
      } catch (_) {}
    }
  }

  function jumpTo(idx: number) {
    if (idx < 0 || idx >= sections.length) return;
    const secEl = sections[idx];
    const heading = secEl.querySelector<HTMLElement>('h1, h2');
    secEl.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'start' });
    if (heading) {
      window.setTimeout(() => {
        heading.focus({ preventScroll: true });
      }, REDUCED_MOTION ? 0 : 350);
    }
  }

  function openDropdown() {
    dropdown.hidden = false;
    toggleBtn.setAttribute('aria-expanded', 'true');
  }
  function closeDropdown(returnFocus = false) {
    if (dropdown.hidden) return;
    dropdown.hidden = true;
    toggleBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) toggleBtn.focus();
  }

  links.forEach((a, idx) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      jumpTo(idx);
    });
  });

  toggleBtn.addEventListener('click', () => {
    const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
    if (expanded) closeDropdown();
    else openDropdown();
  });
  prevBtn.addEventListener('click', () => jumpTo(Math.max(0, activeIdx - 1)));
  nextBtn.addEventListener('click', () => jumpTo(Math.min(sections.length - 1, activeIdx + 1)));

  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.getAttribute('data-sec-index') || '', 10);
        if (!Number.isNaN(idx)) setActive(idx, true);
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
  sections.forEach(s => io.observe(s));

  setActive(0, false);

  return {
    getActive: () => activeIdx,
    jumpTo,
    closeDropdown,
    isDropdownOpen: () => !dropdown.hidden
  };
}

/* §01 Hero Matrix Unit Chart (430 squares = R$ 1.076.119,11; 1 square = R$ 2.500) */
function renderMatrix() {
  const host = document.getElementById('chart01')!;
  let mode: 'all' | 'destino' | 'origem' | 'trimestre' = 'destino';
  let highlightBlock: string | null = null;
  const total = DATA.heroMatrix.total;

  const svgEl = svg('svg', {
    class: 'matrix-svg',
    role: 'group',
    'aria-labelledby': 'matrixTitle matrixDesc'
  });
  svgEl.appendChild(svg('title', { id: 'matrixTitle', text: 'Matriz unitária do fluxo total de R$ 1,076 milhão (430 blocos de R$ 2,5 mil)' }));
  svgEl.appendChild(svg('desc', { id: 'matrixDesc', text: 'Cada quadrado representa R$ 2.500 das entradas totais de 2026 da Vet Life, agrupáveis por destino no DRE, origem ou trimestre.' }));

  const labelsLayer = svg('g', { class: 'matrix-labels' });
  const squaresLayer = svg('g', { class: 'matrix-squares' });
  const hitLayer = svg('g', { class: 'matrix-hits' });
  svgEl.appendChild(labelsLayer);
  svgEl.appendChild(squaresLayer);
  svgEl.appendChild(hitLayer);
  host.innerHTML = '';
  host.appendChild(svgEl);

  const rects: SVGRectElement[] = [];
  for (let i = 0; i < total; i++) {
    const r = svg('rect', { class: 'matrix-sq', width: 8, height: 8, 'aria-hidden': 'true' });
    squaresLayer.appendChild(r);
    rects.push(r);
  }

  const capApi = renderFigureCaption('cap01', {
    fig: 'FIG. 01',
    caption: 'Matriz unitária de 430 blocos (1 quadrado = R$ 2.500 das entradas totais de R$ 1.076.119,11); alterne o agrupamento acima.',
    cols: [
      { label: 'Grupo', num: false },
      { label: 'Valor acumulado', num: true },
      { label: 'Participação', num: true },
      { label: 'Blocos (R$ 2,5k)', num: true }
    ],
    getRows: () => {
      if (mode === 'all') {
        return [['Entradas totais (Vendas + Não operacional)', fmtBRL(DATA.totalEntradas), '100,0 %', String(total)]];
      }
      return DATA.heroMatrix[mode].map(g => [
        g.name,
        fmtBRL(g.amount),
        `${fmt((g.amount / DATA.totalEntradas) * 100, 1)} %`,
        String(g.count)
      ]);
    }
  });

  function layout() {
    const w = Math.max(260, host.clientWidth || 500);
    const gap = w < 440 ? 3 : 4;
    const allCols = w >= 520 ? 34 : w >= 380 ? 28 : 24;
    const sq = (w - (allCols - 1) * gap) / allCols;
    const step = sq + gap;

    labelsLayer.innerHTML = '';
    hitLayer.innerHTML = '';

    if (mode === 'all') {
      const cols = allCols;
      const rows = Math.ceil(total / cols);
      const h = rows * step - gap;
      svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
      const maxDiag = cols + rows - 2 || 1;
      for (let i = 0; i < total; i++) {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const node = rects[i];
        node.setAttribute('width', sq.toFixed(2));
        node.setAttribute('height', sq.toFixed(2));
        node.setAttribute('fill', 'var(--ink-3)');
        node.style.transform = `translate3d(${(c * step).toFixed(2)}px, ${(r * step).toFixed(2)}px, 0)`;
        node.style.transitionDelay = REDUCED_MOTION ? '0ms' : `${Math.round(((c + r) / maxDiag) * 900)}ms`;
      }
      const hit = svg('rect', {
        x: 0, y: 0, width: w, height: h,
        fill: 'transparent', tabindex: 0, role: 'img',
        class: 'matrix-group-hit',
        'aria-label': `Entradas totais 2026: ${fmtBRL(DATA.totalEntradas)}, 430 blocos de R$ 2.500`
      });
      const info = { cat: 'Entradas totais (Jan–Nov/26)', val: fmtBRL(DATA.totalEntradas), sub: 'Vendas R$ 939,2k + Não operacional R$ 136,9k (430 blocos)' };
      hit.addEventListener('pointerenter', (e) => tooltipController.show(hit, info, e));
      hit.addEventListener('pointermove', (e) => tooltipController.show(hit, info, e));
      hit.addEventListener('pointerleave', tooltipController.hide);
      hit.addEventListener('focus', () => tooltipController.show(hit, info));
      hit.addEventListener('blur', tooltipController.hide);
      hitLayer.appendChild(hit);
      return;
    }

    const groups = DATA.heroMatrix[mode];
    const twoCol = w >= 520;
    const colGap = 24;
    const blockW = twoCol ? (w - colGap) / 2 : w;
    const blockCols = Math.max(10, Math.floor((blockW + gap) / step));
    const bSq = (blockW - (blockCols - 1) * gap) / blockCols;
    const bStep = bSq + gap;

    let idxCursor = 0;
    let rowY = 0;
    const rowStride = twoCol ? 2 : 1;

    for (let rowIdx = 0; rowIdx < groups.length; rowIdx += rowStride) {
      const rowGroups = groups.slice(rowIdx, rowIdx + rowStride);
      let maxRowH = 0;

      rowGroups.forEach((grp, colPos) => {
        const gIdx = rowIdx + colPos;
        const color = DATA.palette[gIdx % DATA.palette.length];
        const baseX = twoCol ? colPos * (blockW + colGap) : 0;
        const share = fmt((grp.amount / DATA.totalEntradas) * 100, 1);

        const lbl = svg('text', {
          x: baseX,
          y: rowY + 13,
          class: 'svg-label',
          style: 'font-size:12px;',
          text: `${grp.name} · ${fmtK(grp.amount, 1)} (${share}%)`
        });
        labelsLayer.appendChild(lbl);

        const gridTop = rowY + 22;
        const rows = Math.ceil(grp.count / blockCols);
        const blockH = rows * bStep - gap;
        if (blockH > maxRowH) maxRowH = blockH;
        const isDim = highlightBlock && mode === 'destino' && highlightBlock !== grp.name;

        for (let j = 0; j < grp.count; j++) {
          const node = rects[idxCursor + j];
          if (!node) continue;
          const c = j % blockCols;
          const r = Math.floor(j / blockCols);
          node.setAttribute('width', bSq.toFixed(2));
          node.setAttribute('height', bSq.toFixed(2));
          node.setAttribute('fill', isDim ? 'var(--neutral-data)' : color);
          node.style.transform = `translate3d(${(baseX + c * bStep).toFixed(2)}px, ${(gridTop + r * bStep).toFixed(2)}px, 0)`;
          const delay = REDUCED_MOTION ? 0 : Math.min(600, Math.round(((idxCursor + j) / total) * 540));
          node.style.transitionDelay = `${delay}ms`;
        }

        const hit = svg('rect', {
          x: baseX,
          y: gridTop,
          width: blockW,
          height: blockH,
          fill: 'transparent',
          tabindex: 0,
          role: 'img',
          class: 'matrix-group-hit',
          'aria-label': `${grp.name}: ${fmtBRL(grp.amount)}, ${share}% das entradas totais`
        });
        const modeLabel = mode === 'destino' ? 'Destino no DRE' : mode === 'origem' ? 'Origem das entradas' : 'Trimestre 2026';
        const info = {
          cat: `${modeLabel} · ${grp.name}`,
          val: fmtBRL(grp.amount),
          sub: `${share}% do total (${grp.count} blocos de R$ 2,5 mil)`
        };
        hit.addEventListener('pointerenter', (e) => tooltipController.show(hit, info, e));
        hit.addEventListener('pointermove', (e) => tooltipController.show(hit, info, e));
        hit.addEventListener('pointerleave', tooltipController.hide);
        hit.addEventListener('focus', () => tooltipController.show(hit, info));
        hit.addEventListener('blur', tooltipController.hide);
        hitLayer.appendChild(hit);

        idxCursor += grp.count;
      });

      rowY += 22 + maxRowH + 22;
    }

    svgEl.setAttribute('viewBox', `0 0 ${w} ${Math.max(100, rowY - 14)}`);
  }

  document.querySelectorAll<HTMLButtonElement>('[data-matrix-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      mode = btn.getAttribute('data-matrix-mode') as typeof mode;
      document.querySelectorAll('[data-matrix-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      layout();
      capApi.refreshTable();
    });
  });

  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(host);
  layout();

  return {
    reveal: () => svgEl.classList.add('is-revealed'),
    highlightBlock: (blk: string | null) => {
      highlightBlock = blk;
      if (mode === 'destino') layout();
    }
  };
}

/* §02A 100% Stacked Bar — Despesas Operacionais (R$ 498.621,28) */
function renderStackBar() {
  const host = document.getElementById('chart02a')!;
  const items = DATA.despOpBreakdown;
  const svgEl = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'stackTitle stackDesc'
  });
  svgEl.appendChild(svg('title', { id: 'stackTitle', text: 'Composição das despesas operacionais (R$ 498,6 mil)' }));
  svgEl.appendChild(svg('desc', { id: 'stackDesc', text: 'Barra 100% empilhada: Administrativas 56,8%, Pessoal 20,6%, Utilidades 10,0%, Terceirizados 7,9%, Tributos e Financeiras 4,7%.' }));
  const gBars = svg('g');
  svgEl.appendChild(gBars);
  const legendDiv = el('div', { class: 'hm-ramp', style: 'margin-top:var(--s-3);', hidden: true });
  host.innerHTML = '';
  host.appendChild(svgEl);
  host.appendChild(legendDiv);

  renderFigureCaption('cap02a', {
    fig: 'FIG. 02A',
    caption: 'Composição das despesas operacionais (R$ 498.621,28 acumulados de Jan a Nov/2026) por centro de custo.',
    cols: [
      { label: 'Centro de despesa', num: false },
      { label: 'Total (R$)', num: true },
      { label: 'Média mensal', num: true },
      { label: 'Participação', num: true }
    ],
    rows: items.map(i => [i.name, fmtBRL(i.amount), fmtBRL(i.amount / 11), `${fmt(i.value, 1)} %`])
  });

  let revealed = REDUCED_MOTION;

  function layout() {
    const w = Math.max(260, host.clientWidth || 500);
    const compact = w < 440;
    const h = compact ? 48 : 118;
    const barTop = compact ? 0 : 58;
    const barH = 48;
    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    gBars.innerHTML = '';

    const innerG = svg('g', {
      style: `transform-origin:0 ${barTop + barH / 2}px;transform:scaleX(${revealed ? 1 : 0});transition:transform var(--d-3) var(--ease-out);`
    });

    let x = 0;
    items.forEach((seg, idx) => {
      const segW = (seg.value / 100) * w;
      const r = svg('rect', {
        x, y: barTop, width: segW, height: barH,
        fill: seg.color, tabindex: 0, role: 'img',
        'aria-label': `${seg.name}: ${fmt(seg.value, 1)}% (${fmtBRL(seg.amount)})`,
        style: 'cursor:pointer;'
      });
      const info = {
        cat: `Despesas operacionais · ${seg.name}`,
        val: fmtBRL(seg.amount),
        sub: `${fmt(seg.value, 1)}% do total · Média ${fmtBRL(seg.amount / 11)}/mês`
      };
      r.addEventListener('pointerenter', (e) => tooltipController.show(r, info, e));
      r.addEventListener('pointermove', (e) => tooltipController.show(r, info, e));
      r.addEventListener('pointerleave', tooltipController.hide);
      r.addEventListener('focus', () => tooltipController.show(r, info));
      r.addEventListener('blur', tooltipController.hide);
      innerG.appendChild(r);

      if (segW >= (compact ? 34 : 50)) {
        const tIn = svg('text', {
          x: x + (compact ? 5 : 8), y: barTop + 30,
          style: `fill:${seg.text};font-size:${compact ? 11 : 13}px;font-weight:500;pointer-events:none;`,
          text: `${fmt(seg.value, 1)}%`
        });
        innerG.appendChild(tIn);
      }

      if (!compact) {
        const cx = x + segW / 2;
        const stagger = idx === 4 ? 12 : idx === 3 ? 28 : idx === 2 ? 42 : 26;
        const anchor = idx >= 3 ? 'end' : idx === 0 ? 'start' : 'middle';
        const lx = idx === 0 ? x : idx >= 3 ? Math.min(w, x + segW) : cx;
        innerG.appendChild(svg('line', {
          x1: cx, y1: barTop, x2: cx, y2: stagger + 4,
          stroke: 'var(--ink-3)', 'stroke-width': 1
        }));
        innerG.appendChild(svg('text', {
          x: lx, y: stagger,
          'text-anchor': anchor,
          class: 'svg-micro',
          text: segW >= 50 ? seg.name : `${seg.name} ${fmt(seg.value, 1)}%`
        }));
      }

      x += segW;
    });

    gBars.appendChild(innerG);

    if (compact) {
      legendDiv.hidden = false;
      legendDiv.innerHTML = '';
      items.forEach(seg => {
        legendDiv.appendChild(el('span', { class: 'hm-ramp-item' }, [
          el('span', { class: 'hm-ramp-box', style: `background:${seg.color};width:10px;height:10px;` }),
          document.createTextNode(`${seg.name} ${fmt(seg.value, 1)}%`)
        ]));
      });
    } else {
      legendDiv.hidden = true;
      legendDiv.innerHTML = '';
    }
  }

  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(host);
  layout();

  return {
    reveal: () => {
      revealed = true;
      const g = gBars.firstChild as SVGGElement | null;
      if (g) g.style.transform = 'scaleX(1)';
    }
  };
}

/* §02B Sortable DRE Blocks Table (cross-highlights Chart 01) */
function renderDreTable(onRowHover: (block: string | null) => void) {
  const host = document.getElementById('chart02b')!;
  type DreSortCol = 'block' | 'total' | 'share' | 'monthlyAvg';
  let sortCol: DreSortCol = 'total';
  let sortDir: 'asc' | 'desc' = 'desc';

  const cols: { key: DreSortCol; label: string; num: boolean }[] = [
    { key: 'block', label: 'Destino das entradas', num: false },
    { key: 'total', label: 'Acumulado (R$)', num: true },
    { key: 'share', label: '% das entradas', num: true },
    { key: 'monthlyAvg', label: 'Média mensal', num: true }
  ];

  function draw() {
    const sorted = [...DATA.dreBlocks].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      const cmp = typeof av === 'string' && typeof bv === 'string'
        ? av.localeCompare(bv, 'pt-BR')
        : (av as number) - (bv as number);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    const thead = el('thead', {}, el('tr', {}, cols.map(c => {
      const isSorted = sortCol === c.key;
      const ariaSort = isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      const btn = el('button', {
        type: 'button',
        class: 'sort-btn',
        html: `${c.label} <span aria-hidden="true">${isSorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}</span>`
      });
      btn.addEventListener('click', () => {
        if (sortCol === c.key) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
        else { sortCol = c.key; sortDir = c.key === 'block' ? 'asc' : 'desc'; }
        draw();
      });
      return el('th', { class: c.num ? 'is-num' : '', scope: 'col', 'aria-sort': ariaSort }, btn);
    })));

    const tbody = el('tbody', {}, sorted.map(r => {
      const tr = el('tr', { tabindex: 0 }, [
        el('td', { text: r.block }),
        el('td', { class: 'is-num', text: fmtBRL(r.total) }),
        el('td', { class: 'is-num' }, el('span', { class: 'inline-bar-cell' }, [
          el('span', { class: 'inline-bar-track', 'aria-hidden': 'true' },
            el('span', { class: 'inline-bar-fill', style: `width:${Math.min(100, (r.share / 50) * 100)}%` })
          ),
          el('span', { text: `${fmt(r.share, 1)} %` })
        ])),
        el('td', { class: 'is-num', text: fmtBRL(r.monthlyAvg) })
      ]);
      tr.addEventListener('pointerenter', () => onRowHover(r.block));
      tr.addEventListener('pointerleave', () => onRowHover(null));
      tr.addEventListener('focus', () => onRowHover(r.block));
      tr.addEventListener('blur', () => onRowHover(null));
      return tr;
    }));

    const tfoot = el('tfoot', {}, el('tr', {}, [
      el('td', { text: 'Entradas totais (Vendas + Não op.)' }),
      el('td', { class: 'is-num', text: fmtBRL(DATA.totalEntradas) }),
      el('td', { class: 'is-num', text: '100,0 %' }),
      el('td', { class: 'is-num', text: fmtBRL(DATA.totalEntradas / 11) })
    ]));

    host.innerHTML = '';
    host.appendChild(el('div', { class: 'table-scroll' }, el('table', { class: 'data-table' }, [thead, tbody, tfoot])));
  }

  draw();
  const fig = el('div', { class: 'fig-caption' }, el('div', { class: 'fig-meta' }, [
    el('span', { class: 'micro-upper', text: 'FIG. 02B' }),
    el('span', { class: 'fig-text', text: 'Distribuição dos R$ 1.076.119,11 de entradas totais; passe o cursor sobre uma linha para destacar na Seção 01.' }),
    el('span', { class: 'mono-meta', text: 'Fonte: Lançamentos financeiros SimplesVet · Vet Life (Jan–Nov/2026)' })
  ]));
  const capHost = document.getElementById('cap02b')!;
  capHost.innerHTML = '';
  capHost.appendChild(fig);
}

/* §03 Dumbbell Chart — Média mensal 1º Semestre (Jan–Jun) vs 2º Semestre (Jul–Nov) */
function renderDumbbell() {
  const host = document.getElementById('chart03')!;
  let sortBy: 's2' | 'delta' | 's1' = 's2';
  let revealed = REDUCED_MOTION;

  const svgEl = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'dumbTitle dumbDesc'
  });
  svgEl.appendChild(svg('title', { id: 'dumbTitle', text: 'Comparativo de médias mensais: 1º Semestre vs 2º Semestre de 2026' }));
  svgEl.appendChild(svg('desc', { id: 'dumbDesc', text: 'Gráfico dumbbell animado comparando médias mensais (R$ mil) entre Jan–Jun e Jul–Nov em 8 grandes linhas do DRE.' }));
  const gridG = svg('g');
  const rowsG = svg('g');
  svgEl.appendChild(gridG);
  svgEl.appendChild(rowsG);
  host.innerHTML = '';
  host.appendChild(svgEl);

  function getSorted() {
    return [...DATA.semesterShift].sort((a, b) => {
      if (sortBy === 's2') return b.s2 - a.s2;
      if (sortBy === 's1') return b.s1 - a.s1;
      return Math.abs(b.s2 - b.s1) - Math.abs(a.s2 - a.s1);
    });
  }

  const capApi = renderFigureCaption('cap03', {
    fig: 'FIG. 03',
    caption: 'Comparação das médias mensais (R$ mil/mês) entre o 1º semestre (Jan–Jun) e o 2º semestre (Jul–Nov/2026).',
    cols: [
      { label: 'Linha financeira', num: false },
      { label: 'Média 1º Sem.', num: true },
      { label: 'Média 2º Sem.', num: true },
      { label: 'Variação', num: true }
    ],
    getRows: () => getSorted().map(d => {
      const diff = +(d.s2 - d.s1).toFixed(1);
      const pct = d.s1 > 0 ? ((d.s2 - d.s1) / d.s1) * 100 : 0;
      return [
        d.item,
        `R$ ${fmt(d.s1, 1)}k`,
        `R$ ${fmt(d.s2, 1)}k`,
        `${diff >= 0 ? '+' : '−'}R$ ${fmt(Math.abs(diff), 1)}k (${pct >= 0 ? '+' : '−'}${fmt(Math.abs(pct), 1)}%)`
      ];
    })
  });

  interface DumbRowRef {
    g: SVGGElement;
    hit: SVGRectElement;
    label: SVGTextElement;
    line: SVGLineElement;
    dot1: SVGCircleElement;
    dot2: SVGCircleElement;
    deltaTxt: SVGTextElement;
    d: typeof DATA.semesterShift[number];
  }

  const rowEls = new Map<string, DumbRowRef>();
  const rowH = 44;
  const topPad = 30;

  function buildOnce() {
    rowsG.innerHTML = '';
    rowEls.clear();
    DATA.semesterShift.forEach((d, idx) => {
      const diff = +(d.s2 - d.s1).toFixed(1);
      const pct = d.s1 > 0 ? ((d.s2 - d.s1) / d.s1) * 100 : 0;
      const favorable = d.kind === 'rev' ? diff >= 0 : diff <= 0;
      const strokeColor = favorable ? 'var(--violet)' : 'var(--vermilion)';
      const textColor = favorable ? 'var(--violet-ink)' : 'var(--vermilion-ink)';

      const g = svg('g', {
        tabindex: 0,
        role: 'img',
        'aria-label': `${d.item}: 1º semestre R$ ${fmt(d.s1, 1)} mil, 2º semestre R$ ${fmt(d.s2, 1)} mil, variação ${diff >= 0 ? '+' : '−'}R$ ${fmt(Math.abs(diff), 1)} mil`,
        style: 'cursor:pointer;transition:transform var(--d-3) var(--ease-in-out);'
      });
      const hit = svg('rect', { x: 0, y: 0, height: rowH, fill: 'transparent' });
      const label = svg('text', { x: 0, y: 26, class: 'svg-label', text: d.item });
      const line = svg('line', {
        y1: 22, y2: 22,
        stroke: strokeColor,
        'stroke-width': 2.2,
        style: `transition:transform var(--d-3) var(--ease-out);transition-delay:${REDUCED_MOTION ? 0 : idx * 60 + 120}ms;`
      });
      const dot1 = svg('circle', {
        cy: 22, r: 5, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2,
        style: `transition:opacity var(--d-2) var(--ease-out);transition-delay:${REDUCED_MOTION ? 0 : idx * 60}ms;`
      });
      const dot2 = svg('circle', {
        cy: 22, r: 6, fill: strokeColor,
        style: `transition:opacity var(--d-2) var(--ease-out);transition-delay:${REDUCED_MOTION ? 0 : idx * 60 + 360}ms;`
      });
      const deltaTxt = svg('text', {
        y: 26,
        'text-anchor': 'end',
        style: `font-size:12.5px;font-weight:500;fill:${textColor};`,
        text: `${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff), 1)}k`
      });

      const info = {
        cat: d.item,
        val: `R$ ${fmt(d.s1, 1)}k → R$ ${fmt(d.s2, 1)}k/mês`,
        sub: `Variação 2º vs 1º Sem.: ${diff >= 0 ? '+' : '−'}R$ ${fmt(Math.abs(diff), 1)}k (${pct >= 0 ? '+' : '−'}${fmt(Math.abs(pct), 1)}%)`
      };
      g.addEventListener('pointerenter', (e) => tooltipController.show(g, info, e));
      g.addEventListener('pointermove', (e) => tooltipController.show(g, info, e));
      g.addEventListener('pointerleave', tooltipController.hide);
      g.addEventListener('focus', () => tooltipController.show(g, info));
      g.addEventListener('blur', tooltipController.hide);

      g.appendChild(hit);
      g.appendChild(label);
      g.appendChild(line);
      g.appendChild(dot1);
      g.appendChild(dot2);
      g.appendChild(deltaTxt);
      rowsG.appendChild(g);
      rowEls.set(d.item, { g, hit, label, line, dot1, dot2, deltaTxt, d });
    });
  }

  function layout() {
    const w = Math.max(280, host.clientWidth || 540);
    const stacked = w < 480;
    const rH = stacked ? 56 : rowH;
    const tPad = stacked ? 28 : topPad;
    const labelW = stacked ? 0 : 215;
    const deltaW = stacked ? 0 : 58;
    const plotL = stacked ? 8 : labelW;
    const plotR = stacked ? w - 12 : w - deltaW;
    const xScale = scaleLinear(0, 110, plotL, plotR);
    const h = tPad + DATA.semesterShift.length * rH + 34;
    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);

    gridG.innerHTML = '';
    gridG.appendChild(svg('circle', { cx: plotL + 5, cy: 10, r: 4.5, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2 }));
    gridG.appendChild(svg('text', { x: plotL + 14, y: 14, class: 'svg-micro', text: '1º Sem (Jan–Jun)' }));
    gridG.appendChild(svg('circle', { cx: plotL + 118, cy: 10, r: 5, fill: 'var(--violet)' }));
    gridG.appendChild(svg('text', { x: plotL + 128, y: 14, class: 'svg-micro', text: '2º Sem (Jul–Nov)' }));

    const ticks = [0, 20, 40, 60, 80, 100];
    ticks.forEach(tick => {
      const x = xScale(tick);
      gridG.appendChild(svg('line', {
        x1: x, y1: tPad, x2: x, y2: h - 24,
        stroke: tick === 0 ? 'var(--ink)' : 'var(--rule)',
        'stroke-width': tick === 0 ? 1.5 : 1
      }));
      gridG.appendChild(svg('text', {
        x, y: h - 6, 'text-anchor': 'middle', class: 'svg-micro', text: `${tick}k`
      }));
    });

    const sorted = getSorted();
    sorted.forEach((d, rank) => {
      const refs = rowEls.get(d.item)!;
      const y = tPad + rank * rH;
      const trackY = stacked ? 36 : 22;
      const textY = stacked ? 15 : 26;
      refs.g.style.transform = `translate3d(0, ${y}px, 0)`;
      refs.hit.setAttribute('width', String(w));
      refs.hit.setAttribute('height', String(rH));
      refs.label.setAttribute('y', String(textY));
      refs.label.textContent = d.item;

      const x1 = xScale(d.s1);
      const x2 = xScale(d.s2);
      refs.line.setAttribute('x1', String(x1));
      refs.line.setAttribute('x2', String(x2));
      refs.line.setAttribute('y1', String(trackY));
      refs.line.setAttribute('y2', String(trackY));
      refs.line.style.transformOrigin = `${x1}px ${trackY}px`;
      refs.line.style.transform = revealed ? 'scaleX(1)' : 'scaleX(0)';
      refs.dot1.setAttribute('cx', String(x1));
      refs.dot1.setAttribute('cy', String(trackY));
      refs.dot1.style.opacity = revealed ? '1' : '0';
      refs.dot2.setAttribute('cx', String(x2));
      refs.dot2.setAttribute('cy', String(trackY));
      refs.dot2.style.opacity = revealed ? '1' : '0';
      refs.deltaTxt.setAttribute('x', String(w));
      refs.deltaTxt.setAttribute('y', String(textY));
    });
  }

  buildOnce();
  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(host);
  layout();

  document.querySelectorAll<HTMLButtonElement>('[data-dumb-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      sortBy = btn.getAttribute('data-dumb-sort') as typeof sortBy;
      document.querySelectorAll('[data-dumb-sort]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      layout();
      capApi.refreshTable();
    });
  });

  return {
    reveal: () => {
      revealed = true;
      layout();
    }
  };
}

/* §04 & §10A Reusable Rotated-Numeral Bars */
interface RotatedBarsData {
  labels: string[];
  colors: string[];
  onColors?: string[];
  values: number[];
}

interface RotatedBarsOpts {
  maxVal?: number;
  compact?: boolean;
  ariaLabel?: string;
  getTooltip?: (idx: number, val: number) => TooltipData;
}

function renderRotatedBars(container: HTMLElement, data: RotatedBarsData, opts: RotatedBarsOpts = {}) {
  const maxVal = opts.maxVal || Math.max(...data.values);
  let currentVals = [...data.values];
  let revealed = REDUCED_MOTION;

  const wrap = el('div', { class: 'rot-bars-wrap' });
  const stage = el('div', {
    class: `rot-bars-stage ${opts.compact ? 'rot-bars-stage--outlook' : ''}`,
    role: 'group',
    'aria-label': opts.ariaLabel || 'Gráfico de barras com numerais percentuais rotacionados'
  });
  const labelsRow = el('div', { class: 'rot-bars-labels' });

  const barRefs = data.labels.map((label, idx) => {
    const val = currentVals[idx];
    const delayMs = REDUCED_MOTION ? 0 : idx * 60;
    const fill = el('div', {
      class: 'rot-bar-fill',
      style: `background:${data.colors[idx]};transition-delay:${delayMs}ms;`
    });
    const anchor = el('div', {
      class: 'rot-num-anchor',
      style: `transition-delay:${REDUCED_MOTION ? 0 : idx * 60 + 280}ms;`
    });
    const numText = el('span', { class: 'rot-num-text is-active', text: `${val}%` });
    anchor.appendChild(numText);

    const onColor = (data.onColors && data.onColors[idx]) || 'var(--ink)';
    const anchorIn = el('div', {
      class: 'rot-num-anchor',
      style: `transition-delay:${REDUCED_MOTION ? 0 : idx * 60 + 280}ms;`
    });
    const numTextIn = el('span', {
      class: 'rot-num-text is-active',
      style: `color:${onColor};`,
      text: `${val}%`
    });
    anchorIn.appendChild(numTextIn);
    const clipLayer = el('div', {
      class: 'rot-bar-clip',
      'aria-hidden': 'true',
      style: `transition-delay:${delayMs}ms;`
    }, anchorIn);

    const btn = el('button', {
      type: 'button',
      class: 'rot-bar-btn',
      'aria-label': `${label}: ${val} por cento`
    }, [fill, anchor, clipLayer]);

    btn.addEventListener('pointerenter', (e) => {
      const info = opts.getTooltip ? opts.getTooltip(idx, currentVals[idx]) : {
        cat: label, val: `${currentVals[idx]} %`, sub: ''
      };
      tooltipController.show(btn, info, e);
    });
    btn.addEventListener('pointermove', (e) => {
      const info = opts.getTooltip ? opts.getTooltip(idx, currentVals[idx]) : {
        cat: label, val: `${currentVals[idx]} %`, sub: ''
      };
      tooltipController.show(btn, info, e);
    });
    btn.addEventListener('pointerleave', tooltipController.hide);
    btn.addEventListener('focus', () => {
      const info = opts.getTooltip ? opts.getTooltip(idx, currentVals[idx]) : {
        cat: label, val: `${currentVals[idx]} %`, sub: ''
      };
      tooltipController.show(btn, info);
    });
    btn.addEventListener('blur', tooltipController.hide);

    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        barRefs[(idx + 1) % barRefs.length].btn.focus();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        barRefs[(idx - 1 + barRefs.length) % barRefs.length].btn.focus();
      }
    });

    stage.appendChild(btn);
    labelsRow.appendChild(el('span', { class: 'rot-bar-label', text: label }));
    return { btn, fill, anchor, numText, anchorIn, numTextIn, onColor, label };
  });

  wrap.appendChild(stage);
  wrap.appendChild(labelsRow);
  container.innerHTML = '';
  container.appendChild(wrap);

  function applyHeights() {
    barRefs.forEach((ref, idx) => {
      const ratio = revealed ? Math.min(1, currentVals[idx] / maxVal) : 0;
      const rStr = ratio.toFixed(4);
      ref.fill.style.transform = `scaleY(${rStr})`;
      ref.btn.style.setProperty('--bar-ratio', rStr);
    });
  }

  function swapNum(anchor: HTMLElement, curEl: HTMLSpanElement, newStr: string, extraStyle: string): HTMLSpanElement {
    if (REDUCED_MOTION) {
      curEl.textContent = newStr;
      return curEl;
    }
    curEl.classList.remove('is-active');
    curEl.classList.add('is-exiting');
    const fresh = el('span', {
      class: 'rot-num-text is-entering',
      style: extraStyle || null,
      text: newStr
    });
    anchor.appendChild(fresh);
    void fresh.offsetWidth;
    fresh.classList.remove('is-entering');
    fresh.classList.add('is-active');
    window.setTimeout(() => {
      if (curEl.parentNode === anchor) curEl.remove();
    }, 620);
    return fresh;
  }

  function update(newVals: number[]) {
    currentVals = [...newVals];
    applyHeights();
    barRefs.forEach((ref, idx) => {
      const newStr = `${currentVals[idx]}%`;
      ref.btn.setAttribute('aria-label', `${ref.label}: ${currentVals[idx]} por cento`);
      if (ref.numText.textContent === newStr) return;
      ref.numText = swapNum(ref.anchor, ref.numText, newStr, '');
      ref.numTextIn = swapNum(ref.anchorIn, ref.numTextIn, newStr, `color:${ref.onColor};`);
    });
  }

  applyHeights();

  return {
    reveal: () => {
      revealed = true;
      applyHeights();
    },
    update
  };
}

function initSalesAbsorption() {
  const host = document.getElementById('chart04')!;
  const live = document.getElementById('limitsLive')!;
  let period = 'Acumulado';
  const sa = DATA.salesAbsorption;

  const bars = renderRotatedBars(host, {
    labels: sa.labels,
    colors: sa.colors,
    onColors: ['var(--on-violet)', 'var(--on-vermilion)', 'var(--on-magenta)'],
    values: sa.quarters[period].values
  }, {
    maxVal: sa.maxAll,
    ariaLabel: 'Percentual das vendas brutas consumido por custos, deduções e despesas operacionais',
    getTooltip: (idx) => {
      const q = sa.quarters[period];
      const exact = q.exact[idx];
      const base = sa.quarters['Acumulado'].exact[idx];
      const diff = +(exact - base).toFixed(1);
      const diffTxt = period === 'Acumulado'
        ? 'Média acumulada Jan–Nov/26'
        : `${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff), 1)} pp vs Acumulado`;
      return {
        cat: `${period} · ${sa.labels[idx]}`,
        val: `${fmt(exact, 1)} % das vendas`,
        sub: `Vendas no período: ${fmtBRL(q.vendas)} (${diffTxt})`
      };
    }
  });

  const capApi = renderFigureCaption('cap04', {
    fig: 'FIG. 04',
    caption: 'Peso de custos diretos, deduções e despesas operacionais sobre as vendas brutas (%) por trimestre em 2026.',
    cols: [
      { label: 'Período', num: false },
      { label: 'Vendas (R$)', num: true },
      { label: 'Custos (%)', num: true },
      { label: 'Deduções (%)', num: true },
      { label: 'Desp. Op. (%)', num: true },
      { label: 'Margem Líq. (%)', num: true }
    ],
    getRows: () => Object.entries(sa.quarters).map(([name, obj]) => [
      name,
      fmtBRL(obj.vendas),
      `${fmt(obj.exact[0], 1)} %`,
      `${fmt(obj.exact[1], 1)} %`,
      `${fmt(obj.exact[2], 1)} %`,
      `${obj.margemLiq >= 0 ? '+' : '−'}${fmt(Math.abs(obj.margemLiq), 1)} %`
    ])
  });

  const leadKicker = document.getElementById('limitsLeadKicker');
  const leadNum = document.getElementById('limitsLeadNum');
  const leadCap = document.getElementById('limitsLeadCap');

  document.querySelectorAll<HTMLButtonElement>('[data-limit-period]').forEach(btn => {
    btn.addEventListener('click', () => {
      period = btn.getAttribute('data-limit-period') || 'Acumulado';
      document.querySelectorAll('[data-limit-period]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      const q = sa.quarters[period];
      bars.update(q.values);
      live.textContent = `${period}: custos ${fmt(q.exact[0], 1)}%, deduções ${fmt(q.exact[1], 1)}%, despesas operacionais ${fmt(q.exact[2], 1)}% das vendas.`;
      if (leadKicker && leadNum && leadCap) {
        leadKicker.textContent = `Absorção operacional · ${period} (vendas ${fmtK(q.vendas, 1)})`;
        leadNum.textContent = `${fmt(q.exact[2], 1)} %`;
        leadCap.textContent = `das vendas brutas foram absorvidas por despesas operacionais em ${period}; o resultado líquido fechou em ${fmtBRLSigned(q.resLiq)} (${q.margemLiq >= 0 ? '+' : '−'}${fmt(Math.abs(q.margemLiq), 1)}%).`;
      }
      capApi.refreshTable();
    });
  });

  return bars;
}

/* §05 Scroll-drawn Monthly Trajectory + Milestone Timeline */
function renderTrajectory() {
  const lineHost = document.getElementById('chart05a')!;
  const tlHost = document.getElementById('chart05b')!;
  const detailBox = document.getElementById('timelineDetail')!;
  let activeEventIdx = 4; // Jul/26 Ponto de equilíbrio default

  const lineSvg = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'regTitle regDesc'
  });
  lineSvg.appendChild(svg('title', { id: 'regTitle', text: 'Evolução mensal das vendas brutas de Jan a Nov/2026' }));
  lineSvg.appendChild(svg('desc', { id: 'regDesc', text: 'Linha desenhada ao rolar mostrando vendas de R$ 76,9 mil em janeiro até o recorde de R$ 113,3 mil em novembro, comparadas ao ponto de equilíbrio operacional de R$ 91,1 mil.' }));
  const gridG = svg('g');
  const pathG = svg('g');
  const marksG = svg('g');
  lineSvg.appendChild(gridG);
  lineSvg.appendChild(pathG);
  lineSvg.appendChild(marksG);
  lineHost.innerHTML = '';
  lineHost.appendChild(lineSvg);

  const tlSvg = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-label': 'Marcos financeiros de 2026'
  });
  const tlMobileList = el('div', {
    class: 'tl-mobile-list',
    role: 'group',
    'aria-label': 'Marcos financeiros de 2026',
    hidden: true
  });
  tlHost.innerHTML = '';
  tlHost.appendChild(tlSvg);
  tlHost.appendChild(tlMobileList);

  let pathEl: SVGPathElement | null = null;
  let pathLen = 1;
  let markerEls: { sq: SVGRectElement; lbl: SVGTextElement | null; frac: number }[] = [];
  let tlButtons: SVGGElement[] = [];
  let tlMobileButtons: HTMLButtonElement[] = [];
  let scrollProgress = REDUCED_MOTION ? 1 : 0;

  function updateDraw() {
    if (!pathEl) return;
    const p = REDUCED_MOTION ? 1 : scrollProgress;
    pathEl.style.strokeDashoffset = String(pathLen * (1 - p));
    markerEls.forEach(({ sq, lbl, frac }) => {
      const vis = p >= frac - 0.03 ? '1' : '0';
      sq.style.opacity = vis;
      if (lbl) lbl.style.opacity = vis;
    });
  }

  function renderDetail(idx: number) {
    activeEventIdx = idx;
    const ev = DATA.milestones[idx];
    detailBox.innerHTML = '';
    detailBox.appendChild(el('div', { class: 'timeline-detail-date', text: ev.date }));
    detailBox.appendChild(el('h3', { class: 'timeline-detail-title', text: ev.title }));
    detailBox.appendChild(el('p', { class: 'timeline-detail-body', text: ev.summary }));
    detailBox.appendChild(el('p', { class: 'timeline-detail-why' }, [
      el('strong', { text: 'Leitura gerencial: ' }),
      document.createTextNode(ev.why)
    ]));

    tlButtons.forEach((btn, i) => {
      const isAct = i === idx;
      btn.setAttribute('tabindex', isAct ? '0' : '-1');
      btn.setAttribute('aria-pressed', String(isAct));
      const r = btn.querySelector('rect[fill]:not([fill="transparent"])');
      if (r) r.setAttribute('fill', isAct ? 'var(--vermilion)' : 'var(--ink)');
    });
    tlMobileButtons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', String(i === idx));
    });
  }

  function layout() {
    const w = Math.max(280, lineHost.clientWidth || 540);
    const h = 268;
    const padL = 44, padR = w < 420 ? 58 : 66, padT = 24, padB = 30;
    const xScale = scaleLinear(1, 11.2, padL, w - padR);
    const yScale = scaleLinear(0, 125, h - padB, padT);

    lineSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    gridG.innerHTML = '';
    pathG.innerHTML = '';
    marksG.innerHTML = '';
    markerEls = [];

    [0, 30, 60, 90, 120].forEach(tick => {
      const y = yScale(tick);
      gridG.appendChild(svg('line', {
        x1: padL, y1: y, x2: w - padR, y2: y,
        stroke: tick === 0 ? 'var(--ink)' : 'var(--rule)',
        'stroke-width': tick === 0 ? 1.5 : 1
      }));
      gridG.appendChild(svg('text', {
        x: padL - 8, y: y + 4, 'text-anchor': 'end', class: 'svg-micro', text: `${tick}k`
      }));
    });

    // Break-even reference line (R$ 91,1k)
    const beY = yScale(91.1);
    gridG.appendChild(svg('line', {
      x1: padL, y1: beY, x2: w - padR, y2: beY,
      stroke: 'var(--vermilion)', 'stroke-width': 1.25, 'stroke-dasharray': '4 4'
    }));
    gridG.appendChild(svg('text', {
      x: padL + 4, y: beY - 5, class: 'svg-micro',
      style: 'fill:var(--vermilion-ink);',
      text: 'Equilíbrio operacional ≈ R$ 91,1k'
    }));

    const pts = DATA.monthlyTrajectory.map(d => ({ x: xScale(d.monthIdx), y: yScale(d.vendas), d }));
    const dStr = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    pathEl = svg('path', {
      d: dStr,
      fill: 'none',
      stroke: 'var(--violet)',
      'stroke-width': 2.2
    });
    pathG.appendChild(pathEl);
    pathLen = pathEl.getTotalLength() || 1;
    pathEl.style.strokeDasharray = String(pathLen);

    pts.forEach((p, idx) => {
      if (w >= 400 || idx % 2 === 0 || idx === pts.length - 1) {
        gridG.appendChild(svg('text', {
          x: p.x, y: h - 8, 'text-anchor': 'middle', class: 'svg-micro', text: p.d.month
        }));
      }
      const sq = svg('rect', {
        x: p.x - 3.5, y: p.y - 3.5, width: 7, height: 7,
        fill: p.d.resOp >= 0 ? 'var(--violet)' : 'var(--vermilion)',
        tabindex: 0, role: 'img',
        'aria-label': `${p.d.full}: vendas R$ ${fmt(p.d.vendas, 1)} mil, resultado líquido ${fmtBRLSigned(p.d.resLiq * 1000)}`,
        style: 'cursor:pointer;transition:opacity 180ms var(--ease-out);'
      });
      const info = {
        cat: `${p.d.full} · Vendas brutas`,
        val: `R$ ${fmt(p.d.vendas, 1)} mil`,
        sub: `Res. Operacional: ${fmtK(p.d.resOp * 1000, 1, true)} · Res. Líquido: ${fmtK(p.d.resLiq * 1000, 1, true)}`
      };
      sq.addEventListener('pointerenter', (e) => tooltipController.show(sq, info, e));
      sq.addEventListener('pointermove', (e) => tooltipController.show(sq, info, e));
      sq.addEventListener('pointerleave', tooltipController.hide);
      sq.addEventListener('focus', () => tooltipController.show(sq, info));
      sq.addEventListener('blur', tooltipController.hide);
      marksG.appendChild(sq);

      let lbl: SVGTextElement | null = null;
      if (idx === pts.length - 1) {
        lbl = svg('text', {
          x: p.x + 8, y: p.y + 6,
          style: `font-size:${w < 400 ? 17 : 20}px;font-weight:500;letter-spacing:-0.015em;fill:var(--ink);transition:opacity 200ms;`,
          text: `${fmt(p.d.vendas, 1)}k`
        });
        marksG.appendChild(lbl);
      }
      markerEls.push({ sq, lbl, frac: idx / (pts.length - 1) });
    });

    const compactTl = w < 540;
    tlSvg.innerHTML = '';
    tlButtons = [];
    tlMobileList.innerHTML = '';
    tlMobileButtons = [];

    if (compactTl) {
      const tlH = 34;
      tlSvg.setAttribute('viewBox', `0 0 ${w} ${tlH}`);
      tlSvg.appendChild(svg('line', {
        x1: padL, y1: 16, x2: w - padR, y2: 16,
        stroke: 'var(--ink)', 'stroke-width': 1.5
      }));
      DATA.milestones.forEach((ev, idx) => {
        const x = xScale(ev.pos);
        const gBtn = svg('g', {
          role: 'button',
          tabindex: idx === activeEventIdx ? 0 : -1,
          'aria-pressed': String(idx === activeEventIdx),
          'aria-label': `${ev.date}: ${ev.title}`,
          style: 'cursor:pointer;'
        });
        gBtn.appendChild(svg('rect', { x: x - 10, y: 4, width: 20, height: 24, fill: 'transparent' }));
        gBtn.appendChild(svg('rect', {
          x: x - 5, y: 11, width: 10, height: 10,
          fill: idx === activeEventIdx ? 'var(--vermilion)' : 'var(--ink)'
        }));
        gBtn.addEventListener('click', () => renderDetail(idx));
        gBtn.addEventListener('focus', () => renderDetail(idx));
        tlSvg.appendChild(gBtn);
        tlButtons.push(gBtn);

        const mBtn = el('button', {
          type: 'button',
          class: 'tl-mobile-btn',
          'aria-pressed': String(idx === activeEventIdx)
        }, [
          el('span', { class: 'tl-mobile-sq', 'aria-hidden': 'true' }),
          el('span', { class: 'tl-mobile-date', text: ev.date }),
          el('span', { class: 'tl-mobile-title', text: ev.short })
        ]);
        mBtn.addEventListener('click', () => renderDetail(idx));
        mBtn.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            const next = (idx + 1) % tlMobileButtons.length;
            renderDetail(next);
            tlMobileButtons[next].focus();
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            const prev = (idx - 1 + tlMobileButtons.length) % tlMobileButtons.length;
            renderDetail(prev);
            tlMobileButtons[prev].focus();
          }
        });
        tlMobileList.appendChild(mBtn);
        tlMobileButtons.push(mBtn);
      });
      tlMobileList.hidden = false;
    } else {
      tlMobileList.hidden = true;
      const tlH = 166;
      tlSvg.setAttribute('viewBox', `0 0 ${w} ${tlH}`);

      tlSvg.appendChild(svg('line', {
        x1: padL, y1: 18, x2: w - padR, y2: 18,
        stroke: 'var(--ink)', 'stroke-width': 1.5
      }));

      const tierMap = [0, 1, 2, 0, 1, 2, 0];
      DATA.milestones.forEach((ev, idx) => {
        const x = xScale(ev.pos);
        const stack = tierMap[idx] || 0;
        const tickY = 18 + stack * 48;
        if (stack > 0) {
          tlSvg.appendChild(svg('line', {
            x1: x, y1: 18, x2: x, y2: tickY,
            stroke: 'var(--rule)', 'stroke-width': 1
          }));
        }

        const gBtn = svg('g', {
          role: 'button',
          tabindex: idx === activeEventIdx ? 0 : -1,
          'aria-pressed': String(idx === activeEventIdx),
          'aria-label': `${ev.date}: ${ev.title}`,
          style: 'cursor:pointer;'
        });
        gBtn.appendChild(svg('rect', { x: x - 12, y: tickY - 12, width: 24, height: 24, fill: 'transparent' }));
        gBtn.appendChild(svg('rect', {
          x: x - 6, y: tickY - 6, width: 12, height: 12,
          fill: idx === activeEventIdx ? 'var(--vermilion)' : 'var(--ink)'
        }));

        const anchor = ev.pos >= 10 ? 'end' : ev.pos <= 1.5 ? 'start' : 'middle';
        const tx = anchor === 'start' ? x - 6 : anchor === 'end' ? x + 6 : x;
        gBtn.appendChild(svg('text', {
          x: tx, y: tickY + 20, 'text-anchor': anchor, class: 'svg-micro', text: ev.date
        }));
        gBtn.appendChild(svg('text', {
          x: tx, y: tickY + 34, 'text-anchor': anchor, style: 'font-size:11px;font-weight:500;fill:var(--ink);', text: ev.short
        }));

        gBtn.addEventListener('click', () => renderDetail(idx));
        gBtn.addEventListener('focus', () => renderDetail(idx));
        gBtn.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            const next = (idx + 1) % tlButtons.length;
            renderDetail(next);
            tlButtons[next].focus();
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            const prev = (idx - 1 + tlButtons.length) % tlButtons.length;
            renderDetail(prev);
            tlButtons[prev].focus();
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            renderDetail(idx);
          }
        });

        tlSvg.appendChild(gBtn);
        tlButtons.push(gBtn);
      });
    }

    updateDraw();
  }

  renderFigureCaption('cap05', {
    fig: 'FIG. 05',
    caption: 'Evolução mensal de vendas brutas, resultado operacional e resultado líquido (Jan–Nov/2026) pareada aos marcos do ano.',
    cols: [
      { label: 'Mês', num: false },
      { label: 'Vendas (R$ mil)', num: true },
      { label: 'Res. Operacional', num: true },
      { label: 'Res. Líquido', num: true }
    ],
    rows: DATA.monthlyTrajectory.map(d => [
      d.full,
      `R$ ${fmt(d.vendas, 2)}k`,
      fmtK(d.resOp * 1000, 2, true),
      fmtK(d.resLiq * 1000, 2, true)
    ])
  });

  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(lineHost);
  layout();
  renderDetail(activeEventIdx);

  return {
    onScroll: (secEl: HTMLElement) => {
      if (REDUCED_MOTION) return;
      const r = secEl.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const start = vh * 0.80;
      const end = vh * 0.40;
      const next = Math.max(0, Math.min(1, (start - r.top) / (start - end)));
      if (Math.abs(next - scrollProgress) > 0.004) {
        scrollProgress = next;
        updateDraw();
      }
    }
  };
}

/* §06 Monthly Outflows Stacked Columns + Scrollytelling */
function renderColumns() {
  const host = document.getElementById('chart06')!;
  const legendHost = document.getElementById('volumeLegend')!;
  const series = DATA.monthlyOutflows.series;
  const months = DATA.monthlyOutflows.months;

  const activeKeys = new Set(series.map(s => s.key));
  let mode: 'abs' | 'share' = 'abs';
  let stepHighlight = 0; // 0: custos, 1: deduc, 2: all
  let revealed = REDUCED_MOTION;

  series.forEach(s => {
    const chip = el('button', {
      type: 'button',
      class: 'legend-chip',
      'aria-pressed': 'true',
      'data-series': s.key
    }, [
      el('span', { class: 'legend-swatch', style: `background:${s.color};` }),
      el('span', { text: s.label })
    ]);
    chip.addEventListener('click', () => {
      if (activeKeys.has(s.key) && activeKeys.size === 1) return;
      if (activeKeys.has(s.key)) activeKeys.delete(s.key);
      else activeKeys.add(s.key);
      chip.setAttribute('aria-pressed', String(activeKeys.has(s.key)));
      layout();
      capApi.refreshTable();
    });
    legendHost.appendChild(chip);
  });

  const svgEl = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'volTitle volDesc'
  });
  svgEl.appendChild(svg('title', { id: 'volTitle', text: 'Saídas operacionais mensais empilhadas (Jan–Nov/2026)' }));
  svgEl.appendChild(svg('desc', { id: 'volDesc', text: 'Colunas empilhadas de custos operacionais, deduções, despesas administrativas e pessoal/outras ao longo dos 11 meses de 2026.' }));

  const gridG = svg('g');
  const colsG = svg('g');
  const crosshair = svg('line', {
    y1: 24, y2: 316, stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '3 3',
    style: 'opacity:0;pointer-events:none;'
  });
  svgEl.appendChild(gridG);
  svgEl.appendChild(colsG);
  svgEl.appendChild(crosshair);
  host.innerHTML = '';
  host.appendChild(svgEl);

  type SeriesKey = 'custos' | 'deduc' | 'admin' | 'demais';

  const capApi = renderFigureCaption('cap06', {
    fig: 'FIG. 06',
    caption: 'Composição mensal das saídas operacionais (R$ mil) em 2026, com filtros interativos por série e modo absoluto ou percentual.',
    cols: [
      { label: 'Mês', num: false },
      ...series.map(s => ({ label: `${s.label} (k)`, num: true })),
      { label: 'Total ativo (k)', num: true }
    ],
    getRows: () => months.map(m => {
      const sum = series.filter(s => activeKeys.has(s.key)).reduce((a, s) => a + m[s.key as SeriesKey], 0);
      return [
        m.full,
        ...series.map(s => activeKeys.has(s.key) ? fmt(m[s.key as SeriesKey], 1) : '—'),
        fmt(sum, 1)
      ];
    })
  });

  function isSeriesHighlighted(key: string) {
    if (stepHighlight === 0) return key === 'custos';
    if (stepHighlight === 1) return key === 'deduc';
    return true;
  }

  let colHits: SVGRectElement[] = [];

  function layout() {
    const w = Math.max(280, host.clientWidth || 540);
    const h = 360;
    const padL = 46, padR = 12, padT = 34, padB = 38;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    gridG.innerHTML = '';
    colsG.innerHTML = '';
    colHits = [];
    crosshair.setAttribute('y1', String(padT));
    crosshair.setAttribute('y2', String(padT + plotH));

    const maxVal = mode === 'share' ? 100 : Math.max(25, ...months.map(m =>
      series.filter(s => activeKeys.has(s.key)).reduce((a, s) => a + m[s.key as SeriesKey], 0)
    ));
    const yMax = mode === 'share' ? 100 : Math.ceil(maxVal / 25) * 25 || 100;
    const yScale = scaleLinear(0, yMax, padT + plotH, padT);

    const ticks = mode === 'share'
      ? [0, 25, 50, 75, 100]
      : Array.from({ length: Math.floor(yMax / 25) + 1 }, (_, i) => i * 25);

    ticks.forEach(t => {
      const y = yScale(t);
      gridG.appendChild(svg('line', {
        x1: padL, y1: y, x2: w - padR, y2: y,
        stroke: t === 0 ? 'var(--ink)' : 'var(--rule)',
        'stroke-width': t === 0 ? 1.5 : 1
      }));
      gridG.appendChild(svg('text', {
        x: padL - 8, y: y + 4, 'text-anchor': 'end', class: 'svg-micro',
        text: mode === 'share' ? `${t}%` : `${t}k`
      }));
    });

    const slotW = plotW / months.length;
    const barW = Math.max(14, Math.min(36, slotW * 0.68));
    const compact = slotW < 38;

    months.forEach((m, idx) => {
      const cx = padL + slotW * idx + slotW / 2;
      const x = cx - barW / 2;
      const activeSum = series.filter(s => activeKeys.has(s.key)).reduce((a, s) => a + m[s.key as SeriesKey], 0);
      const colGroup = svg('g', {
        style: `transform-origin:${cx}px ${padT + plotH}px;transform:scaleY(${revealed ? 1 : 0});transition:transform var(--d-3) var(--ease-out);transition-delay:${REDUCED_MOTION ? 0 : idx * 35}ms;`
      });

      let acc = 0;
      series.forEach(s => {
        if (!activeKeys.has(s.key)) return;
        const raw = m[s.key as SeriesKey];
        if (raw <= 0) return;
        const val = mode === 'share' ? (activeSum > 0 ? (raw / activeSum) * 100 : 0) : raw;
        const yTop = yScale(acc + val);
        const yBot = yScale(acc);
        const segH = Math.max(0, yBot - yTop);
        const hi = isSeriesHighlighted(s.key);
        colGroup.appendChild(svg('rect', {
          x, y: yTop, width: barW, height: segH,
          fill: hi ? s.color : 'var(--neutral-data)'
        }));
        acc += val;
      });

      colsG.appendChild(colGroup);

      const topY = yScale(mode === 'share' ? 100 : activeSum);
      colsG.appendChild(svg('text', {
        x: cx, y: topY - 7, 'text-anchor': 'middle', class: 'svg-label',
        style: `font-size:${compact ? 9.5 : 11}px;`,
        text: mode === 'share' ? '100%' : fmt(activeSum, 0)
      }));

      colsG.appendChild(svg('text', {
        x: cx, y: padT + plotH + 18, 'text-anchor': 'middle', class: 'svg-micro',
        style: compact ? 'font-size:10px;' : null,
        text: m.month
      }));

      const pctOfSales = m.vendas > 0 ? (activeSum / m.vendas) * 100 : 0;
      const hit = svg('rect', {
        x: padL + slotW * idx, y: padT, width: slotW, height: plotH,
        fill: 'transparent', tabindex: 0, role: 'img',
        'aria-label': `${m.full}: saídas ativas R$ ${fmt(activeSum, 1)} mil (${fmt(pctOfSales, 1)}% das vendas)`,
        style: 'cursor:pointer;'
      });
      const info = {
        cat: `${m.full} · ${fmt(pctOfSales, 1)}% das vendas (R$ ${fmt(m.vendas, 1)}k)`,
        val: `R$ ${fmt(activeSum, 1)} mil`,
        sub: series.filter(s => activeKeys.has(s.key)).map(s => `${s.label.split(' ')[0]}: ${fmt(m[s.key as SeriesKey], 1)}k`).join(' | ')
      };
      hit.addEventListener('pointerenter', (e) => {
        crosshair.setAttribute('x1', String(cx)); crosshair.setAttribute('x2', String(cx)); crosshair.style.opacity = '1';
        tooltipController.show(hit, info, e);
      });
      hit.addEventListener('pointermove', (e) => tooltipController.show(hit, info, e));
      hit.addEventListener('pointerleave', () => {
        crosshair.style.opacity = '0';
        tooltipController.hide();
      });
      hit.addEventListener('focus', () => {
        crosshair.setAttribute('x1', String(cx)); crosshair.setAttribute('x2', String(cx)); crosshair.style.opacity = '1';
        tooltipController.show(hit, info);
      });
      hit.addEventListener('blur', () => {
        crosshair.style.opacity = '0';
        tooltipController.hide();
      });
      hit.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          colHits[(idx + 1) % colHits.length].focus();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          colHits[(idx - 1 + colHits.length) % colHits.length].focus();
        }
      });
      colsG.appendChild(hit);
      colHits.push(hit);
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-vol-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      mode = btn.getAttribute('data-vol-mode') as typeof mode;
      document.querySelectorAll('[data-vol-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      layout();
    });
  });

  const stepBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.scrolly-step'));
  const mobileTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-step-tab]'));

  function setStep(idx: number) {
    stepHighlight = idx;
    stepBtns.forEach((b, i) => {
      b.classList.toggle('is-active', i === idx);
      b.setAttribute('aria-pressed', String(i === idx));
    });
    mobileTabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));
    layout();
  }

  stepBtns.forEach((b, i) => {
    b.addEventListener('click', () => {
      setStep(i);
      if (window.innerWidth >= 1024) {
        b.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'center' });
      }
    });
  });
  mobileTabs.forEach((b, i) => b.addEventListener('click', () => setStep(i)));

  const stepIO = new IntersectionObserver((entries) => {
    if (window.innerWidth < 768) return;
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.getAttribute('data-step') || '', 10);
        if (!Number.isNaN(idx)) setStep(idx);
      }
    });
  }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
  stepBtns.forEach(b => stepIO.observe(b));

  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(host);
  layout();

  return {
    reveal: () => {
      revealed = true;
      layout();
    }
  };
}

/* §07 Monthly Cost & Expense Heatmap (10 top outflow accounts × 11 months + Média, in R$ mil) */
function renderHeatmap() {
  const host = document.getElementById('chart07')!;
  const slider = document.getElementById('hmThreshold') as HTMLInputElement;
  const threshValEl = document.getElementById('hmThresholdVal')!;
  const liveCount = document.getElementById('hmLiveCount')!;

  let sortCol: number | null = 11; // default sorted by Média
  let sortDir: 'asc' | 'desc' = 'desc';
  let threshold = 0;

  function binStyle(v: number) {
    if (v >= 17) return { bg: 'var(--violet-600)', fg: 'var(--white)' };
    if (v >= 13) return { bg: 'var(--violet-500)', fg: 'var(--white)' };
    if (v >= 9) return { bg: 'var(--violet-400)', fg: 'var(--ink)' };
    if (v >= 6) return { bg: 'var(--violet-300)', fg: 'var(--ink)' };
    if (v >= 3) return { bg: 'var(--violet-200)', fg: 'var(--ink)' };
    return { bg: 'var(--violet-100)', fg: 'var(--ink)' };
  }

  function getRows() {
    const rows = [...DATA.heatmap.rows];
    if (sortCol !== null) {
      rows.sort((a, b) => sortDir === 'desc' ? b.vals[sortCol!] - a.vals[sortCol!] : a.vals[sortCol!] - b.vals[sortCol!]);
    }
    return rows;
  }

  const capApi = renderFigureCaption('cap07', {
    fig: 'FIG. 07',
    caption: 'Mapa de calor das 10 maiores contas analíticas de saída (valores mensais em R$ mil, Jan–Nov/2026 e média mensal).',
    cols: [{ label: 'Conta analítica', num: false }, ...DATA.heatmap.cols.map(c => ({ label: c, num: true }))],
    getRows: () => getRows().map(r => [r.account, ...r.vals.map(v => fmt(v, 1))])
  });

  function draw() {
    const rows = getRows();
    const cols = DATA.heatmap.cols;
    const scrollWrap = el('div', { class: 'heatmap-scroll' });
    const table = el('table', { class: 'heatmap-table heatmap-table--12', role: 'grid', 'aria-label': 'Mapa de calor mensal das 10 maiores contas de custo e despesa' });

    const thead = el('thead', {}, el('tr', {}, [
      el('th', { class: 'hm-sector-col', scope: 'col', text: 'Conta (R$ mil)' }),
      ...cols.map((c, cIdx) => {
        const sorted = sortCol === cIdx;
        const ariaSort = sorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
        const btn = el('button', {
          type: 'button',
          class: 'sort-btn',
          html: `${c} <span aria-hidden="true">${sorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}</span>`
        });
        btn.addEventListener('click', () => {
          if (sortCol === cIdx) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
          else { sortCol = cIdx; sortDir = 'desc'; }
          draw();
          capApi.refreshTable();
        });
        return el('th', {
          scope: 'col',
          'aria-sort': ariaSort,
          class: c === 'Média' ? 'hm-global-col' : ''
        }, btn);
      })
    ]));

    const cellMatrix: HTMLButtonElement[][] = [];
    const tbody = el('tbody', {}, rows.map((r, rIdx) => {
      const rowBtns: HTMLButtonElement[] = [];
      const avg = r.vals[11];
      const tr = el('tr', {}, [
        el('th', { scope: 'row', class: 'hm-row-label', text: r.account }),
        ...r.vals.map((v, cIdx) => {
          const st = binStyle(v);
          const isAvg = cIdx === 11;
          const diffPct = avg > 0 ? ((v - avg) / avg) * 100 : 0;
          const btn = el('button', {
            type: 'button',
            class: `hm-cell-btn${v < threshold ? ' is-below' : ''}`,
            'data-val': String(v),
            style: `background:${st.bg};color:${st.fg};`,
            tabindex: rIdx === 0 && cIdx === 0 ? '0' : '-1',
            'aria-label': `${r.account}, ${isAvg ? 'Média mensal' : MONTHS_FULL[cIdx]}: R$ ${fmt(v, 2)} mil`,
            text: fmt(v, 1)
          });
          const info = {
            cat: `${r.account} · ${isAvg ? 'Média mensal' : MONTHS_FULL[cIdx]}`,
            val: fmtBRL(v * 1000),
            sub: isAvg
              ? `Acumulado Jan–Nov: ${fmtBRL(r.total)}`
              : `${diffPct >= 0 ? '+' : '−'}${fmt(Math.abs(diffPct), 1)}% vs média mensal (${fmtBRL(avg * 1000)})`
          };
          btn.addEventListener('pointerenter', (e) => { highlightCrosshair(rIdx, cIdx); tooltipController.show(btn, info, e); });
          btn.addEventListener('pointermove', (e) => tooltipController.show(btn, info, e));
          btn.addEventListener('pointerleave', () => { clearCrosshair(); tooltipController.hide(); });
          btn.addEventListener('focus', () => { highlightCrosshair(rIdx, cIdx); tooltipController.show(btn, info); });
          btn.addEventListener('blur', () => { clearCrosshair(); tooltipController.hide(); });
          btn.addEventListener('keydown', (e) => {
            let nr = rIdx, nc = cIdx;
            if (e.key === 'ArrowRight') nc = Math.min(cols.length - 1, cIdx + 1);
            else if (e.key === 'ArrowLeft') nc = Math.max(0, cIdx - 1);
            else if (e.key === 'ArrowDown') nr = Math.min(rows.length - 1, rIdx + 1);
            else if (e.key === 'ArrowUp') nr = Math.max(0, rIdx - 1);
            else if (e.key === 'Home') nc = 0;
            else if (e.key === 'End') nc = cols.length - 1;
            else return;
            e.preventDefault();
            btn.setAttribute('tabindex', '-1');
            const nextBtn = cellMatrix[nr][nc];
            nextBtn.setAttribute('tabindex', '0');
            nextBtn.focus();
          });
          rowBtns.push(btn);
          return el('td', { class: isAvg ? 'hm-global-col' : '' }, btn);
        })
      ]);
      cellMatrix.push(rowBtns);
      return tr;
    }));

    function highlightCrosshair(tr: number, tc: number) {
      cellMatrix.forEach((row, rIdx) => row.forEach((b, cIdx) => {
        b.classList.toggle('is-dim', rIdx !== tr && cIdx !== tc);
      }));
    }
    function clearCrosshair() {
      cellMatrix.forEach(row => row.forEach(b => b.classList.remove('is-dim')));
    }

    table.appendChild(thead);
    table.appendChild(tbody);
    scrollWrap.appendChild(table);
    host.innerHTML = '';
    host.appendChild(scrollWrap);
    host.appendChild(el('p', { class: 'mono-meta hm-mobile-cue', text: 'Deslize horizontalmente para ver todos os meses →' }));
    updateThresholdCount();
  }

  function updateThresholdCount() {
    let count = 0;
    const btns = host.querySelectorAll<HTMLButtonElement>('.hm-cell-btn');
    btns.forEach(b => {
      const val = parseFloat(b.getAttribute('data-val') || '0');
      const pass = val >= threshold;
      b.classList.toggle('is-below', !pass);
      if (pass) count++;
    });
    liveCount.textContent = `${count} de ${btns.length} células`;
  }

  slider.addEventListener('input', () => {
    threshold = parseInt(slider.value, 10);
    threshValEl.textContent = String(threshold);
    updateThresholdCount();
  });

  draw();
}

/* §08A 10×10 Waffle + Rotated Giant Stat */
function renderWaffle() {
  const host = document.getElementById('chart08a')!;
  const statHost = document.getElementById('waffleRotStat')!;
  const unitTextEl = document.getElementById('waffleUnitText')!;
  let segment = 'Não operacional';
  let statControl: { anchor: HTMLElement; numText: HTMLSpanElement } | null = null;

  function renderStat(val: number) {
    if (!statControl) {
      const anchor = el('div', { class: 'rot-num-anchor' });
      const numText = el('span', { class: 'rot-num-text is-active', text: `${val}%` });
      anchor.appendChild(numText);
      statHost.innerHTML = '';
      statHost.appendChild(anchor);
      statControl = { anchor, numText };
    } else {
      const newStr = `${val}%`;
      if (statControl.numText.textContent === newStr) return;
      if (REDUCED_MOTION) {
        statControl.numText.textContent = newStr;
        return;
      }
      const oldEl = statControl.numText;
      oldEl.classList.remove('is-active');
      oldEl.classList.add('is-exiting');
      const fresh = el('span', { class: 'rot-num-text is-entering', text: newStr });
      statControl.anchor.appendChild(fresh);
      void fresh.offsetWidth;
      fresh.classList.remove('is-entering');
      fresh.classList.add('is-active');
      statControl.numText = fresh;
      window.setTimeout(() => { if (oldEl.parentNode === statControl!.anchor) oldEl.remove(); }, 620);
    }
  }

  const svgEl = svg('svg', {
    style: 'width:100%;max-width:260px;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'waffleTitle waffleDesc'
  });
  svgEl.appendChild(svg('title', { id: 'waffleTitle', text: 'Grade proporcional 10×10 de cobertura e composição' }));
  svgEl.appendChild(svg('desc', { id: 'waffleDesc', text: 'Matriz de 100 blocos mostrando a composição das receitas não operacionais, cobertura do aluguel, reembolso de energia e custos diretos.' }));

  const defs = svg('defs');
  const pat = svg('pattern', {
    id: 'waffle-hatch', width: 5, height: 5,
    patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'
  });
  pat.appendChild(svg('rect', { width: 5, height: 5, fill: 'var(--paper)' }));
  pat.appendChild(svg('line', { x1: 0, y1: 0, x2: 0, y2: 5, stroke: 'var(--violet)', 'stroke-width': 2 }));
  defs.appendChild(pat);
  svgEl.appendChild(defs);

  const cellsG = svg('g');
  const hitG = svg('g');
  svgEl.appendChild(cellsG);
  svgEl.appendChild(hitG);
  const legendDiv = el('div', { class: 'hm-ramp' });
  host.innerHTML = '';
  host.appendChild(svgEl);
  host.appendChild(legendDiv);

  const cellSize = 20;
  const gap = 4;
  const step = cellSize + gap;
  const gridSize = 10 * step - gap;
  svgEl.setAttribute('viewBox', `0 0 ${gridSize} ${gridSize}`);

  const cells: SVGRectElement[] = [];
  for (let c = 0; c < 10; c++) {
    for (let r = 0; r < 10; r++) {
      const yRow = 9 - r;
      const rect = svg('rect', {
        x: c * step, y: yRow * step,
        width: cellSize, height: cellSize,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1,
        style: 'transition:fill 120ms linear, stroke 120ms linear;'
      });
      cellsG.appendChild(rect);
      cells.push(rect);
    }
  }

  const capApi = renderFigureCaption('cap08a', {
    fig: 'FIG. 08A',
    caption: 'Proporção em grade 10×10 (100 unidades) para receitas não operacionais, cobertura de aluguel/energia e custos diretos.',
    cols: [
      { label: 'Recorte ativo', num: false },
      { label: 'Componente', num: false },
      { label: 'Valor (R$)', num: true },
      { label: 'Proporção', num: true }
    ],
    getRows: () => DATA.waffle[segment].parts
      .filter(p => p.val > 0)
      .map(p => [segment, p.label, fmtBRL(p.amount), `${p.val} %`])
  });

  function applySegment(animateSeq = false) {
    const d = DATA.waffle[segment];
    renderStat(d.stat);
    unitTextEl.textContent = d.unitText;

    const p0 = d.parts[0].val;
    const p1 = d.parts[1].val;

    cells.forEach((rect, idx) => {
      const delay = animateSeq && !REDUCED_MOTION ? idx * 5 : 0;
      const run = () => {
        if (idx < p0) {
          rect.setAttribute('fill', 'var(--violet)');
          rect.setAttribute('stroke', 'var(--violet)');
        } else if (idx < p0 + p1) {
          rect.setAttribute('fill', 'url(#waffle-hatch)');
          rect.setAttribute('stroke', 'var(--violet)');
        } else {
          rect.setAttribute('fill', 'var(--paper)');
          rect.setAttribute('stroke', 'var(--ink-3)');
        }
      };
      if (delay > 0) window.setTimeout(run, delay);
      else run();
    });

    hitG.innerHTML = '';
    const summaryHit = svg('rect', {
      x: 0, y: 0, width: gridSize, height: gridSize,
      fill: 'transparent', tabindex: 0, role: 'img',
      'aria-label': `${segment}: ${d.parts.filter(p => p.val > 0).map(p => `${p.label} ${p.val}%`).join(', ')}`,
      style: 'cursor:pointer;'
    });
    const info = {
      cat: segment,
      val: `${d.stat}% destaque`,
      sub: d.parts.filter(p => p.val > 0).map(p => `${p.label}: ${p.val}% (${fmtK(p.amount, 1)})`).join(' · ')
    };
    summaryHit.addEventListener('pointerenter', (e) => tooltipController.show(summaryHit, info, e));
    summaryHit.addEventListener('pointermove', (e) => tooltipController.show(summaryHit, info, e));
    summaryHit.addEventListener('pointerleave', tooltipController.hide);
    summaryHit.addEventListener('focus', () => tooltipController.show(summaryHit, info));
    summaryHit.addEventListener('blur', tooltipController.hide);
    hitG.appendChild(summaryHit);

    legendDiv.innerHTML = '';
    d.parts.forEach((p, idx) => {
      if (p.val <= 0) return;
      let box: Node;
      if (idx === 1) {
        box = svg('svg', { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': 'true' }, [
          svg('rect', { x: 0.5, y: 0.5, width: 11, height: 11, fill: 'var(--paper)', stroke: 'var(--violet)', 'stroke-width': 1 }),
          svg('line', { x1: 0, y1: 6, x2: 6, y2: 0, stroke: 'var(--violet)', 'stroke-width': 1.5 }),
          svg('line', { x1: 0, y1: 12, x2: 12, y2: 0, stroke: 'var(--violet)', 'stroke-width': 1.5 }),
          svg('line', { x1: 6, y1: 12, x2: 12, y2: 6, stroke: 'var(--violet)', 'stroke-width': 1.5 })
        ]);
      } else {
        box = el('span', {
          class: 'hm-ramp-box',
          style: idx === 0
            ? 'background:var(--violet);border:1px solid var(--violet);width:12px;height:12px;'
            : 'background:var(--paper);border:1px solid var(--ink-3);width:12px;height:12px;'
        });
      }
      legendDiv.appendChild(el('span', { class: 'hm-ramp-item' }, [box, document.createTextNode(`${p.label} ${p.val}%`)]));
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-waffle-seg]').forEach(btn => {
    btn.addEventListener('click', () => {
      segment = btn.getAttribute('data-waffle-seg') || 'Não operacional';
      document.querySelectorAll('[data-waffle-seg]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      applySegment(true);
      capApi.refreshTable();
    });
  });

  applySegment(false);
}

/* §08B Diverging Monthly Balance Bars (Resultado Líquido vs Resultado Operacional) */
function renderDivergingResults() {
  const host = document.getElementById('chart08b')!;
  let metric: 'resLiq' | 'resOp' = 'resLiq';
  let sortMode: 'chrono' | 'value' = 'chrono';
  let revealed = REDUCED_MOTION;

  const svgEl = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'divTitle divDesc'
  });
  svgEl.appendChild(svg('title', { id: 'divTitle', text: 'Barras divergentes do resultado mensal (Jan–Nov/2026)' }));
  svgEl.appendChild(svg('desc', { id: 'divDesc', text: 'Barras divergentes centradas em R$ 0 comparando meses deficitários à esquerda e superavitários à direita.' }));

  const rowsG = svg('g');
  svgEl.appendChild(rowsG);
  const legendDiv = el('div', { class: 'hm-ramp', style: 'margin-top:0;margin-bottom:var(--s-3);' }, [
    el('span', { class: 'hm-ramp-item' }, [
      el('span', { class: 'hm-ramp-box', style: 'background:var(--vermilion);' }),
      document.createTextNode('Déficit mensal (< R$ 0)')
    ]),
    el('span', { class: 'hm-ramp-item' }, [
      el('span', { class: 'hm-ramp-box', style: 'background:var(--violet);' }),
      document.createTextNode('Superávit mensal (> R$ 0)')
    ])
  ]);
  host.innerHTML = '';
  host.appendChild(legendDiv);
  host.appendChild(svgEl);

  function getSorted() {
    const list = [...DATA.monthlyResults];
    if (sortMode === 'value') {
      list.sort((a, b) => b[metric] - a[metric]);
    }
    return list;
  }

  const capApi = renderFigureCaption('cap08b', {
    fig: 'FIG. 08B',
    caption: 'Balanço mensal divergente centrado em R$ 0: alterne entre Resultado Líquido e Resultado Operacional puro.',
    cols: [
      { label: 'Mês', num: false },
      { label: 'Res. Operacional', num: true },
      { label: 'Não Operacional', num: true },
      { label: 'Res. Líquido', num: true }
    ],
    getRows: () => getSorted().map(d => [
      d.full,
      fmtBRLSigned(d.resOp),
      fmtBRLSigned(d.resNaoOp),
      fmtBRLSigned(d.resLiq)
    ])
  });

  function layout() {
    const w = Math.max(280, host.clientWidth || 540);
    const labelW = 46;
    const valPad = 56;
    const plotL = labelW + valPad;
    const plotR = w - valPad;
    const maxAbs = 30000;
    const zeroX = scaleLinear(-maxAbs, maxAbs, plotL, plotR)(0);
    const xScale = scaleLinear(-maxAbs, maxAbs, plotL, plotR);

    const rows = getSorted();
    const rH = 30;
    const topPad = 12;
    const totalH = topPad + rows.length * rH + 22;
    svgEl.setAttribute('viewBox', `0 0 ${w} ${totalH}`);
    rowsG.innerHTML = '';

    // Gridlines at -20k, -10k, 0, +10k, +20k
    [-20000, -10000, 0, 10000, 20000].forEach(t => {
      const gx = xScale(t);
      rowsG.appendChild(svg('line', {
        x1: gx, x2: gx, y1: topPad - 4, y2: totalH - 18,
        stroke: t === 0 ? 'var(--ink)' : 'var(--rule)',
        'stroke-width': t === 0 ? 1.5 : 1
      }));
      rowsG.appendChild(svg('text', {
        x: gx, y: totalH - 4, 'text-anchor': 'middle', class: 'svg-micro',
        text: t === 0 ? 'R$ 0' : `${t > 0 ? '+' : '−'}${Math.abs(t) / 1000}k`
      }));
    });

    rows.forEach((row, rIdx) => {
      const yTop = topPad + rIdx * rH;
      const barH = 18;
      const barY = yTop + 4;
      const val = row[metric];
      const pos = val >= 0;
      const xEnd = xScale(val);
      const bx = pos ? zeroX : xEnd;
      const bw = Math.max(2, Math.abs(xEnd - zeroX));

      rowsG.appendChild(svg('text', {
        x: 0, y: barY + 13, class: 'svg-label', style: 'font-size:12px;', text: row.month
      }));

      const rect = svg('rect', {
        x: bx, y: barY, width: bw, height: barH,
        fill: pos ? 'var(--violet)' : 'var(--vermilion)',
        tabindex: 0, role: 'img',
        'aria-label': `${row.full}: ${metric === 'resLiq' ? 'Resultado Líquido' : 'Resultado Operacional'} ${fmtBRLSigned(val)}`,
        style: `cursor:pointer;transform-origin:${zeroX}px ${barY + barH / 2}px;transform:scaleX(${revealed ? 1 : 0});transition:transform var(--d-3) var(--ease-out);transition-delay:${REDUCED_MOTION ? 0 : rIdx * 30}ms;`
      });

      const info = {
        cat: `${row.full} · ${metric === 'resLiq' ? 'Resultado Líquido' : 'Resultado Operacional'}`,
        val: fmtBRLSigned(val),
        sub: `Op: ${fmtK(row.resOp, 1, true)} · Não Op: ${fmtK(row.resNaoOp, 1, true)} · Líq: ${fmtK(row.resLiq, 1, true)}`
      };
      rect.addEventListener('pointerenter', (e) => tooltipController.show(rect, info, e));
      rect.addEventListener('pointermove', (e) => tooltipController.show(rect, info, e));
      rect.addEventListener('pointerleave', tooltipController.hide);
      rect.addEventListener('focus', () => tooltipController.show(rect, info));
      rect.addEventListener('blur', tooltipController.hide);
      rowsG.appendChild(rect);

      rowsG.appendChild(svg('text', {
        x: pos ? xEnd + 6 : xEnd - 6,
        y: barY + 13,
        'text-anchor': pos ? 'start' : 'end',
        class: 'svg-micro',
        style: `fill:${pos ? 'var(--violet-ink)' : 'var(--vermilion-ink)'};font-weight:500;`,
        text: `${val >= 0 ? '+' : '−'}${fmt(Math.abs(val) / 1000, 1)}k`
      }));
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-div-metric]').forEach(btn => {
    btn.addEventListener('click', () => {
      metric = btn.getAttribute('data-div-metric') as typeof metric;
      document.querySelectorAll('[data-div-metric]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      layout();
      capApi.refreshTable();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-likert-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      sortMode = btn.getAttribute('data-likert-sort') as typeof sortMode;
      document.querySelectorAll('[data-likert-sort]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      layout();
      capApi.refreshTable();
    });
  });

  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(host);
  layout();

  return {
    reveal: () => {
      revealed = true;
      layout();
    }
  };
}

/* §09 Scatter Plot + Live OLS Break-Even Regression */
function renderScatter() {
  const host = document.getElementById('chart09')!;
  const chipsHost = document.getElementById('scatterSectors')!;
  const minSlider = document.getElementById('scatterMinScore') as HTMLInputElement;
  const minValEl = document.getElementById('scatterMinVal')!;
  const trendToggle = document.getElementById('scatterTrendToggle') as HTMLInputElement;
  const slopeReadout = document.getElementById('scatterSlopeReadout')!;
  const r2Readout = document.getElementById('scatterR2Readout')!;
  const breakevenReadout = document.getElementById('scatterBreakevenReadout')!;
  const dynamicSlopeSpan = document.querySelector<HTMLElement>('[data-slope]');

  const quarters = DATA.scatter.quarters;
  const points = DATA.scatter.points;
  const activeQuarters = new Set(quarters.map(q => q.name));
  let minSales = 55;
  let showTrend = true;
  let yMode: 'resLiq' | 'resOp' = 'resLiq';

  const qMap = Object.fromEntries(quarters.map(q => [q.name, q]));

  quarters.forEach(q => {
    const swatchCls = q.name === '4º Trim*' ? 'legend-swatch legend-swatch--ink' : 'legend-swatch';
    const chip = el('button', {
      type: 'button',
      class: 'seg-btn',
      'aria-pressed': 'true'
    }, [
      el('span', { class: swatchCls, style: `background:${q.color};border-radius:${q.shape === 'circle' ? '50%' : '0'};` }),
      el('span', { text: q.name })
    ]);
    chip.addEventListener('click', () => {
      if (activeQuarters.has(q.name) && activeQuarters.size === 1) return;
      if (activeQuarters.has(q.name)) activeQuarters.delete(q.name);
      else activeQuarters.add(q.name);
      chip.setAttribute('aria-pressed', String(activeQuarters.has(q.name)));
      layout();
      capApi.refreshTable();
    });
    chipsHost.appendChild(chip);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-scatter-y]').forEach(btn => {
    btn.addEventListener('click', () => {
      yMode = btn.getAttribute('data-scatter-y') as typeof yMode;
      document.querySelectorAll('[data-scatter-y]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      layout();
      capApi.refreshTable();
    });
  });

  const svgEl = svg('svg', {
    style: 'width:100%;height:auto;display:block;overflow:visible;',
    role: 'group',
    'aria-labelledby': 'scatTitle scatDesc'
  });
  svgEl.appendChild(svg('title', { id: 'scatTitle', text: 'Dispersão e regressão OLS: Vendas brutas vs Resultado mensal' }));
  svgEl.appendChild(svg('desc', { id: 'scatDesc', text: 'Gráfico de dispersão dos 11 meses de 2026 com linha de regressão linear OLS e ponto de equilíbrio dinâmico.' }));

  const gridG = svg('g');
  const trendLine = svg('line', {
    stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4',
    style: 'transition:opacity 180ms var(--ease-std);'
  });
  const ptsG = svg('g');
  svgEl.appendChild(gridG);
  svgEl.appendChild(trendLine);
  svgEl.appendChild(ptsG);
  host.innerHTML = '';
  host.appendChild(svgEl);

  function isVisible(p: typeof points[number]) {
    return activeQuarters.has(p.quarter) && p.vendas >= minSales;
  }

  const capApi = renderFigureCaption('cap09', {
    fig: 'FIG. 09',
    caption: 'Correlação entre vendas brutas mensais (eixo X) e resultado mensal (eixo Y) nos 11 meses de 2026 com regressão OLS.',
    cols: [
      { label: 'Mês', num: false },
      { label: 'Trimestre', num: false },
      { label: 'Vendas (R$ mil)', num: true },
      { label: 'Res. Operacional (k)', num: true },
      { label: 'Res. Líquido (k)', num: true }
    ],
    getRows: () => points.filter(isVisible).map(p => [
      p.full, p.quarter, fmt(p.vendas, 2), `${p.resOp >= 0 ? '+' : '−'}${fmt(Math.abs(p.resOp), 2)}`, `${p.resLiq >= 0 ? '+' : '−'}${fmt(Math.abs(p.resLiq), 2)}`
    ])
  });

  function computeOLS(pts: typeof points) {
    const n = pts.length;
    if (n < 2) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(p => {
      const y = p[yMode];
      sx += p.vendas; sy += y;
      sxx += p.vendas * p.vendas;
      sxy += p.vendas * y;
    });
    const mx = sx / n, my = sy / n;
    const den = sxx - n * mx * mx;
    if (Math.abs(den) < 1e-9) return null;
    const slope = (sxy - n * mx * my) / den;
    const intercept = my - slope * mx;
    let ssRes = 0, ssTot = 0;
    pts.forEach(p => {
      const y = p[yMode];
      const pred = slope * p.vendas + intercept;
      ssRes += (y - pred) ** 2;
      ssTot += (y - my) ** 2;
    });
    const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;
    const breakeven = Math.abs(slope) > 0.001 ? -intercept / slope : null;
    return { slope, intercept, r2, breakeven };
  }

  function shapeNode(shape: string, cx: number, cy: number, color: string, active: boolean) {
    const fill = active ? color : 'var(--neutral-data)';
    if (shape === 'circle') return svg('circle', { cx, cy, r: 6, fill });
    if (shape === 'square') return svg('rect', { x: cx - 5.5, y: cy - 5.5, width: 11, height: 11, fill });
    if (shape === 'triangle') return svg('polygon', { points: `${cx},${cy - 7} ${cx + 6.5},${cy + 5} ${cx - 6.5},${cy + 5}`, fill });
    return svg('polygon', { points: `${cx},${cy - 7} ${cx + 7},${cy} ${cx},${cy + 7} ${cx - 7},${cy}`, fill });
  }

  function layout() {
    const w = Math.max(280, host.clientWidth || 540);
    const h = 368;
    const padL = 50, padR = 22, padT = 24, padB = 42;
    const xScale = scaleLinear(55, 120, padL, w - padR);
    const yScale = scaleLinear(-22, 34, h - padB, padT);

    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    gridG.innerHTML = '';
    ptsG.innerHTML = '';

    [-20, -10, 0, 10, 20, 30].forEach(tick => {
      const y = yScale(tick);
      gridG.appendChild(svg('line', {
        x1: padL, y1: y, x2: w - padR, y2: y,
        stroke: tick === 0 ? 'var(--ink)' : 'var(--rule)',
        'stroke-width': tick === 0 ? 1.5 : 1,
        'stroke-dasharray': tick === 0 ? '4 3' : null
      }));
      gridG.appendChild(svg('text', {
        x: padL - 8, y: y + 4, 'text-anchor': 'end', class: 'svg-micro',
        text: tick === 0 ? 'R$ 0' : `${tick > 0 ? '+' : '−'}${Math.abs(tick)}k`
      }));
    });

    [60, 70, 80, 90, 100, 110, 120].forEach(tick => {
      const x = xScale(tick);
      gridG.appendChild(svg('line', {
        x1: x, y1: padT, x2: x, y2: h - padB,
        stroke: 'var(--rule)', 'stroke-width': 1
      }));
      gridG.appendChild(svg('text', {
        x, y: h - 22, 'text-anchor': 'middle', class: 'svg-micro', text: `${tick}k`
      }));
    });

    gridG.appendChild(svg('text', {
      x: padL, y: 12, class: 'svg-micro',
      text: yMode === 'resLiq' ? 'Resultado Líquido (R$ mil)' : 'Resultado Operacional (R$ mil)'
    }));
    gridG.appendChild(svg('text', { x: w - padR, y: h - 4, 'text-anchor': 'end', class: 'svg-micro', text: 'Vendas brutas mensais (R$ mil) →' }));

    const visiblePts = points.filter(isVisible);
    const ols = computeOLS(visiblePts);

    if (ols && showTrend) {
      const xs = visiblePts.map(p => p.vendas);
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      trendLine.setAttribute('x1', String(xScale(x0)));
      trendLine.setAttribute('y1', String(yScale(ols.slope * x0 + ols.intercept)));
      trendLine.setAttribute('x2', String(xScale(x1)));
      trendLine.setAttribute('y2', String(yScale(ols.slope * x1 + ols.intercept)));
      trendLine.style.opacity = '1';
    } else {
      trendLine.style.opacity = '0';
    }

    if (ols) {
      const sign = ols.slope >= 0 ? '+' : '−';
      slopeReadout.textContent = `${sign}R$ ${fmt(Math.abs(ols.slope), 2)} por R$ 1`;
      r2Readout.textContent = `R² ${fmt(ols.r2, 2)}`;
      breakevenReadout.textContent = ols.breakeven && ols.breakeven > 0 && ols.breakeven < 300
        ? `R$ ${fmt(ols.breakeven, 1)} mil/mês`
        : '—';
      if (dynamicSlopeSpan) dynamicSlopeSpan.textContent = `R$ ${fmt(Math.abs(ols.slope), 2)}`;
    } else {
      slopeReadout.textContent = 'Pontos insuficientes';
      r2Readout.textContent = 'R² —';
      breakevenReadout.textContent = '—';
    }

    const activeNodes: { g: SVGGElement; cx: number; cy: number }[] = [];

    points.forEach(p => {
      const cx = xScale(p.vendas);
      const cy = yScale(p[yMode]);
      const active = isVisible(p);
      const spec = qMap[p.quarter];

      const g = svg('g', {
        style: `opacity:${active ? 1 : 0.35};cursor:pointer;`,
        tabindex: active ? 0 : -1,
        role: 'img',
        'aria-label': `${p.full} (${p.quarter}): vendas R$ ${fmt(p.vendas, 1)} mil, ${yMode === 'resLiq' ? 'resultado líquido' : 'resultado operacional'} ${fmtK(p[yMode] * 1000, 1, true)}`
      });
      g.appendChild(svg('circle', { cx, cy, r: 14, fill: 'transparent' }));
      g.appendChild(shapeNode(spec.shape, cx, cy, spec.color, active));
      g.appendChild(svg('text', {
        x: cx + 9, y: cy + 4, class: 'svg-micro',
        style: `pointer-events:none;fill:${active ? 'var(--ink)' : 'var(--ink-3)'};`,
        text: p.month
      }));

      const info = {
        cat: `${p.full} · ${p.quarter}`,
        val: `${fmtK(p[yMode] * 1000, 1, true)} (${yMode === 'resLiq' ? 'Líquido' : 'Operacional'})`,
        sub: `Vendas: R$ ${fmt(p.vendas, 1)} mil${active ? '' : ' (fora do filtro)'}`
      };
      g.addEventListener('pointerenter', (e) => tooltipController.show(g, info, e));
      g.addEventListener('pointermove', (e) => tooltipController.show(g, info, e));
      g.addEventListener('pointerleave', tooltipController.hide);
      g.addEventListener('focus', () => tooltipController.show(g, info));
      g.addEventListener('blur', tooltipController.hide);

      if (active) {
        const entry = { g, cx, cy };
        activeNodes.push(entry);
        g.addEventListener('keydown', (e) => {
          let dirX = 0, dirY = 0;
          if (e.key === 'ArrowRight') dirX = 1;
          else if (e.key === 'ArrowLeft') dirX = -1;
          else if (e.key === 'ArrowDown') dirY = 1;
          else if (e.key === 'ArrowUp') dirY = -1;
          else return;
          e.preventDefault();
          let best: typeof entry | null = null;
          let bestScore = Infinity;
          activeNodes.forEach(cand => {
            if (cand === entry) return;
            const dx = cand.cx - entry.cx;
            const dy = cand.cy - entry.cy;
            const proj = dx * dirX + dy * dirY;
            if (proj <= 1) return;
            const perp = Math.abs(dx * dirY - dy * dirX);
            const dist = proj + perp * 1.8;
            if (dist < bestScore) { bestScore = dist; best = cand; }
          });
          if (best) (best as typeof entry).g.focus();
        });
      }

      ptsG.appendChild(g);
    });
  }

  minSlider.addEventListener('input', () => {
    minSales = parseInt(minSlider.value, 10);
    minValEl.textContent = String(minSales);
    layout();
    capApi.refreshTable();
  });
  trendToggle.addEventListener('change', () => {
    showTrend = trendToggle.checked;
    layout();
  });

  const ro = new ResizeObserver(() => requestAnimationFrame(layout));
  ro.observe(host);
  layout();
}

/* §10A Compact Closing Bars */
function initClosingBars() {
  const host = document.getElementById('chart10a')!;
  const cb = DATA.closingBars;
  const bars = renderRotatedBars(host, {
    labels: cb.labels,
    colors: cb.colors,
    onColors: ['var(--on-vermilion)', 'var(--on-violet)', 'var(--on-magenta)'],
    values: cb.values
  }, {
    maxVal: cb.maxAll,
    compact: true,
    ariaLabel: 'Síntese percentual do destino das entradas totais de 2026',
    getTooltip: (idx, val) => ({
      cat: `Acumulado Jan–Nov/26 · ${cb.labels[idx]}`,
      val: `${val} %`,
      sub: `${fmtBRL(cb.amounts[idx])} de ${fmtBRL(DATA.totalEntradas)} em entradas totais`
    })
  });

  renderFigureCaption('cap10a', {
    fig: 'FIG. 10A',
    caption: 'Síntese em três blocos da destinação das entradas totais (R$ 1.076.119,11) no acumulado Jan–Nov/2026.',
    cols: [
      { label: 'Bloco', num: false },
      { label: 'Acumulado (R$)', num: true },
      { label: 'Participação', num: true }
    ],
    rows: cb.labels.map((l, i) => [l, fmtBRL(cb.amounts[i]), `${cb.values[i]} %`])
  });

  return bars;
}

/* §10B Full 74-Account Interactive DRE Ledger + Expandable Monthly Row + CSV Export */
function renderLedgerTable() {
  const host = document.getElementById('chart10b')!;
  const searchInput = document.getElementById('marketSearch') as HTMLInputElement;
  const countEl = document.getElementById('marketCount')!;
  const csvBtn = document.getElementById('downloadCsvBtn')!;
  const hideSubtotalsChk = document.getElementById('hideSubtotalsToggle') as HTMLInputElement;

  let searchQuery = '';
  let groupFilter = 'Todas';
  let hideSubtotals = false;
  type LedgerSortCol = 'id' | 'name' | 'group' | 'total' | 'avg' | 'deltaPct';
  let sortCol: LedgerSortCol = 'id';
  let sortDir: 'asc' | 'desc' = 'asc';
  let expandedId: number | null = null;
  let debounceTimer: number | null = null;

  const cols: { key: LedgerSortCol | 'trend'; label: string; num: boolean; nosort?: boolean }[] = [
    { key: 'name', label: 'Conta / Categoria', num: false },
    { key: 'group', label: 'Grupo DRE', num: false },
    { key: 'total', label: 'Total Jan–Nov (R$)', num: true },
    { key: 'avg', label: 'Média mensal', num: true },
    { key: 'deltaPct', label: '2º vs 1º Sem.', num: true },
    { key: 'trend', label: 'Série Jan–Nov', num: false, nosort: true }
  ];

  function getFilteredSorted(): AccountRow[] {
    const q = searchQuery.trim().toLowerCase();
    return DATA.accounts
      .filter(a => !hideSubtotals || !a.isSubtotal)
      .filter(a => groupFilter === 'Todas' || a.group === groupFilter)
      .filter(a => !q || a.name.toLowerCase().includes(q) || a.sub.toLowerCase().includes(q) || a.group.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortCol === 'id') return sortDir === 'asc' ? a.id - b.id : b.id - a.id;
        if (sortCol === 'name' || sortCol === 'group') {
          const cmp = a[sortCol].localeCompare(b[sortCol], 'pt-BR');
          return sortDir === 'asc' ? cmp : -cmp;
        }
        if (sortCol === 'deltaPct') {
          const av = a.deltaPct ?? -999999;
          const bv = b.deltaPct ?? -999999;
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        const av = Math.abs(a[sortCol]);
        const bv = Math.abs(b[sortCol]);
        return sortDir === 'asc' ? av - bv : bv - av;
      });
  }

  function makeSparkline(vals: number[], isExpense: boolean) {
    const w = 104, h = 24, pad = 3;
    const plotted = isExpense ? vals.map(Math.abs) : vals;
    const minV = Math.min(...plotted, 0);
    const maxV = Math.max(...plotted, minV + 1);
    const xS = scaleLinear(0, plotted.length - 1, pad, w - pad - 3);
    const yS = scaleLinear(minV, maxV, h - pad, pad);
    const pts = plotted.map((v, i) => `${xS(i).toFixed(1)},${yS(v).toFixed(1)}`).join(' ');
    const lx = xS(plotted.length - 1);
    const ly = yS(plotted[plotted.length - 1]);
    const color = isExpense ? 'var(--vermilion)' : 'var(--violet)';
    return svg('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true', style: 'display:block;' }, [
      svg('polyline', { fill: 'none', stroke: color, 'stroke-width': 1.5, points: pts }),
      svg('circle', { cx: lx, cy: ly, r: 2.5, fill: color })
    ]);
  }

  function draw() {
    const rows = getFilteredSorted();
    countEl.textContent = `Exibindo ${rows.length} de ${DATA.accounts.length} contas · clique em uma linha para abrir os 11 meses`;

    if (rows.length === 0) {
      const empty = el('div', { class: 'empty-state' }, [
        el('span', { text: `Nenhuma conta encontrada para "${searchQuery.trim() || groupFilter}".` }),
        el('button', { type: 'button', class: 'fig-table-btn', text: 'Limpar filtros' })
      ]);
      empty.querySelector('button')!.addEventListener('click', () => {
        searchQuery = '';
        searchInput.value = '';
        groupFilter = 'Todas';
        hideSubtotals = false;
        hideSubtotalsChk.checked = false;
        document.querySelectorAll('[data-mregion]').forEach(b =>
          b.setAttribute('aria-pressed', String(b.getAttribute('data-mregion') === 'Todas'))
        );
        draw();
      });
      host.innerHTML = '';
      host.appendChild(empty);
      return;
    }

    const scrollRegion = el('div', {
      class: 'market-table-scroll',
      tabindex: 0,
      role: 'region',
      'aria-label': 'Plano de contas financeiro completo Vet Life 2026'
    });

    const thead = el('thead', {}, el('tr', {}, cols.map(c => {
      if (c.nosort) return el('th', { scope: 'col', text: c.label });
      const sorted = sortCol === c.key;
      const ariaSort = sorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      const btn = el('button', {
        type: 'button',
        class: 'sort-btn',
        html: `${c.label} <span aria-hidden="true">${sorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}</span>`
      });
      btn.addEventListener('click', () => {
        const key = c.key as typeof sortCol;
        if (sortCol === key) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
        else { sortCol = key; sortDir = (key === 'name' || key === 'group') ? 'asc' : 'desc'; }
        draw();
      });
      return el('th', { class: c.num ? 'is-num' : '', scope: 'col', 'aria-sort': ariaSort }, btn);
    })));

    const trs: HTMLTableRowElement[] = [];
    rows.forEach(a => {
      const isOpen = expandedId === a.id;
      const indentPx = sortCol === 'id' && !hideSubtotals ? a.level * 12 : 0;
      const deltaStr = a.deltaPct === null
        ? '—'
        : `${a.deltaPct >= 0 ? '+' : '−'}${fmt(Math.abs(a.deltaPct), 1)}%`;
      const deltaColor = a.deltaPct === null
        ? 'var(--ink-3)'
        : (a.isExpense ? (a.deltaPct <= 0 ? 'var(--violet-ink)' : 'var(--vermilion-ink)') : (a.deltaPct >= 0 ? 'var(--violet-ink)' : 'var(--vermilion-ink)'));

      const tr = el('tr', {
        class: `ledger-row${a.isSubtotal ? ' is-subtotal' : ''}${isOpen ? ' is-expanded' : ''}`,
        tabindex: 0,
        'aria-expanded': String(isOpen)
      }, [
        el('td', {
          style: `padding-left:${16 + indentPx}px;font-weight:${a.isSubtotal ? 600 : 400};`,
          text: `${isOpen ? '▾ ' : '▸ '}${a.name}`
        }),
        el('td', { style: 'color:var(--ink-2);', text: a.group }),
        el('td', {
          class: 'is-num',
          style: `font-weight:${a.isSubtotal ? 600 : 500};color:${a.total >= 0 ? 'var(--ink)' : 'var(--vermilion-ink)'};`,
          text: fmtBRL(a.total)
        }),
        el('td', { class: 'is-num', text: fmtBRL(a.avg) }),
        el('td', { class: 'is-num', style: `color:${deltaColor};font-weight:500;`, text: deltaStr }),
        el('td', {}, makeSparkline(a.vals, a.isExpense))
      ]);

      const toggleRow = () => {
        expandedId = expandedId === a.id ? null : a.id;
        draw();
      };
      tr.addEventListener('click', toggleRow);
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleRow();
        }
      });
      trs.push(tr);

      if (isOpen) {
        const monthGrid = el('div', { class: 'ledger-month-strip' }, MONTHS_SHORT.map((m, idx) =>
          el('div', { class: 'ledger-month-cell' }, [
            el('span', { class: 'mono-meta', text: `${m}/26` }),
            el('span', {
              class: 'num',
              style: `font-weight:500;font-size:12.5px;color:${a.vals[idx] < 0 ? 'var(--vermilion-ink)' : 'var(--ink)'};`,
              text: fmtBRL(a.vals[idx])
            })
          ])
        ));
        const detailTr = el('tr', { class: 'ledger-detail-row' }, [
          el('td', { colspan: '6' }, monthGrid)
        ]);
        trs.push(detailTr);
      }
    });

    scrollRegion.appendChild(el('table', { class: 'data-table' }, [thead, el('tbody', {}, trs)]));
    host.innerHTML = '';
    host.appendChild(scrollRegion);
  }

  searchInput.addEventListener('input', () => {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      searchQuery = searchInput.value;
      draw();
    }, 120);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-mregion]').forEach(btn => {
    btn.addEventListener('click', () => {
      groupFilter = btn.getAttribute('data-mregion') || 'Todas';
      document.querySelectorAll('[data-mregion]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      draw();
    });
  });

  hideSubtotalsChk.addEventListener('change', () => {
    hideSubtotals = hideSubtotalsChk.checked;
    draw();
  });

  csvBtn.addEventListener('click', () => {
    const rows = getFilteredSorted();
    const header = ['Categoria', 'Grupo', 'Tipo', ...MONTHS_FULL, 'Total', 'Media_Mensal'];
    const fmtCsvNum = (v: number) => `"${fmt(v, 2)}"`;
    const lines = [header.join(',')].concat(rows.map(a => [
      `"${a.name.replace(/"/g, '""')}"`,
      `"${a.group}"`,
      a.isSubtotal ? 'Subtotal' : 'Analitica',
      ...a.vals.map(fmtCsvNum),
      fmtCsvNum(a.total),
      fmtCsvNum(a.avg)
    ].join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vet-life-lancamentos-financeiros-2026.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  draw();
}

/* One-shot Section Reveal + Single Scroll rAF Loop */
function initReveal(callbacks: Record<string, () => void>) {
  const revealEls = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
  const countEls = Array.from(document.querySelectorAll('[data-countup]'));

  if (REDUCED_MOTION) {
    revealEls.forEach(sec => sec.classList.add('is-in'));
    Object.values(callbacks).forEach(fn => { if (typeof fn === 'function') fn(); });
    countEls.forEach(countUp);
    return;
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const sec = entry.target as HTMLElement;
      sec.classList.add('is-in');
      io.unobserve(sec);
      const id = sec.id;
      if (callbacks[id]) callbacks[id]();
      sec.querySelectorAll('[data-countup]').forEach(countUp);
    });
  }, { threshold: 0.16, rootMargin: '0px 0px -8% 0px' });

  revealEls.forEach(s => io.observe(s));
}

function initScrollLoop(onRegScroll: (secEl: HTMLElement) => void) {
  const progressBar = document.getElementById('scrollProgress')!;
  const sec05 = document.getElementById('s05');
  let ticking = false;

  function frame() {
    ticking = false;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    progressBar.style.transform = `scaleX(${p.toFixed(4)})`;
    if (onRegScroll && sec05) onRegScroll(sec05);
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(frame);
    }
  }, { passive: true });
  frame();
}

/* Theme Control Panel (7 WCAG 2.2 AA Themes) */
const THEMES = [
  { id: 'lavender-press', name: 'Lavender Press', desc: 'Edição editorial: cabeçalho violeta, papel lilás e sinal vermelhão.' },
  { id: 'newsprint', name: 'Newsprint', desc: 'Papel jornal quente, barra preta, tintas cobalto e tijolo.' },
  { id: 'night-edition', name: 'Night Edition', desc: 'Modo escuro em grafite com cabeçalho âmbar para leitura prolongada.' },
  { id: 'gazette-mono', name: 'Gazette Mono', desc: 'Preto no branco; escala de cinzas limpa para impressão executiva.' },
  { id: 'swiss-poster', name: 'Swiss Poster', desc: 'Estilo Suíço em vermelho e preto com contraponto azul cobalto.' },
  { id: 'forest-ochre', name: 'Forest & Ochre', desc: 'Verde-floresta, ocre e ferrugem sobre papel aveia.' },
  { id: 'riso-pastel', name: 'Riso Pastel', desc: 'Risografia em duas tintas: magenta vivo e azul médio sobre creme.' }
];

function initThemePanel(pager: ReturnType<typeof initPager>) {
  const STORAGE_KEY = 'folio.theme.v1';
  const DEFAULT_THEME = 'lavender-press';
  const panel = document.getElementById('themePanel') as HTMLDialogElement;
  const inner = document.getElementById('themePanelInner')!;
  const btn = document.getElementById('themePanelBtn')!;
  const closeBtn = document.getElementById('themePanelClose')!;
  const list = document.getElementById('themeList')!;
  const resetBtn = document.getElementById('themeReset') as HTMLButtonElement;
  const storageNote = document.getElementById('themeStorageNote');
  const statusEl = document.getElementById('themeStatus')!;
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  let storageOk = true;
  try {
    const testKey = 'folio.theme.test';
    localStorage.setItem(testKey, '1');
    localStorage.removeItem(testKey);
  } catch (_) {
    storageOk = false;
  }
  if (!storageOk && storageNote) {
    storageNote.textContent = 'Armazenamento local indisponível';
  }

  THEMES.forEach(t => {
    const radio = el('input', { type: 'radio', name: 'theme', value: t.id, class: 'theme-radio' });
    const swatch = el('span', { class: 'theme-swatch', 'data-swatch': t.id, 'aria-hidden': 'true' }, [
      el('span', { class: 'sw-band' }),
      el('span', { class: 'sw-mid' }, [
        el('span', { class: 'sw-line' }),
        el('span', { class: 'sw-bars' }, [el('i'), el('i'), el('i')])
      ]),
      el('span', { class: 'sw-ramp' }, [el('i'), el('i'), el('i'), el('i'), el('i'), el('i')])
    ]);
    const body = el('span', { class: 'theme-opt-body' }, [
      swatch,
      el('span', { class: 'theme-opt-text' }, [
        el('span', { class: 'theme-opt-name', text: t.name }),
        el('span', { class: 'theme-opt-desc', text: t.desc })
      ]),
      el('span', { class: 'theme-opt-mark', 'aria-hidden': 'true' })
    ]);
    list.appendChild(el('label', { class: 'theme-opt' }, [radio, body]));
  });

  const radios = Array.from(list.querySelectorAll<HTMLInputElement>('.theme-radio'));
  let persistTimer: number | null = null;
  let fadeTimer: number | null = null;
  let lastFocus: HTMLElement | null = null;
  let closing = false;

  function syncThemeColorMeta() {
    if (!themeMeta) return;
    const bandColor = getComputedStyle(document.documentElement).getPropertyValue('--band').trim();
    if (bandColor) themeMeta.setAttribute('content', bandColor);
  }

  function applyTheme(id: string, opts: { persist?: boolean; announce?: boolean; remove?: boolean; immediate?: boolean } = {}) {
    const themeObj = THEMES.find(t => t.id === id) || THEMES[0];
    const safeId = themeObj.id;
    document.documentElement.dataset.theme = safeId;
    radios.forEach(r => { r.checked = (r.value === safeId); });
    const isDefault = safeId === DEFAULT_THEME;
    resetBtn.disabled = isDefault;
    resetBtn.setAttribute('aria-disabled', String(isDefault));
    syncThemeColorMeta();

    if (opts.announce !== false) {
      statusEl.textContent = `Tema ativo: ${themeObj.name}`;
    }

    if (opts.persist !== false && storageOk) {
      if (persistTimer) window.clearTimeout(persistTimer);
      persistTimer = window.setTimeout(() => {
        try {
          if (opts.remove) localStorage.removeItem(STORAGE_KEY);
          else localStorage.setItem(STORAGE_KEY, safeId);
        } catch (_) {
          storageOk = false;
          if (storageNote) storageNote.textContent = 'Armazenamento local indisponível';
        }
      }, opts.immediate ? 0 : 150);
    }
  }

  function switchTheme(id: string, opts: { persist?: boolean; announce?: boolean; remove?: boolean; immediate?: boolean; force?: boolean } = {}) {
    const current = document.documentElement.dataset.theme || DEFAULT_THEME;
    if (current === id && !opts.force) return;
    if (REDUCED_MOTION) {
      applyTheme(id, opts);
      return;
    }
    const docWithVT = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (typeof docWithVT.startViewTransition === 'function') {
      try {
        docWithVT.startViewTransition(() => applyTheme(id, opts));
        return;
      } catch (_) {}
    }
    if (fadeTimer) window.clearTimeout(fadeTimer);
    document.documentElement.classList.add('theme-fading');
    applyTheme(id, opts);
    fadeTimer = window.setTimeout(() => {
      document.documentElement.classList.remove('theme-fading');
    }, 450);
  }

  radios.forEach(r => {
    r.addEventListener('change', () => {
      if (r.checked) switchTheme(r.value, { persist: true, announce: true });
    });
  });

  resetBtn.addEventListener('click', () => {
    switchTheme(DEFAULT_THEME, { persist: true, remove: true, immediate: true, announce: true });
  });

  function openPanel() {
    if (panel.open) return;
    closing = false;
    if (pager.isDropdownOpen()) pager.closeDropdown(false);
    tooltipController.hide();
    const ae = document.activeElement;
    lastFocus = (ae && ae !== document.body && ae !== document.documentElement && ae instanceof HTMLElement) ? ae : btn;
    document.documentElement.classList.add('panel-open');
    panel.showModal();
    btn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      panel.classList.add('is-open');
      const checked = panel.querySelector<HTMLInputElement>('.theme-radio:checked') || radios[0];
      if (checked) checked.focus({ preventScroll: true });
    });
  }

  function finishClose() {
    if (!panel.open) return;
    panel.close();
    btn.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('panel-open');
    closing = false;
    const target = (lastFocus && lastFocus !== document.body && document.contains(lastFocus)) ? lastFocus : btn;
    if (target && typeof target.focus === 'function') target.focus();
  }

  function closePanel() {
    if (!panel.open || closing) return;
    closing = true;
    panel.classList.remove('is-open');
    let done = false;
    const onDone = (e: Event) => {
      if (e.target !== panel || done) return;
      done = true;
      panel.removeEventListener('transitionend', onDone);
      finishClose();
    };
    panel.addEventListener('transitionend', onDone);
    window.setTimeout(() => {
      if (!done) {
        done = true;
        panel.removeEventListener('transitionend', onDone);
        finishClose();
      }
    }, REDUCED_MOTION ? 140 : 300);
  }

  btn.addEventListener('click', () => {
    if (panel.open) closePanel();
    else openPanel();
  });
  closeBtn.addEventListener('click', closePanel);

  panel.addEventListener('cancel', (e) => {
    e.preventDefault();
    closePanel();
  });

  panel.addEventListener('click', (e) => {
    if (e.target !== panel) return;
    const rect = inner.getBoundingClientRect();
    const outside = e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
    if (outside) closePanel();
  });

  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const checked = panel.querySelector<HTMLElement>('.theme-radio:checked') || radios[0];
    const lastEl = resetBtn.disabled ? checked : resetBtn;
    if (e.shiftKey) {
      if (document.activeElement === closeBtn) {
        e.preventDefault();
        lastEl.focus();
      }
    } else {
      if (document.activeElement === lastEl) {
        e.preventDefault();
        closeBtn.focus();
      }
    }
  });

  const bandEl = document.querySelector('.band');
  const bandInner = document.querySelector('.band-inner');
  function fitBand() {
    if (!bandEl || !bandInner) return;
    bandEl.classList.remove('band--hide-label', 'band--hide-folio');
    const vw = window.innerWidth;
    if (vw >= 768 && vw <= 1023) {
      if (bandInner.scrollWidth > bandInner.clientWidth) bandEl.classList.add('band--hide-label');
      if (bandInner.scrollWidth > bandInner.clientWidth) bandEl.classList.add('band--hide-folio');
    }
  }
  if (bandInner) {
    new ResizeObserver(() => requestAnimationFrame(fitBand)).observe(bandInner);
    window.addEventListener('resize', () => requestAnimationFrame(fitBand), { passive: true });
    fitBand();
  }

  const initial = document.documentElement.getAttribute('data-theme') || DEFAULT_THEME;
  applyTheme(initial, { persist: false, announce: false });

  return {
    isOpen: () => panel.open,
    open: openPanel,
    close: closePanel
  };
}

/* §11A Audit DRE Before vs After (Jan–Out 2026) */
function renderAuditComparison() {
  const host = document.getElementById('chart11a');
  if (!host) return;
  const rows = DATA.audit.dreComparison;

  const W = 620;
  const padL = 176;
  const padR = 78;
  const padT = 36;
  const padB = 34;
  const rowH = 54;
  const H = padT + rows.length * rowH + padB;

  const minVal = -500;
  const maxVal = 1000;
  const xScale = scaleLinear(minVal, maxVal, padL, W - padR);
  const zeroX = xScale(0);

  const root = svg('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': 'Comparação da DRE Jan–Out/2026 antes e depois dos ajustes da auditoria ADR Contabilidade'
  });

  // Legend top
  const legG = svg('g', { transform: `translate(${padL}, 14)` });
  legG.appendChild(svg('rect', { x: 0, y: -8, width: 12, height: 10, fill: 'var(--neutral-data)', stroke: 'var(--ink-3)', 'stroke-width': 1 }));
  legG.appendChild(svg('text', { x: 17, y: 1, class: 'svg-label-sm', text: 'Antes da auditoria (PDF ADR)' }));
  legG.appendChild(svg('rect', { x: 204, y: -8, width: 12, height: 10, fill: 'var(--violet)' }));
  legG.appendChild(svg('text', { x: 221, y: 1, class: 'svg-label-sm', text: 'Depois (DRE ajustada, Jan–Out)' }));
  root.appendChild(legG);

  // Vertical gridlines
  [-400, -200, 0, 200, 400, 600, 800, 1000].forEach(tick => {
    const x = xScale(tick);
    root.appendChild(svg('line', {
      x1: x, y1: padT - 4, x2: x, y2: H - padB,
      stroke: tick === 0 ? 'var(--ink)' : 'var(--grid-line)',
      'stroke-width': tick === 0 ? 1.5 : 1
    }));
    root.appendChild(svg('text', {
      x, y: H - 12,
      'text-anchor': 'middle',
      class: 'svg-label-sm',
      text: tick === 0 ? '0' : `${tick > 0 ? '+' : '−'}${Math.abs(tick)}k`
    }));
  });

  rows.forEach((r, idx) => {
    const yTop = padT + idx * rowH;
    const beforeK = r.before / 1000;
    const afterK = r.after / 1000;
    const diff = +(r.after - r.before).toFixed(2);
    const isHighlight = r.key === 'resOp' || r.key === 'resLiq';

    const rowG = svg('g', { tabindex: 0, style: 'cursor:pointer;' });
    rowG.appendChild(svg('rect', {
      x: 0, y: yTop, width: W, height: rowH - 2,
      fill: isHighlight ? 'color-mix(in srgb, var(--paper-raised) 85%, transparent)' : 'transparent'
    }));

    // Category label
    rowG.appendChild(svg('text', {
      x: padL - 10, y: yTop + 26,
      'text-anchor': 'end',
      class: 'svg-label',
      style: isHighlight ? 'font-weight:600;fill:var(--ink);' : 'fill:var(--ink);',
      text: r.label
    }));

    // Before bar (top thin bar)
    const bx0 = Math.min(zeroX, xScale(beforeK));
    const bw = Math.max(2, Math.abs(xScale(beforeK) - zeroX));
    rowG.appendChild(svg('rect', {
      x: bx0, y: yTop + 9, width: bw, height: 13,
      fill: 'var(--neutral-data)',
      stroke: 'var(--ink-3)',
      'stroke-width': 0.8
    }));

    // After bar (bottom primary bar)
    const ax0 = Math.min(zeroX, xScale(afterK));
    const aw = Math.max(2, Math.abs(xScale(afterK) - zeroX));
    const afterFill = r.after < 0
      ? (r.key === 'resOp' ? 'var(--vermilion)' : 'var(--vermilion-tint)')
      : 'var(--violet)';
    rowG.appendChild(svg('rect', {
      x: ax0, y: yTop + 25, width: aw, height: 16,
      fill: afterFill
    }));

    // Delta readout on right margin
    const deltaText = Math.abs(diff) < 1 ? '0,0k' : fmtK(diff, 1, true);
    const deltaColor = Math.abs(diff) < 1
      ? 'var(--ink-3)'
      : (r.key === 'resNaoOp' ? 'var(--violet-ink)' : (diff < 0 ? 'var(--vermilion-ink)' : 'var(--violet-ink)'));
    rowG.appendChild(svg('text', {
      x: W - 4, y: yTop + 31,
      'text-anchor': 'end',
      class: 'svg-num',
      style: `font-size:11.5px;fill:${deltaColor};font-weight:${isHighlight ? 600 : 500};`,
      text: deltaText
    }));

    const showTip = (ev?: PointerEvent | MouseEvent) => {
      tooltipController.show(rowG, {
        cat: `${r.label} (Jan–Out/2026)`,
        val: `${fmtBRL(r.before)} → ${fmtBRL(r.after)}`,
        sub: `Ajuste: ${fmtBRLSigned(diff)} · ${r.note}`
      }, ev);
    };
    rowG.addEventListener('pointerenter', showTip);
    rowG.addEventListener('pointermove', showTip);
    rowG.addEventListener('pointerleave', () => tooltipController.hide());
    rowG.addEventListener('focus', () => showTip());
    rowG.addEventListener('blur', () => tooltipController.hide());

    root.appendChild(rowG);
  });

  host.innerHTML = '';
  host.appendChild(root);

  renderFigureCaption('cap11a', {
    fig: 'Figura 11A · DRE Jan–Out/2026: Antes vs. Depois da Auditoria',
    caption: 'Comparativo direto dos 10 meses auditados (jan–out/2026) entre a fotografia original da ADR Contabilidade e a DRE atual após as reclassificações. A coluna à direita mostra a variação líquida de cada linha.',
    source: 'Fontes: Relatório ADR Contabilidade (11/11/2026) × SimplesVet pós-ajustes (Jan–Out/2026)',
    cols: [
      { label: 'Linha da DRE (Jan–Out)' },
      { label: 'Antes (PDF ADR)', num: true },
      { label: 'Depois (DRE atual)', num: true },
      { label: 'Diferença', num: true }
    ],
    rows: rows.map(r => [
      r.label,
      fmtBRL(r.before),
      fmtBRL(r.after),
      fmtBRLSigned(+(r.after - r.before).toFixed(2))
    ])
  });
}

/* §11B Bank & Cash Imbalances (Achado #1 — Pendência de Conciliação Bancária) */
function renderAuditBanks() {
  const host = document.getElementById('chart11b');
  if (!host) return;
  const accounts = DATA.audit.bankBalances;

  const W = 980;
  const padL = 228;
  const padR = 135;
  const padT = 30;
  const padB = 34;
  const rowH = 42;
  const H = padT + accounts.length * rowH + padB;

  const xScale = scaleLinear(-280, 420, padL, W - padR);
  const zeroX = xScale(0);

  const root = svg('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': 'Saldos incoerentes de bancos e caixas apontados no Achado 1 da auditoria ADR Contabilidade'
  });

  [-250, -150, -50, 0, 100, 200, 300, 400].forEach(t => {
    const x = xScale(t);
    root.appendChild(svg('line', {
      x1: x, y1: padT - 6, x2: x, y2: H - padB,
      stroke: t === 0 ? 'var(--ink)' : 'var(--grid-line)',
      'stroke-width': t === 0 ? 1.5 : 1
    }));
    root.appendChild(svg('text', {
      x, y: H - 10,
      'text-anchor': 'middle',
      class: 'svg-label-sm',
      text: t === 0 ? 'R$ 0' : `${t > 0 ? '+' : '−'}${Math.abs(t)}k`
    }));
  });

  // Annotations above zero axis
  root.appendChild(svg('text', {
    x: xScale(-140), y: 15,
    'text-anchor': 'middle',
    class: 'svg-label-sm',
    style: 'fill:var(--vermilion-ink);font-weight:600;',
    text: '← Saldos negativos impossíveis (saídas sem cobertura)'
  }));
  root.appendChild(svg('text', {
    x: xScale(210), y: 15,
    'text-anchor': 'middle',
    class: 'svg-label-sm',
    style: 'fill:var(--violet-ink);font-weight:600;',
    text: 'Saldos inflados ou acumulados sem transferência →'
  }));

  accounts.forEach((acc, i) => {
    const y = padT + i * rowH;
    const valK = acc.balance / 1000;
    const neg = acc.balance < 0;
    const isMirrorBank = acc.account.includes('Unicred') || acc.account.includes('Itaú');
    const barFill = neg
      ? 'var(--vermilion)'
      : (acc.kind === 'banco' ? 'var(--violet)' : 'var(--magenta)');

    const g = svg('g', { tabindex: 0, style: 'cursor:pointer;' });
    g.appendChild(svg('rect', {
      x: 0, y, width: W, height: rowH - 2,
      fill: isMirrorBank ? 'color-mix(in srgb, var(--paper-raised) 80%, transparent)' : 'transparent'
    }));

    g.appendChild(svg('text', {
      x: padL - 12, y: y + 24,
      'text-anchor': 'end',
      class: 'svg-label',
      style: isMirrorBank ? 'font-weight:600;fill:var(--ink);' : 'fill:var(--ink);',
      text: acc.account
    }));

    const x0 = neg ? xScale(valK) : zeroX;
    const w = Math.max(3, Math.abs(xScale(valK) - zeroX));
    g.appendChild(svg('rect', {
      x: x0, y: y + 9, width: w, height: 22,
      fill: barFill
    }));

    const labelX = neg ? x0 - 8 : x0 + w + 8;
    g.appendChild(svg('text', {
      x: labelX, y: y + 24,
      'text-anchor': neg ? 'end' : 'start',
      class: 'svg-num',
      style: `font-size:12px;font-weight:${isMirrorBank ? 600 : 500};fill:${neg ? 'var(--vermilion-ink)' : 'var(--ink)'};`,
      text: fmtBRLSigned(acc.balance)
    }));

    const showTip = (ev?: PointerEvent | MouseEvent) => {
      tooltipController.show(g, {
        cat: `${acc.account} (${acc.kind === 'banco' ? 'Conta bancária' : 'Caixa interno'})`,
        val: fmtBRLSigned(acc.balance),
        sub: `${acc.issue} · Situação: ${acc.status}.`
      }, ev);
    };
    g.addEventListener('pointerenter', showTip);
    g.addEventListener('pointermove', showTip);
    g.addEventListener('pointerleave', () => tooltipController.hide());
    g.addEventListener('focus', () => showTip());
    g.addEventListener('blur', () => tooltipController.hide());

    root.appendChild(g);
  });

  host.innerHTML = '';
  host.appendChild(root);

  renderFigureCaption('cap11b', {
    fig: 'Figura 11B · Achado #1 — Saldos de bancos e caixas no sistema (pré-ajuste)',
    caption: 'Retrato dos 7 saldos apontados pela auditoria em 11/11/2026. Observe o espelhamento de 2026: Unicred teve −R$ 228,5k (saídas) enquanto Itaú recebeu +R$ 226,2k (entradas) sem transferências registradas. Os saldos bancários foram ajustados, restando pendente apenas a conciliação retroativa com extratos.',
    source: 'Fonte: Relatório ADR Contabilidade (pág. 3) + status informado pós-ajustes',
    cols: [
      { label: 'Conta / Caixa' },
      { label: 'Saldo na auditoria', num: true },
      { label: 'Situação atual' }
    ],
    rows: accounts.map(a => [a.account, fmtBRLSigned(a.balance), a.status])
  });
}

/* §11C Interactive 14-Finding Audit Matrix + Next Steps Checklist */
function renderAuditFindings() {
  const host = document.getElementById('chart11c');
  const countEl = document.getElementById('auditCount');
  const stepsHost = document.getElementById('auditStepsList');
  if (!host) return;

  let statusFilter: 'todos' | 'pendente' | 'ajustado' = 'todos';
  let prioFilter: 'Todas' | 'Alta' | 'Média' | 'Baixa' = 'Todas';

  function draw() {
    const items = DATA.audit.findings.filter(f =>
      (statusFilter === 'todos' || f.status === statusFilter) &&
      (prioFilter === 'Todas' || f.priority === prioFilter)
    );

    if (countEl) {
      const pend = items.filter(i => i.status === 'pendente').length;
      countEl.textContent = `Exibindo ${items.length} de ${DATA.audit.findings.length} achados (${pend} pendente de conciliação bancária · ${items.length - pend} ajustados na DRE)`;
    }

    host!.innerHTML = '';
    if (!items.length) {
      host!.appendChild(el('div', { class: 'empty-state' }, [
        el('p', { text: 'Nenhum achado corresponde à combinação de filtros selecionada.' })
      ]));
      return;
    }

    const list = el('div', { class: 'audit-findings-grid' }, items.map(f => {
      const isPending = f.status === 'pendente';
      const prioColor = f.priority === 'Alta'
        ? 'var(--vermilion-ink)'
        : f.priority === 'Média' ? 'var(--violet-ink)' : 'var(--ink-3)';
      return el('article', {
        class: `audit-card${isPending ? ' is-pending' : ''}`
      }, [
        el('div', { class: 'audit-card-head' }, [
          el('div', { class: 'audit-card-meta' }, [
            el('span', { class: 'audit-code num', text: `#${f.code}` }),
            el('span', { class: 'micro-upper', style: `color:${prioColor};`, text: `Prioridade ${f.priority}` })
          ]),
          el('span', {
            class: `audit-status${isPending ? ' is-pending' : ' is-done'}`,
            text: isPending ? `● ${f.statusLabel}` : `✓ ${f.statusLabel}`
          })
        ]),
        el('h4', { class: 'audit-card-title', text: f.title }),
        el('p', { class: 'mono-meta num audit-card-impact', text: `Impacto auditado: ${f.impactValue}` }),
        el('p', { class: 'audit-card-body', text: f.summary }),
        el('p', { class: 'audit-card-res' }, [
          el('strong', { text: isPending ? 'Pendência atual: ' : 'Correção aplicada: ' }),
          f.resolution
        ])
      ]);
    }));

    host!.appendChild(list);
  }

  document.querySelectorAll<HTMLButtonElement>('[data-audit-status]').forEach(btn => {
    btn.addEventListener('click', () => {
      statusFilter = (btn.getAttribute('data-audit-status') as typeof statusFilter) || 'todos';
      document.querySelectorAll('[data-audit-status]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      draw();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-audit-prio]').forEach(btn => {
    btn.addEventListener('click', () => {
      prioFilter = (btn.getAttribute('data-audit-prio') as typeof prioFilter) || 'Todas';
      document.querySelectorAll('[data-audit-prio]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      draw();
    });
  });

  if (stepsHost) {
    stepsHost.innerHTML = '';
    DATA.audit.nextSteps.forEach(s => {
      stepsHost.appendChild(el('li', { class: `audit-step-item${s.done ? ' is-done' : ' is-pending'}` }, [
        el('span', { class: 'audit-step-mark num', 'aria-hidden': 'true', text: s.done ? '✓' : '○' }),
        el('div', {}, [
          el('span', { class: 'audit-step-text', text: s.text }),
          el('span', { class: 'mono-meta audit-step-note', text: s.note })
        ])
      ]));
    });
  }

  draw();
}

/* Editorial Opening Cover — Asymmetric 62/38 Swiss Monograph Jacket */
function initCoverScreen(
  pager: ReturnType<typeof initPager>,
  themePanel: ReturnType<typeof initThemePanel>,
  onEnterHero: () => void
) {
  const cover = document.getElementById('coverScreen');
  const enterBtn = document.getElementById('coverEnterBtn');
  const sparkHost = document.getElementById('coverSparkline');
  const coverThemeBtn = document.getElementById('coverThemeBtn');
  const reopenHeaderBtn = document.getElementById('reopenCoverBtn');
  const reopenFooterBtn = document.getElementById('footerCoverBtn');
  if (!cover || !enterBtn) {
    return { isOpen: () => false, openTo: () => {}, reopen: () => {} };
  }

  let visible = !cover.hidden;
  let animating = false;

  // Render live 11-month sales sparkline on the full-bleed --band left poster
  if (sparkHost) {
    const pts = DATA.monthlyTrajectory;
    const W = 540;
    const H = 96;
    const padX = 14;
    const padTop = 22;
    const padBot = 20;
    const minV = 50;
    const maxV = 122;
    const baseY = H - padBot;
    const xS = scaleLinear(0, pts.length - 1, padX, W - padX);
    const yS = scaleLinear(minV, maxV, baseY, padTop);

    const root = svg('svg', {
      class: 'chart-svg',
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': 'Curva mensal de vendas brutas de janeiro a novembro de 2026: vale em abril (R$ 59,2 mil) e pico em novembro (R$ 113,3 mil)'
    });

    // Subtle baseline & monthly registration ticks
    root.appendChild(svg('line', {
      x1: padX, y1: baseY, x2: W - padX, y2: baseY,
      stroke: 'var(--band-hairline)', 'stroke-width': 1
    }));
    pts.forEach((_, idx) => {
      const tx = xS(idx);
      root.appendChild(svg('line', {
        x1: tx, y1: baseY, x2: tx, y2: baseY + 4,
        stroke: 'var(--band-hairline)', 'stroke-width': 1
      }));
    });

    // Break-even operational reference line (R$ 91,1k)
    const beY = yS(91.1);
    root.appendChild(svg('line', {
      x1: padX, y1: beY, x2: W - padX, y2: beY,
      stroke: 'var(--band-hairline)', 'stroke-width': 1, 'stroke-dasharray': '4 4'
    }));
    root.appendChild(svg('text', {
      x: padX, y: beY + 12,
      'text-anchor': 'start',
      fill: 'var(--white)',
      opacity: 0.72,
      'font-family': 'var(--font-mono)',
      'font-size': 10,
      text: 'PE 91,1k'
    }));

    // Subtle white veil fill under curve
    const lineCoords = pts.map((p, i) => `${xS(i).toFixed(1)},${yS(p.vendas).toFixed(1)}`);
    const areaD = `M ${xS(0).toFixed(1)},${baseY.toFixed(1)} L ${lineCoords.join(' L ')} L ${xS(pts.length - 1).toFixed(1)},${baseY.toFixed(1)} Z`;
    root.appendChild(svg('path', {
      d: areaD,
      fill: 'var(--white)',
      opacity: 0.14
    }));

    // Main trajectory stroke with draw-in animation
    const lineD = `M ${lineCoords.join(' L ')}`;
    const pathEl = svg('path', {
      d: lineD,
      fill: 'none',
      stroke: 'var(--white)',
      'stroke-width': 2.25,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round'
    });
    root.appendChild(pathEl);

    // Subtle monthly nodes
    pts.forEach((p, idx) => {
      if (idx === 3 || idx === 10) return;
      root.appendChild(svg('circle', {
        cx: xS(idx), cy: yS(p.vendas), r: 2.2,
        fill: 'var(--white)', opacity: 0.72
      }));
    });

    // Highlight valley (Abr, idx 3) with hollow band-filled ring + inline callout
    const valley = pts[3];
    const vx = xS(3);
    const vy = yS(valley.vendas);
    root.appendChild(svg('circle', {
      cx: vx, cy: vy, r: 4.5,
      fill: 'var(--band)', stroke: 'var(--white)', 'stroke-width': 2
    }));
    root.appendChild(svg('text', {
      x: vx + 9, y: vy + 3.5,
      'text-anchor': 'start',
      fill: 'var(--white)',
      'font-family': 'var(--font-mono)',
      'font-size': 10.5,
      'font-weight': 500,
      text: '59,2k'
    }));

    // Highlight peak (Nov, idx 10) with halo ring + inline callout
    const peak = pts[10];
    const px = xS(10);
    const py = yS(peak.vendas);
    root.appendChild(svg('circle', {
      cx: px, cy: py, r: 8.5,
      fill: 'none', stroke: 'var(--band-hairline)', 'stroke-width': 1.25
    }));
    root.appendChild(svg('circle', {
      cx: px, cy: py, r: 4.4,
      fill: 'var(--white)'
    }));
    root.appendChild(svg('text', {
      x: px - 10, y: py - 5,
      'text-anchor': 'end',
      fill: 'var(--white)',
      'font-family': 'var(--font-mono)',
      'font-size': 10.5,
      'font-weight': 500,
      text: '113,3k'
    }));

    // Sparse month axis labels (Jan, Abr, Jul, Nov)
    [0, 3, 6, 10].forEach(idx => {
      root.appendChild(svg('text', {
        x: xS(idx), y: H - 3,
        'text-anchor': idx === 0 ? 'start' : idx === 10 ? 'end' : 'middle',
        fill: 'var(--white)',
        opacity: 0.84,
        'font-family': 'var(--font-mono)',
        'font-size': 10.5,
        text: pts[idx].month
      }));
    });

    sparkHost.innerHTML = '';
    sparkHost.appendChild(root);

    if (!REDUCED_MOTION && typeof pathEl.getTotalLength === 'function') {
      const len = pathEl.getTotalLength();
      pathEl.style.strokeDasharray = `${len}`;
      pathEl.style.strokeDashoffset = `${len}`;
      requestAnimationFrame(() => {
        pathEl.style.transition = 'stroke-dashoffset 1100ms cubic-bezier(0.2, 0, 0, 1) 240ms';
        pathEl.style.strokeDashoffset = '0';
      });
    }
  }

  function openTo(targetSecIndex?: number) {
    if (!visible || animating) return;
    animating = true;
    visible = false;

    // Unlock scroll and trigger dashboard scale-in + asymmetric gatefold parting
    document.documentElement.classList.remove('has-cover');
    cover!.classList.add('is-opening');

    // If jumping to a specific chapter, position immediately behind the parting panels
    if (typeof targetSecIndex === 'number' && targetSecIndex > 0) {
      const targetEl = document.getElementById(DATA.sections[targetSecIndex]?.id || 's01');
      if (targetEl) {
        const y = targetEl.getBoundingClientRect().top + window.scrollY - 56;
        window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    const revealDelay = REDUCED_MOTION ? 60 : 240;
    window.setTimeout(() => {
      if (typeof targetSecIndex === 'number' && targetSecIndex > 0) {
        pager.jumpTo(targetSecIndex);
      } else {
        onEnterHero();
        const h01 = document.getElementById('h01');
        if (h01) h01.focus({ preventScroll: true });
      }
    }, revealDelay);

    const hideDelay = REDUCED_MOTION ? 210 : 940;
    window.setTimeout(() => {
      cover!.hidden = true;
      cover!.classList.remove('is-opening');
      animating = false;
    }, hideDelay);
  }

  function reopen() {
    if (visible || animating) return;
    animating = true;
    visible = true;

    cover!.querySelectorAll<HTMLElement>('.cover-panel').forEach(p => {
      p.scrollTop = 0;
    });
    cover!.classList.add('is-opening');
    cover!.hidden = false;
    // Force reflow so the two leaves close cleanly inward
    void cover!.offsetWidth;
    document.documentElement.classList.add('has-cover');
    cover!.classList.remove('is-opening');

    window.setTimeout(() => {
      animating = false;
      enterBtn!.focus({ preventScroll: true });
    }, REDUCED_MOTION ? 200 : 880);
  }

  enterBtn.addEventListener('click', () => openTo(0));

  if (coverThemeBtn) {
    coverThemeBtn.addEventListener('click', () => themePanel.open());
  }

  document.querySelectorAll<HTMLButtonElement>('[data-cover-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-cover-jump') || '0', 10);
      openTo(idx);
    });
  });

  if (reopenHeaderBtn) reopenHeaderBtn.addEventListener('click', reopen);
  if (reopenFooterBtn) reopenFooterBtn.addEventListener('click', reopen);

  // Allow wheel-down at the bottom of a cover leaf (or cover screen on mobile) to open seamlessly
  cover.addEventListener('wheel', (e) => {
    if (!visible || animating || themePanel.isOpen()) return;
    if (e.deltaY > 36) {
      const scroller = window.innerWidth <= 960
        ? cover
        : (e.target as HTMLElement | null)?.closest<HTMLElement>('.cover-panel');
      const atBottom = !scroller || (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8);
      if (atBottom) openTo(0);
    }
  }, { passive: true });

  // Keyboard Enter / Space on cover (guarded when theme dialog is open)
  document.addEventListener('keydown', (e) => {
    if (!visible || animating || themePanel.isOpen()) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if ((e.key === 'Enter' || e.key === ' ') && tag !== 'BUTTON' && tag !== 'A') {
      e.preventDefault();
      openTo(0);
    }
  });

  return {
    isOpen: () => visible,
    openTo,
    reopen
  };
}

function initShortcuts(
  pager: ReturnType<typeof initPager>,
  themePanel: ReturnType<typeof initThemePanel>,
  coverApi: ReturnType<typeof initCoverScreen>
) {
  const gridOverlay = document.getElementById('gridOverlay')!;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      tooltipController.hide();
      if (pager.isDropdownOpen()) pager.closeDropdown(true);
      return;
    }
    if (coverApi.isOpen()) return;
    if (themePanel.isOpen()) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const key = e.key.toLowerCase();
    if (key === 'j') {
      e.preventDefault();
      pager.jumpTo(Math.min(DATA.sections.length - 1, pager.getActive() + 1));
    } else if (key === 'k') {
      e.preventDefault();
      pager.jumpTo(Math.max(0, pager.getActive() - 1));
    } else if (key === 'g') {
      e.preventDefault();
      gridOverlay.classList.toggle('is-on');
    } else if (key === 'a') {
      e.preventDefault();
      pager.jumpTo(DATA.sections.length - 1);
    } else if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      const idx = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
      pager.jumpTo(idx);
    }
  });
}

/* Boot */
tooltipController = initTooltip();
const pager = initPager();
const themePanel = initThemePanel(pager);
const matrixApi = renderMatrix();
const stackApi = renderStackBar();
renderDreTable((blk) => matrixApi.highlightBlock(blk));
const dumbbellApi = renderDumbbell();
const salesAbsApi = initSalesAbsorption();
const trajApi = renderTrajectory();
const columnsApi = renderColumns();
renderHeatmap();
renderWaffle();
const divResultsApi = renderDivergingResults();
renderScatter();
const closingBarsApi = initClosingBars();
renderLedgerTable();
renderAuditComparison();
renderAuditBanks();
renderAuditFindings();

initReveal({
  s01: () => matrixApi.reveal(),
  s02: () => stackApi.reveal(),
  s03: () => dumbbellApi.reveal(),
  s04: () => salesAbsApi.reveal(),
  s06: () => columnsApi.reveal(),
  s08: () => divResultsApi.reveal(),
  s10: () => closingBarsApi.reveal()
});

const coverApi = initCoverScreen(pager, themePanel, () => matrixApi.reveal());
initScrollLoop(trajApi.onScroll);
initShortcuts(pager, themePanel, coverApi);
