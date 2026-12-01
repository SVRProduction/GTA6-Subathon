// גרפים של הסאבתון: (1) המסע לאורך הזמן – כמה עצירות נסגרו עד כל רגע, עם המיילסטונים;
// (2) מוות / מעצרים / כישלונות לפי משימה – 10 המשימות עם הכי הרבה אירועים.
// SVG/HTML בלבד, ציר אחד לכל גרף, ריחוף עם פרטים. צבעי המונים נבדקו (validate_palette, רקע כהה).
import { COUNTERS, countOf, type Data, type LiveData } from '../data/types';
import { h } from '../dom';

const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const fmtWhen = (t: number) => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/** טולטיפ צף בתוך הכרטיס */
function tipLayer(box: HTMLElement) {
  const tip = h('div', { class: 'cx-tip', role: 'tooltip', hidden: true });
  box.append(tip);
  return {
    show(x: number, y: number, ...lines: Array<Node | string>) {
      tip.replaceChildren(...lines);
      tip.hidden = false;
      const r = box.getBoundingClientRect();
      const w = tip.offsetWidth;
      tip.style.left = `${Math.max(4, Math.min(r.width - w - 4, x - r.left - w / 2))}px`;
      tip.style.top = `${Math.max(4, y - r.top - tip.offsetHeight - 12)}px`;
    },
    hide: () => (tip.hidden = true),
  };
}

/** (1) המסע לאורך הזמן: קו מדרגות של עצירות שנסגרו, עם נקודות מיילסטון ושמותיהן */
export function journeyChart(d: Data, opts: { openStop: (i: number) => void }) {
  const pts = d.missions
    .map((m, i) => ({ m, i, t: Date.parse(m.happened_at ?? '') }))
    .filter((p) => Number.isFinite(p.t))
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2) return h('p', { class: 'sx-empty' }, 'הגרף יופיע אחרי שיהיו כמה עצירות עם זמן.');
  // בעברית הזמן זורם מימין לשמאל: ההתחלה בצד ימין, ציר המספרים מימין
  const W = 640, H = 220, L = 12, R = 34, T = 16, B = 26;
  const t0 = pts[0].t;
  const t1 = Math.max(Date.now(), pts[pts.length - 1].t);
  const x = (t: number) => W - R - ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (n: number) => H - B - (n / pts.length) * (H - T - B);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cx-svg', role: 'img', 'aria-label': `המסע לאורך הזמן: ${pts.length} עצירות` });
  // רשת וצירים (שקטים)
  const step = pts.length > 30 ? 10 : 5;
  for (let n = 0; n <= pts.length; n += step) {
    svg.append(svgEl('line', { x1: L, x2: W - R, y1: y(n), y2: y(n), class: 'cx-grid' }));
    const lab = svgEl('text', { x: W - R + 6, y: y(n) + 4, class: 'cx-axis', 'text-anchor': 'start' });
    lab.textContent = String(n);
    svg.append(lab);
  }
  // חצות של כל יום = קו אנכי דק ותווית יום
  const day0 = new Date(t0);
  let dayStart = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + 1).getTime();
  let k = 2;
  const days = Math.ceil((t1 - t0) / 864e5);
  const every = days > 10 ? 2 : 1;
  for (; dayStart < t1; dayStart += 864e5, k++) {
    if ((k - 2) % every) continue;
    svg.append(svgEl('line', { x1: x(dayStart), x2: x(dayStart), y1: T, y2: H - B, class: 'cx-grid cx-grid--v' }));
    const lab = svgEl('text', { x: x(dayStart), y: H - 8, class: 'cx-axis', 'text-anchor': 'middle' });
    lab.textContent = `יום ${k}`;
    svg.append(lab);
  }
  // קו מדרגות + שטח
  let dPath = `M ${x(t0)} ${y(0)}`;
  pts.forEach((p, n) => (dPath += ` H ${x(p.t)} V ${y(n + 1)}`));
  dPath += ` H ${x(t1)}`;
  svg.append(svgEl('path', { d: `${dPath} V ${y(0)} H ${x(t0)} Z`, class: 'cx-area' }));
  svg.append(svgEl('path', { d: dPath, class: 'cx-line' }));
  // מיילסטונים: נקודה + שם (תוויות ישירות רק להם)
  pts.forEach((p, n) => {
    if (!p.m.is_milestone) return;
    svg.append(svgEl('circle', { cx: x(p.t), cy: y(n + 1), r: 6, class: 'cx-ms' }));
    const lab = svgEl('text', { x: x(p.t), y: y(n + 1) - 11, class: 'cx-mslab', 'text-anchor': 'middle' });
    lab.textContent = `🏆 ${p.m.title.length > 18 ? `${p.m.title.slice(0, 17)}…` : p.m.title}`;
    svg.append(lab);
  });
  // ריחוף: קו אנכי + נקודה על העצירה הקרובה
  const cross = svgEl('line', { y1: T, y2: H - B, class: 'cx-cross', visibility: 'hidden' });
  const dot = svgEl('circle', { r: 5, class: 'cx-dot', visibility: 'hidden' });
  svg.append(cross, dot);
  const box = h('div', { class: 'cx-box' }, svg);
  const tip = tipLayer(box);
  let hit = -1;
  const near = (cx: number) => {
    const r = svg.getBoundingClientRect();
    const vx = ((cx - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((p, n) => Math.abs(x(p.t) - vx) < Math.abs(x(pts[best].t) - vx) && (best = n));
    return best;
  };
  svg.addEventListener('pointermove', (e) => {
    hit = near(e.clientX);
    const p = pts[hit];
    const px = x(p.t), py = y(hit + 1);
    cross.setAttribute('x1', String(px));
    cross.setAttribute('x2', String(px));
    dot.setAttribute('cx', String(px));
    dot.setAttribute('cy', String(py));
    cross.setAttribute('visibility', 'visible');
    dot.setAttribute('visibility', 'visible');
    const r = svg.getBoundingClientRect();
    tip.show(r.left + (px / W) * r.width, r.top + (py / H) * r.height, h('b', {}, `${p.m.is_milestone ? '🏆 ' : ''}${p.m.title}`), h('span', {}, `עצירה ${p.i + 1} · ${fmtWhen(p.t)}`), h('span', {}, `${hit + 1} עצירות עד כאן`));
  });
  svg.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    tip.hide();
  });
  svg.addEventListener('click', () => hit >= 0 && opts.openStop(pts[hit].i));
  return box;
}

/** (2) מוות / מעצרים / כישלונות לפי משימה – פסים מוערמים, 10 המובילות */
export function countersChart(d: Data, l: LiveData, opts: { openStop: (i: number) => void }) {
  const rows = d.missions
    .map((m, i) => ({ m, i, v: COUNTERS.map((c) => countOf(l, c.key, m.id)) }))
    .map((r) => ({ ...r, total: r.v.reduce((a, b) => a + b, 0) }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || b.i - a.i)
    .slice(0, 10);
  if (!rows.length) return h('p', { class: 'sx-empty' }, 'עוד אין מוות, מעצרים או כישלונות בתוך משימות.');
  const max = Math.max(...rows.map((r) => r.total));
  const box = h('div', { class: 'cx-box' });
  const tip = tipLayer(box);
  const legend = h('div', { class: 'cx-legend' }, ...COUNTERS.map((c, k) => h('span', {}, h('i', { class: `cx-sw cx-c${k}` }), `${c.emoji} ${c.short}`)));
  const list = h(
    'ol',
    { class: 'cx-stack' },
    ...rows.map((r) => {
      const bar = h('span', { class: 'cx-bar' });
      bar.style.width = `${(r.total / max) * 100}%`;
      r.v.forEach((n, k) => {
        if (!n) return;
        const seg = h('i', { class: `cx-seg cx-c${k}` });
        seg.style.flexGrow = String(n);
        seg.onpointermove = (e) => tip.show(e.clientX, e.clientY, h('b', {}, r.m.title), h('span', {}, `${COUNTERS[k].emoji} ${COUNTERS[k].long}: ${n}`));
        seg.onpointerleave = () => tip.hide();
        bar.append(seg);
      });
      const name = h('button', { type: 'button', class: 'cx-name' }, `${r.i + 1}. ${r.m.title}`);
      name.onclick = () => opts.openStop(r.i);
      return h('li', {}, name, h('span', { class: 'cx-track' }, bar), h('b', { class: 'cx-total' }, String(r.total)));
    }),
  );
  box.append(legend, list);
  return box;
}
