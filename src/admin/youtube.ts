// ניהול מרוכז של קישורי YouTube של כל העצירות: חיפוש, סינון, עריכה/החלפה/מחיקה, וסימון משימת צד.
// כל שמירה מעדכנת את העצירה עצמה (אותה שורה ב-missions), והאתר מתעדכן תוך כ-10 שניות.
import { h } from '../dom';
import { isSide as sideOf, type Data, type Mission, type Store } from '../data/types';
import { ytId, ytThumbUrl } from '../youtube';

type Filter = 'all' | 'main' | 'side' | 'none' | 'other';
const FILTERS: Array<[Filter, string]> = [
  ['all', 'הכל'],
  ['main', 'ראשיות'],
  ['side', 'צד'],
  ['none', 'בלי קישור'],
  ['other', 'לא YouTube'],
];

// נשמר בין בנייה לבנייה של העמוד (הוא נבנה מחדש בכל שינוי)
let query = '';
let filter: Filter = 'all';
const pending = new Map<string, string>();

export function youtubePanel(ctx: {
  data: Data;
  store: Store;
  run: (action: () => Promise<void>, ok?: string) => Promise<boolean>;
  twice: (e: MouseEvent, action: () => void) => void;
}) {
  const { data, store, run, twice } = ctx;
  const published = data.missions;
  const all: Array<{ m: Mission; no: number | null }> = [
    ...published.map((m, i) => ({ m, no: i + 1 })),
    ...(data.drafts ?? []).map((m) => ({ m, no: null })),
  ];
  const isSide = (m: Mission) => sideOf(m);
  const countMain = all.filter((x) => !isSide(x.m)).length;
  const countSide = all.length - countMain;
  const countNone = all.filter((x) => !x.m.recap_url).length;

  const save = (m: Mission, patch: Partial<Mission>, ok: string) =>
    run(async () => {
      await store.saveMission({ ...m, ...patch });
      pending.delete(m.id);
    }, ok);

  const row = ({ m, no }: { m: Mission; no: number | null }) => {
    const cur = pending.get(m.id) ?? m.recap_url ?? '';
    const input = h('input', { type: 'url', class: 'yt__input', dir: 'ltr', value: cur, placeholder: 'https://youtu.be/…', ariaLabel: `קישור YouTube: ${m.title}` });
    const id = () => ytId(input.value.trim());
    const thumb = h('a', { class: 'yt__thumb', target: '_blank', rel: 'noopener', title: 'פתיחת הסרטון' });
    const warn = h('small', { class: 'yt__warn' });
    const saveBtn = h('button', { type: 'button', class: 'primary' }, 'שמירה');
    const sync = () => {
      const v = input.value.trim();
      const dirty = v !== (m.recap_url ?? '');
      if (dirty) pending.set(m.id, input.value);
      else pending.delete(m.id);
      li.classList.toggle('is-dirty', dirty);
      saveBtn.disabled = !dirty;
      const vid = id();
      thumb.replaceChildren(vid ? h('img', { src: ytThumbUrl(vid), alt: '', loading: 'lazy' }) : h('span', {}, v ? '🔗' : '—'));
      if (v) thumb.setAttribute('href', v);
      else thumb.removeAttribute('href');
      warn.textContent = v && !vid ? 'זה לא קישור YouTube – יישמר בכל זאת (Kick / mp4 עובדים)' : '';
    };
    const doSave = () => {
      const v = input.value.trim();
      if (v && !/^https?:\/\//i.test(v)) return void (warn.textContent = 'קישור צריך להתחיל ב-https://');
      save(m, { recap_url: v || null }, v ? `הקישור של "${m.title}" עודכן` : `הקישור של "${m.title}" נמחק`);
    };
    input.oninput = sync;
    input.onkeydown = (e) => e.key === 'Enter' && (e.preventDefault(), doSave());
    saveBtn.onclick = doSave;
    const del = h('button', { type: 'button', class: 'danger', disabled: !m.recap_url }, 'מחיקה');
    del.onclick = (e: MouseEvent) => twice(e, () => save(m, { recap_url: null }, `הקישור של "${m.title}" נמחק`));
    const side = h('input', { type: 'checkbox', checked: isSide(m) });
    side.onchange = () => save(m, { kind: side.checked ? 'moment' : 'mission' }, side.checked ? `"${m.title}" סומנה כמשימת צד` : `"${m.title}" חזרה למשימות הראשיות`);
    const li = h(
      'li',
      { class: `yt__row${m.published === false ? ' is-draft' : ''}` },
      thumb,
      h(
        'div',
        { class: 'yt__info' },
        h('strong', {}, `${no != null ? `${no}. ` : ''}${m.is_milestone ? '🏆 ' : ''}${m.title || '(ללא שם)'}`),
        h('small', {}, [m.published === false ? 'טיוטה' : null, m.chapter].filter(Boolean).join(' · ') || (isSide(m) ? 'משימת צד' : 'משימה ראשית')),
      ),
      h('div', { class: 'yt__edit' }, input, warn),
      h('div', { class: 'ops' }, saveBtn, del),
      h('label', { class: 'yt__side', title: 'משימת צד' }, side, h('span', {}, 'צד')),
    );
    sync();
    return li;
  };

  const search = h('input', { type: 'search', class: 'yt__search', placeholder: 'חיפוש לפי שם המשימה…', value: query });
  const chips = h('div', { class: 'yt__chips', role: 'radiogroup', ariaLabel: 'סינון' });
  const groups = h('div', { class: 'yt__groups' });
  const draw = () => {
    chips.replaceChildren(
      ...FILTERS.map(([f, label]) => {
        const n = f === 'all' ? all.length : f === 'main' ? countMain : f === 'side' ? countSide : f === 'none' ? countNone : all.filter((x) => x.m.recap_url && !ytId(x.m.recap_url)).length;
        const b = h('button', { type: 'button', class: 'yt__chip', role: 'radio', ariaChecked: String(filter === f) }, `${label} (${n})`);
        b.onclick = () => ((filter = f), draw());
        return b;
      }),
    );
    const q = query.trim().toLowerCase();
    const shown = all.filter(({ m }) => {
      if (q && !`${m.title} ${m.chapter ?? ''}`.toLowerCase().includes(q)) return false;
      if (filter === 'main') return !isSide(m);
      if (filter === 'side') return isSide(m);
      if (filter === 'none') return !m.recap_url;
      if (filter === 'other') return !!m.recap_url && !ytId(m.recap_url);
      return true;
    });
    const main = shown.filter((x) => !isSide(x.m));
    const sideList = shown.filter((x) => isSide(x.m));
    const group = (cls: string, title: string, items: typeof shown, empty: string) =>
      h('section', { class: `yt__group ${cls}` }, h('h3', {}, `${title} (${items.length})`), items.length ? h('ul', { class: 'yt__list' }, ...items.map(row)) : h('p', { class: 'empty' }, empty));
    groups.replaceChildren(
      ...(filter === 'side' ? [] : [group('yt__group--main', 'משימות ראשיות', main, q ? 'אין משימה ראשית בשם הזה' : 'אין משימות ראשיות')]),
      ...(filter === 'main' ? [] : [group('yt__group--side', 'משימות צד', sideList, q ? 'אין משימת צד בשם הזה' : 'אין עדיין משימות צד. מסמנים "צד" ליד משימה כדי להעביר אותה לכאן.')]),
    );
  };
  search.oninput = () => ((query = search.value), draw());
  draw();

  return h(
    'details',
    { class: 'fold yt', open: true },
    h('summary', {}, h('span', {}, `קישורי YouTube (${all.length})`), h('small', {}, `ראשיות ${countMain} · צד ${countSide}${countNone ? ` · בלי קישור ${countNone}` : ''}`)),
    h(
      'div',
      { class: 'yt__body' },
      h('p', { class: 'muted' }, 'כל הסרטונים של המסע במקום אחד. משנים קישור ולוחצים "שמירה" (או Enter) – העצירה באתר מתעדכנת תוך כמה שניות.'),
      h('div', { class: 'yt__bar' }, search, chips),
      groups,
    ),
  );
}
