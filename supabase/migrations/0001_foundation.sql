-- 0001_foundation.sql
-- Extensions, shared helper functions and search-text normalization.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Slug helper: lowercase, ascii-ish, hyphen separated. Urdu/Arabic letters are
-- kept so that a Urdu-only name still yields a usable slug; the app normally
-- supplies English slugs.
-- ---------------------------------------------------------------------------
create or replace function public.slugify(input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from
    regexp_replace(
      regexp_replace(lower(coalesce(input, '')), '[^a-z0-9؀-ۿ]+', '-', 'g'),
      '-{2,}', '-', 'g')
  )
$$;

-- ---------------------------------------------------------------------------
-- Immutable wrapper so unaccent() can be used in indexes / generated columns.
-- ---------------------------------------------------------------------------
create or replace function public.immutable_unaccent(input text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, input)
$$;

-- ---------------------------------------------------------------------------
-- Search normalization.
--  * lower-cases, strips Latin accents
--  * folds Arabic/Urdu letter variants (ي/ى/ی, ك/ک, ہ/ھ/ه/ۃ, أ/إ/آ/ٱ) and removes diacritics + tatweel
--  * converts common fraction / measurement phrasing so "1/2 inch", "0.5 inch",
--    "half inch" and "12 mm" / "12mm" meet in the middle.
-- English stemming is deliberately NOT applied (Urdu has no English stemmer).
-- ---------------------------------------------------------------------------
create or replace function public.normalize_search(input text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  t text;
begin
  if input is null then return ''; end if;
  t := lower(public.immutable_unaccent(input));

  -- Arabic-script folding to canonical URDU letters (explicit code points: many of these glyphs look alike).
  --   yeh  : ي U+064A, ى U+0649           -> ی U+06CC
  --   kaf  : ك U+0643                      -> ک U+06A9
  --   heh  : ۃ U+06C3, ه U+0647, ھ U+06BE -> ہ U+06C1
  --   alef : أ U+0623, إ U+0625, آ U+0622, ٱ U+0671 -> ا U+0627
  t := translate(t,
    U&'\064A\0649\0643\06C3\0647\06BE\0623\0625\0622\0671',
    U&'\06CC\06CC\06A9\06C1\06C1\06C1\0627\0627\0627\0627');
  -- remove short vowels / diacritics (U+064B-U+065F, U+0670) and tatweel (U+0640)
  t := regexp_replace(t, '[ً-ٰٟـ]', '', 'g');

  -- word fractions
  t := regexp_replace(t, '\mhalf\M', '0.5', 'g');
  t := regexp_replace(t, '\mquarter\M', '0.25', 'g');
  t := regexp_replace(t, '\m(three[- ]quarters?|three[- ]fourths?)\M', '0.75', 'g');

  -- numeric fractions 1/2, 3/4, 1/4, 1/8, 3/8, 5/8, 7/8 (and mixed "1 1/2")
  t := regexp_replace(t, '(\d+)\s+1/2', '\1.5', 'g');
  t := regexp_replace(t, '(\d+)\s+1/4', '\1.25', 'g');
  t := regexp_replace(t, '(\d+)\s+3/4', '\1.75', 'g');
  t := regexp_replace(t, '\m1/2\M', '0.5', 'g');
  t := regexp_replace(t, '\m1/4\M', '0.25', 'g');
  t := regexp_replace(t, '\m3/4\M', '0.75', 'g');
  t := regexp_replace(t, '\m1/8\M', '0.125', 'g');
  t := regexp_replace(t, '\m3/8\M', '0.375', 'g');
  t := regexp_replace(t, '\m5/8\M', '0.625', 'g');
  t := regexp_replace(t, '\m7/8\M', '0.875', 'g');

  -- unit spelling: attach/detach and canonicalize
  t := regexp_replace(t, '(\d)\s*(?:inches|inch|in|")(?![a-z])', '\1 inch', 'g');
  t := regexp_replace(t, '(\d)\s*(?:millimeters|millimetres|millimeter|millimetre|mm)(?![a-z])', '\1 mm', 'g');
  t := regexp_replace(t, '(\d)\s*(?:centimeters|centimetres|centimeter|centimetre|cm)(?![a-z])', '\1 cm', 'g');
  t := regexp_replace(t, '(\d)\s*(?:feet|foot|ft)(?![a-z])', '\1 ft', 'g');
  t := regexp_replace(t, '(\d)\s*(?:meters|metres|meter|metre|m)(?![a-z])', '\1 m', 'g');

  -- punctuation to spaces (keep digits, dots between digits, letters incl. Arabic script)
  t := regexp_replace(t, '[^a-z0-9؀-ۿ.]+', ' ', 'g');
  t := regexp_replace(t, '(?<!\d)\.|\.(?!\d)', ' ', 'g');
  t := regexp_replace(t, '\s+', ' ', 'g');
  return trim(t);
end;
$$;

-- ---------------------------------------------------------------------------
-- Human-friendly document numbers, e.g. ENQ-2026-000123. One sequence per prefix.
-- ---------------------------------------------------------------------------
create table public.number_sequences (
  prefix text not null,
  year integer not null,
  last_value bigint not null default 0,
  primary key (prefix, year)
);
alter table public.number_sequences enable row level security;

create or replace function public.next_reference(p_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year integer := extract(year from (now() at time zone 'Asia/Karachi'))::integer;
  v_val bigint;
begin
  insert into public.number_sequences as s (prefix, year, last_value)
  values (p_prefix, v_year, 1)
  on conflict (prefix, year) do update set last_value = s.last_value + 1
  returning last_value into v_val;
  return p_prefix || '-' || v_year::text || '-' || lpad(v_val::text, 6, '0');
end;
$$;

revoke all on function public.next_reference(text) from public, anon, authenticated;
grant execute on function public.next_reference(text) to service_role;
