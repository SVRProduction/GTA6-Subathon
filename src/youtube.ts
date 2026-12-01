// קישורי YouTube של העצירות: זיהוי הסרטון ותמונה ממוזערת
const RE = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|live\/|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/;

/** מזהה הסרטון (11 תווים) מתוך כל צורה של קישור YouTube, או null */
export function ytId(url: string | null | undefined): string | null {
  return (url ?? '').match(RE)?.[1] ?? null;
}
/** תמונה ממוזערת של הסרטון (mq = 320×180, hq = 480×360, maxres = 1280×720 כשיש) */
export const ytThumbUrl = (id: string, q: 'mqdefault' | 'hqdefault' | 'maxresdefault' = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
/** תמונה ממוזערת לעצירה לפי הקישור שלה */
export const ytThumbOf = (url: string | null | undefined, q?: 'mqdefault' | 'hqdefault' | 'maxresdefault') => {
  const id = ytId(url);
  return id ? ytThumbUrl(id, q) : null;
};
