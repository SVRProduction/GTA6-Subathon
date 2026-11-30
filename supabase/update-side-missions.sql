-- משימות צד: סימון לכל עצירה (ברירת מחדל: משימה ראשית). להריץ פעם אחת ב-SQL Editor. אין סודות. בטוח להריץ שוב.
alter table public.missions add column if not exists is_side boolean not null default false;
