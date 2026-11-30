// "Wrapped" של הסאבתון: כל המסע בכמה מסכים – השעות, המשימות, השיאים, הצ'אט, והסיפור במערכות.
// נבנה אוטומטית מהנתונים (מהמטמון המשותף, בלי עומס על השרת) ומתעדכן בכל כניסה.
// לכל מסך יש "שיתוף": תמונה 1080×1920 מוכנה לסטורי.
import { createStore } from '../data/store';
import { COUNTERS, countOf, playMs, type Clip, type Comment, type Data, type LiveData, type Mission } from '../data/types';
import { h, safeUrl } from '../dom';
import { videoEmbed } from '../journey/content';
import { ytThumbOf } from '../youtube';

const store = createStore();
const root = document.getElementById('wr')!;
/** h() לא יכול לקבוע dataset (מאפיין לקריאה בלבד) */
const ds = <T extends HTMLElement>(el: T, o: Record<string, string>) => (Object.assign(el.dataset, o), el);
const num = (n: number, d = 0) => n.toLocaleString('he-IL', { maximumFractionDigits: d, minimumFractionDigits: d });
const SITE = `${location.origin}${import.meta.env.BASE_URL.replace(/^\.\//, '/')}`.replace(/\/+$/, '/');

/** זמן משחק (לפי קטעי המשחק) בתוך חלון זמן */
function playBetween(l: LiveData, a: number, b: number) {
  let ms = 0;
  for (const g of l.segments) {
    const s = Date.parse(g.started_at);
    const e = Date.parse(g.ended_at);
    ms += Math.max(0, Math.min(e, b) - Math.max(s, a));
  }
  return ms;
}
const fmtDur = (ms: number) => {
  const m = Math.round(ms / 60000);
  const hh = Math.floor(m / 60);
  return hh ? `${hh}:${String(m % 60).padStart(2, '0')}` : `${m} דק'`;
};
const pic = (m: Mission | null | undefined) => (m ? safeUrl(m.image_url) ?? ytThumbOf(m.recap_url, 'hqdefault') : null);

type Slide = {
  key: string;
  kicker: string;
  big?: string;
  /** מספר לאנימציה (אם big הוא מספר) */
  count?: number;
  unit?: string;
  title: string;
  sub?: string;
  img?: string | null;
  body?: HTMLElement;
  tone?: 'gold' | 'pink' | 'blue';
};

function compute(d: Data, l: LiveData, comments: Comment[], likes: Record<string, number>) {
  const ms = d.missions;
  const hours = playMs(l) / 3600_000;
  const t0 = Math.min(...[...l.segments.map((g) => Date.parse(g.started_at)), ...ms.map((m) => Date.parse(m.happened_at ?? ''))].filter(Number.isFinite));
  const days = Number.isFinite(t0) ? Math.max(1, Math.ceil((Date.now() - t0) / 864e5)) : 1;
  const deaths = countOf(l, 'deaths');
  const arrests = countOf(l, 'arrests');
  const fails = countOf(l, 'fails');
  // המשימה הקטלנית
  const deadly = ms.map((m, i) => ({ m, i, n: countOf(l, 'deaths', m.id), all: COUNTERS.reduce((a, c) => a + countOf(l, c.key, m.id), 0) })).sort((a, b) => b.n - a.n || b.all - a.all)[0];
  // המשימה הארוכה (בזמן משחק, מתחילתה עד הסיום / העצירה הבאה)
  const long = ms
    .map((m, i) => {
      const a = Date.parse(m.happened_at ?? '');
      const b = Date.parse(m.finished_at ?? '') || Date.parse(ms[i + 1]?.happened_at ?? '');
      return { m, i, dur: Number.isFinite(a) && Number.isFinite(b) && b > a ? playBetween(l, a, b) : 0 };
    })
    .sort((a, b) => b.dur - a.dur)[0];
  // הכי הרבה תגובות
  const byStop = new Map<string, Comment[]>();
  comments.filter((c) => c.target_type === 'stop').forEach((c) => byStop.set(c.target_id, [...(byStop.get(c.target_id) ?? []), c]));
  const talked = ms.map((m, i) => ({ m, i, c: byStop.get(m.id) ?? [] })).sort((a, b) => b.c.length - a.c.length)[0];
  // הקליפ הכי אהוב
  const clipById = new Map(l.clips.map((c) => [c.id, c]));
  const topClip = Object.entries(likes)
    .filter(([k]) => k.startsWith('clip:') && clipById.has(k.slice(5)))
    .map(([k, n]) => ({ c: clipById.get(k.slice(5))!, n }))
    .sort((a, b) => b.n - a.n)[0];
  // המגיבים הכי פעילים
  const people = new Map<string, { name: string; avatar: string | null; n: number }>();
  comments.forEach((c) => {
    const p = people.get(c.kick_user_id) ?? { name: c.username, avatar: c.avatar, n: 0 };
    p.n++;
    people.set(c.kick_user_id, p);
  });
  const top = [...people.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  // מערכות: כל מיילסטון פותח מערכה
  const acts: Array<{ title: string; items: Array<{ m: Mission; i: number }> }> = [];
  ms.forEach((m, i) => {
    if (!acts.length || (m.is_milestone && acts[acts.length - 1].items.length)) acts.push({ title: m.title, items: [] });
    acts[acts.length - 1].items.push({ m, i });
  });
  return { hours, days, deaths, arrests, fails, deadly, long, talked, topClip, top, acts, comments: comments.length, clips: l.clips.length };
}

// ── כרטיס שיתוף (1080×1920) ──
const loadImg = (src: string) =>
  new Promise<HTMLImageElement | null>((res) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}
async function shareCard(s: Slide) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  await Promise.all([document.fonts.load('700 200px Karantina'), document.fonts.load('700 60px Rubik')]).catch(() => {});
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, W, H);
  const im = s.img ? await loadImg(s.img) : null;
  if (im) {
    const k = Math.max(W / im.width, (H * 0.55) / im.height);
    ctx.drawImage(im, (W - im.width * k) / 2, 0, im.width * k, im.height * k);
  }
  const g = ctx.createLinearGradient(0, H * 0.25, 0, H * 0.62);
  g.addColorStop(0, 'rgba(7,11,20,0)');
  g.addColorStop(1, '#070b14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  const x = W - 90;
  ctx.fillStyle = '#f6c81e';
  ctx.font = '700 46px Rubik';
  ctx.fillText(s.kicker, x, H * 0.66);
  if (s.big) {
    ctx.fillStyle = s.tone === 'pink' ? '#ff6b9a' : s.tone === 'blue' ? '#5aa9ff' : '#f6c81e';
    ctx.font = '700 300px Karantina';
    ctx.fillText(`${s.big}${s.unit ? ` ${s.unit}` : ''}`, x, H * 0.66 + 280);
  }
  ctx.fillStyle = '#f3f0ea';
  ctx.font = '700 72px Rubik';
  wrapLines(ctx, s.title, W - 180).forEach((ln, i) => ctx.fillText(ln, x, H * 0.66 + (s.big ? 400 : 110) + i * 88));
  ctx.fillStyle = '#8e97a6';
  ctx.font = '500 40px Rubik';
  ctx.fillText('הסאבתון של עודד · GTA 6 · kick.com/odedsvr', x, H - 90);
  let blob: Blob | null = null;
  try {
    blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  } catch {
    blob = null; // תמונה בלי הרשאת CORS – נסיון שני בלי התמונה
  }
  if (!blob && im) return shareCard({ ...s, img: null });
  if (!blob) return;
  const file = new File([blob], `subathon-${s.key}.png`, { type: 'image/png' });
  const data = { files: [file], title: 'הסאבתון של עודד', text: `${s.kicker}: ${s.big ?? ''} ${s.title}`.trim(), url: `${SITE}wrapped.html` };
  if (navigator.canShare?.({ files: [file] })) return navigator.share(data).catch(() => {});
  const a = h('a', { href: URL.createObjectURL(blob), download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
}

// ── נגן סרטון בחלון ──
function playVideo(m: Mission) {
  const url = safeUrl(m.recap_url);
  if (!url) return;
  const embed = videoEmbed(url);
  if (!embed) return void window.open(url, '_blank', 'noopener');
  const close = h('button', { type: 'button', class: 'wr-modal__x', ariaLabel: 'סגירה' }, '✕');
  const modal = h('div', { class: 'wr-modal', role: 'dialog', ariaModal: 'true', ariaLabel: m.title }, h('div', { class: 'wr-modal__card' }, close, h('div', { class: 'wr-modal__video' }, embed), h('p', {}, m.title)));
  const done = () => modal.remove();
  close.onclick = done;
  modal.onclick = (e) => e.target === modal && done();
  addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') {
      done();
      removeEventListener('keydown', esc);
    }
  });
  document.body.append(modal);
}

function slideEl(s: Slide, n: number, total: number) {
  const share = h('button', { type: 'button', class: 'wr-share' }, '↗ שיתוף');
  share.onclick = () => shareCard(s);
  const big = s.big ? h('p', { class: `wr-big wr-big--${s.tone ?? 'gold'}` }, ds(h('span', { class: 'wr-num' }, s.big), s.count != null ? { to: String(s.count) } : {}), s.unit ? h('small', {}, ` ${s.unit}`) : null) : null;
  const el = h(
    'section',
    { class: `wr-slide wr-slide--${s.key}`, id: `s-${s.key}`, ariaLabel: s.kicker },
    s.img ? h('div', { class: 'wr-bg' }, h('img', { src: s.img, alt: '', loading: n < 2 ? 'eager' : 'lazy' })) : null,
    h('div', { class: 'wr-in' }, h('p', { class: 'wr-kicker' }, s.kicker), big, h('h2', { class: 'wr-title' }, s.title), s.sub ? h('p', { class: 'wr-sub' }, s.sub) : null, s.body ?? null, h('div', { class: 'wr-foot' }, h('span', { class: 'wr-page' }, `${n + 1}/${total}`), share)),
  );
  return el;
}

function countUp(el: HTMLElement) {
  const to = Number(el.dataset.to);
  if (!Number.isFinite(to) || el.dataset.done) return;
  el.dataset.done = '1';
  const digits = to % 1 ? 1 : 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (el.textContent = num(to, digits));
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 1200);
    el.textContent = num(to * (1 - Math.pow(1 - k, 3)), k < 1 ? 0 : digits);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function start() {
  const [d, l, comments, likes] = await Promise.all([store.load(), store.loadLive(), store.loadComments().catch(() => [] as Comment[]), store.loadLikes().catch(() => ({}))]);
  const x = compute(d, l, comments, likes);
  const ms = d.missions;
  const slides: Slide[] = [];
  slides.push({ key: 'intro', kicker: 'הסאבתון של עודד · Wrapped', big: num(x.hours, 0), count: Math.round(x.hours), unit: 'שעות', title: `${x.days} ימים. ${ms.length} עצירות. מסע אחד.`, sub: 'גוללים למטה – זה כל הסאבתון במספרים.', img: pic(ms[0]), tone: 'gold' });
  slides.push({ key: 'stops', kicker: 'המשימות', big: num(ms.length), count: ms.length, unit: 'עצירות', title: `${ms.filter((m) => m.is_milestone).length} מיילסטונים בדרך`, sub: ms.length ? `מ"${ms[0].title}" ועד "${ms[ms.length - 1].title}"` : undefined, img: pic(ms[ms.length - 1]), tone: 'gold' });
  if (x.deadly?.n) slides.push({ key: 'deadly', kicker: 'המשימה הכי קטלנית', big: num(x.deadly.n), count: x.deadly.n, unit: x.deadly.n === 1 ? 'מוות' : 'מיתות', title: x.deadly.m.title, sub: `עצירה ${x.deadly.i + 1}`, img: pic(x.deadly.m), tone: 'pink' });
  if (x.long?.dur) slides.push({ key: 'long', kicker: 'המשימה הכי ארוכה', big: fmtDur(x.long.dur), unit: x.long.dur >= 3600_000 ? 'שעות משחק' : '', title: x.long.m.title, sub: `עצירה ${x.long.i + 1}`, img: pic(x.long.m), tone: 'blue' });
  if (x.talked?.c.length) {
    const quote = x.talked.c[x.talked.c.length - 1];
    slides.push({ key: 'talked', kicker: 'הצ\'אט לא הפסיק לדבר על', big: num(x.talked.c.length), count: x.talked.c.length, unit: 'תגובות', title: x.talked.m.title, sub: quote ? `"${quote.body.slice(0, 90)}" – ${quote.username}` : undefined, img: pic(x.talked.m), tone: 'gold' });
  }
  if (x.topClip) slides.push({ key: 'clip', kicker: 'הקליפ שהכי אהבתם', big: num(x.topClip.n), count: x.topClip.n, unit: '❤', title: x.topClip.c.title || 'קליפ מהלייב', sub: x.topClip.c.creator ? `קליפ של ${x.topClip.c.creator}` : undefined, img: safeUrl(x.topClip.c.thumbnail_url), tone: 'pink', body: clipButton(x.topClip.c) });
  if (x.top.length)
    slides.push({
      key: 'people',
      kicker: 'הצופים הכי פעילים',
      big: num(x.comments),
      count: x.comments,
      unit: 'תגובות',
      title: `${x.top[0].name} בראש, עם ${num(x.top[0].n)} תגובות`,
      tone: 'gold',
      body: h('ol', { class: 'wr-people' }, ...x.top.map((p, k) => h('li', {}, h('span', { class: 'wr-rank' }, String(k + 1)), avatar(p.name, p.avatar), h('strong', { dir: 'auto' }, p.name), h('b', {}, num(p.n))))),
    });
  slides.push({
    key: 'counters',
    kicker: 'הנזקים',
    big: num(x.deaths),
    count: x.deaths,
    unit: x.deaths === 1 ? 'מוות' : 'מיתות',
    title: x.deaths && x.hours ? `עודד מת בממוצע כל ${Math.max(1, Math.round((x.hours * 60) / x.deaths))} דקות משחק` : 'עודד שרד',
    tone: 'pink',
    body: h('div', { class: 'wr-counts' }, ...COUNTERS.map((c) => h('div', {}, h('i', {}, c.emoji), ds(h('b', { class: 'wr-num' }, '0'), { to: String(countOf(l, c.key)) }), h('small', {}, c.long)))),
  });
  slides.push({
    key: 'story',
    kicker: 'הסיפור עד עכשיו',
    title: `${x.acts.length} מערכות, ${ms.length} סרטונים`,
    sub: 'לחיצה על משימה מנגנת את הסרטון שלה.',
    tone: 'gold',
    body: h(
      'div',
      { class: 'wr-acts' },
      ...x.acts.map((a, k) =>
        h(
          'section',
          { class: 'wr-act' },
          h('h3', {}, h('small', {}, `מערכה ${k + 1}`), a.title),
          h(
            'div',
            { class: 'wr-grid' },
            ...a.items.map(({ m, i }) => {
              const b = h('button', { type: 'button', class: `wr-tile${m.is_milestone ? ' is-ms' : ''}`, title: m.title }, pic(m) ? h('img', { src: pic(m)!, alt: '', loading: 'lazy' }) : null, h('span', {}, `${i + 1}. ${m.title}`));
              b.onclick = () => playVideo(m);
              return b;
            }),
          ),
        ),
      ),
    ),
  });
  slides.push({ key: 'outro', kicker: 'וזה רק עד כאן', title: 'המסע ממשיך בלייב', sub: 'כל משימה, כל מוות וכל קליפ – על המפה.', img: pic(ms[ms.length - 1]), tone: 'gold', body: h('div', { class: 'wr-cta' }, h('a', { class: 'wr-btn wr-btn--gold', href: './' }, 'למפה של המסע'), h('a', { class: 'wr-btn', href: 'https://kick.com/odedsvr', target: '_blank', rel: 'noopener' }, 'לערוץ ב-Kick')) });

  const dots = h('nav', { class: 'wr-dots', ariaLabel: 'מסכים' }, ...slides.map((s, k) => ds(h('a', { href: `#s-${s.key}`, ariaLabel: s.kicker }), { k: String(k) })));
  root.replaceChildren(...slides.map((s, k) => slideEl(s, k, slides.length)), dots);
  root.removeAttribute('aria-busy');
  // מסך גבוה מהחלון (הסיפור) "נדלק" כשהוא תופס חלק גדול מהחלון, לא לפי אחוז מעצמו
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (!e.isIntersecting || e.intersectionRect.height < Math.min(e.boundingClientRect.height, innerHeight) * 0.5) return;
        const sec = e.target as HTMLElement;
        sec.classList.add('is-in');
        sec.querySelectorAll<HTMLElement>('.wr-num').forEach(countUp);
        const k = [...root.querySelectorAll('.wr-slide')].indexOf(sec);
        dots.querySelectorAll('a').forEach((a, j) => a.classList.toggle('is-on', j === k));
      }),
    { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] },
  );
  root.querySelectorAll('.wr-slide').forEach((s) => io.observe(s));
}

/** תמונת פרופיל, ואם היא לא נטענת – האות הראשונה */
function avatar(name: string, src: string | null) {
  const fallback = () => h('i', { class: 'wr-ava' }, name.slice(0, 1).toUpperCase());
  const url = safeUrl(src);
  if (!url) return fallback();
  const im = h('img', { src: url, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
  im.onerror = () => im.replaceWith(fallback());
  return im;
}

function clipButton(c: Clip) {
  const b = h('button', { type: 'button', class: 'wr-btn wr-btn--gold' }, '▶ לצפייה בקליפ');
  b.onclick = () => window.open(c.video_url?.includes('kick.com') ? c.video_url : `https://kick.com/odedsvr/clips/${c.id}`, '_blank', 'noopener');
  return b;
}

start().catch((e) => {
  console.error(e);
  root.replaceChildren(h('p', { class: 'wr-loading' }, 'לא הצלחנו לטעון. נסו לרענן.'));
});
