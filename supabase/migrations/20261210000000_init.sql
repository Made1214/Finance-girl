-- Finance Girl — esquema espejo del servidor (DATA-MODEL §12.2, D-21, ADR 0002, C-20, C-21).
--
-- Diseño:
--   * Las tablas viven en el esquema `finance`, que NO se expone a la Data API (no está en
--     [api].schemas de supabase/config.toml). El acceso es solo por las RPC de `public`:
--     push_changes, pull_changes (security invoker) y delete_my_account (security definer, porque
--     tiene que borrar la fila de auth.users).
--   * Como las RPC son security invoker, el rol `authenticated` necesita privilegios sobre las
--     tablas; RLS (`user_id = auth.uid()`) aísla a cada usuaria. `anon` y `public` no tienen nada.
--   * Clave primaria (user_id, id): las categorías semilla comparten UUID fijos entre usuarias.
--   * Sin claves foráneas entre entidades: un lote puede traer hijos antes que padres y las
--     invariantes entre filas se revisan en el cliente con validateStore (§12.4). Solo se validan
--     el formato y los límites de cada fila (D-02, D-10), igual que las CHECK de SQLite (§4).
--   * server_seq sale de una secuencia global asignada por trigger en cada INSERT/UPDATE. Para que
--     el cursor de pull no se salte filas, push_changes serializa las escrituras de cada usuaria con
--     un advisory lock: dentro de una usuaria, el orden de server_seq es el orden de commit.
--   * Formato de intercambio: cada cambio es el SyncRow del dominio
--     `{ "entity": "movement", "deviceId": "<uuid>", "row": { ...campos camelCase... } }`.

create schema if not exists finance;
comment on schema finance is 'Finance Girl: datos sincronizados. No exponer en la Data API; acceso por RPC.';

revoke all on schema finance from public;

create sequence finance.server_seq as bigint;

-- ---------------------------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------------------------

create table finance.institutions (
  user_id          uuid        not null references auth.users (id) on delete cascade,
  id               uuid        not null,
  name             text        not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  normalized_name  text        not null,
  created_at       timestamptz not null,
  updated_at       timestamptz not null,
  updated_by       uuid        not null,
  deleted_at       timestamptz,
  server_seq       bigint      not null,
  primary key (user_id, id)
);

create table finance.accounts (
  user_id                uuid        not null references auth.users (id) on delete cascade,
  id                     uuid        not null,
  name                   text        not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  kind                   text        not null check (kind in ('cash', 'bank', 'credit_card')),
  currency               text        not null check (currency ~ '^[A-Z]{3}$'),
  opening_balance_minor  bigint      not null check (opening_balance_minor between -999999999999 and 999999999999),
  opening_date           date        not null,
  institution_id         uuid,
  credit_limit_minor     bigint      check (credit_limit_minor between 1 and 999999999999),
  archived_at            timestamptz,
  created_at             timestamptz not null,
  updated_at             timestamptz not null,
  updated_by             uuid        not null,
  deleted_at             timestamptz,
  server_seq             bigint      not null,
  primary key (user_id, id),
  check (kind <> 'cash' or institution_id is null),
  check (kind = 'credit_card' or credit_limit_minor is null)
);

create table finance.categories (
  user_id          uuid        not null references auth.users (id) on delete cascade,
  id               uuid        not null,
  kind             text        not null check (kind in ('expense', 'income')),
  name             text        not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  normalized_name  text        not null,
  sort_order       bigint      not null check (sort_order between -9007199254740991 and 9007199254740991),
  archived_at      timestamptz,
  created_at       timestamptz not null,
  updated_at       timestamptz not null,
  updated_by       uuid        not null,
  deleted_at       timestamptz,
  server_seq       bigint      not null,
  primary key (user_id, id)
);

create table finance.merchants (
  user_id          uuid        not null references auth.users (id) on delete cascade,
  id               uuid        not null,
  name             text        not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  normalized_name  text        not null,
  created_at       timestamptz not null,
  updated_at       timestamptz not null,
  updated_by       uuid        not null,
  deleted_at       timestamptz,
  server_seq       bigint      not null,
  primary key (user_id, id)
);

create table finance.movements (
  user_id             uuid        not null references auth.users (id) on delete cascade,
  id                  uuid        not null,
  type                text        not null check (type in ('income', 'expense', 'refund', 'transfer')),
  amount_minor        bigint      not null check (amount_minor between 1 and 999999999999),
  currency            text        not null check (currency ~ '^[A-Z]{3}$'),
  account_id          uuid        not null,
  counter_account_id  uuid,
  category_id         uuid,
  merchant_id         uuid,
  refund_of_id        uuid,
  occurred_on         date        not null,
  note                text        check (char_length(note) between 1 and 500),
  created_at          timestamptz not null,
  updated_at          timestamptz not null,
  updated_by          uuid        not null,
  deleted_at          timestamptz,
  server_seq          bigint      not null,
  primary key (user_id, id),
  check ((type = 'transfer') = (counter_account_id is not null)),
  check (counter_account_id is null or counter_account_id <> account_id),
  check (type <> 'transfer' or (category_id is null and merchant_id is null)),
  check (type not in ('expense', 'refund') or category_id is not null),
  check (type in ('expense', 'refund') or merchant_id is null),
  check (type = 'refund' or refund_of_id is null),
  check (refund_of_id is null or refund_of_id <> id)
);

-- Cursor de pull y purga de tombstones.
create index institutions_user_seq on finance.institutions (user_id, server_seq);
create index accounts_user_seq     on finance.accounts     (user_id, server_seq);
create index categories_user_seq   on finance.categories   (user_id, server_seq);
create index merchants_user_seq    on finance.merchants    (user_id, server_seq);
create index movements_user_seq    on finance.movements    (user_id, server_seq);
create index institutions_deleted  on finance.institutions (deleted_at) where deleted_at is not null;
create index accounts_deleted      on finance.accounts     (deleted_at) where deleted_at is not null;
create index categories_deleted    on finance.categories   (deleted_at) where deleted_at is not null;
create index merchants_deleted     on finance.merchants    (deleted_at) where deleted_at is not null;
create index movements_deleted     on finance.movements    (deleted_at) where deleted_at is not null;

-- ---------------------------------------------------------------------------------------------
-- server_seq monótono (§12.2)
-- ---------------------------------------------------------------------------------------------

create function finance.assign_server_seq() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_seq := nextval('finance.server_seq');
  return new;
end
$$;

create trigger institutions_server_seq before insert or update on finance.institutions
  for each row execute function finance.assign_server_seq();
create trigger accounts_server_seq before insert or update on finance.accounts
  for each row execute function finance.assign_server_seq();
create trigger categories_server_seq before insert or update on finance.categories
  for each row execute function finance.assign_server_seq();
create trigger merchants_server_seq before insert or update on finance.merchants
  for each row execute function finance.assign_server_seq();
create trigger movements_server_seq before insert or update on finance.movements
  for each row execute function finance.assign_server_seq();

-- ---------------------------------------------------------------------------------------------
-- RLS: cada usuaria solo ve y escribe sus filas. No hay política de DELETE: el borrado es una
-- marca (deleted_at); las filas solo se eliminan con delete_my_account o con la purga.
-- ---------------------------------------------------------------------------------------------

alter table finance.institutions enable row level security;
alter table finance.accounts     enable row level security;
alter table finance.categories   enable row level security;
alter table finance.merchants    enable row level security;
alter table finance.movements    enable row level security;

create policy own_select on finance.institutions for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on finance.institutions for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on finance.institutions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_select on finance.accounts for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on finance.accounts for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on finance.accounts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_select on finance.categories for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on finance.categories for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on finance.categories for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_select on finance.merchants for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on finance.merchants for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on finance.merchants for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_select on finance.movements for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on finance.movements for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on finance.movements for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Conversión fila ↔ JSON del dominio (camelCase) y JSON canónico (C-20)
-- ---------------------------------------------------------------------------------------------

/** 'YYYY-MM-DDTHH:mm:ss.sssZ', igual que Date#toISOString. */
create function finance.fmt_ts(t timestamptz) returns text
language sql stable
set search_path = ''
as $$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

create function finance.fmt_date(d date) returns text
language sql stable
set search_path = ''
as $$ select to_char(d, 'YYYY-MM-DD') $$;

/**
 * Igual que canonicalJson del dominio (src/domain/sync/lww.ts): claves ordenadas, sin espacios.
 * Las claves se ordenan por bytes UTF-8 (collation "C"), que coincide con el orden por unidades
 * UTF-16 del dominio salvo entre caracteres suplementarios y U+E000..U+FFFF (las claves son ASCII).
 */
create function finance.canonical_json(j jsonb) returns text
language plpgsql immutable strict
set search_path = ''
as $$
declare
  out text;
begin
  case jsonb_typeof(j)
    when 'object' then
      select '{' || coalesce(string_agg(to_jsonb(e.key)::text || ':' || finance.canonical_json(e.value), ','
                                        order by e.key collate "C"), '') || '}'
        into out from jsonb_each(j) as e;
    when 'array' then
      select '[' || coalesce(string_agg(finance.canonical_json(e.value), ',' order by e.ord), '') || ']'
        into out from jsonb_array_elements(j) with ordinality as e(value, ord);
    else
      out := j::text;
  end case;
  return out;
end
$$;

create function finance.institution_json(r finance.institutions) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'name', r.name, 'normalizedName', r.normalized_name,
    'createdAt', finance.fmt_ts(r.created_at), 'updatedAt', finance.fmt_ts(r.updated_at),
    'deletedAt', finance.fmt_ts(r.deleted_at))
$$;

create function finance.account_json(r finance.accounts) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'name', r.name, 'kind', r.kind, 'currency', r.currency,
    'openingBalanceMinor', r.opening_balance_minor, 'openingDate', finance.fmt_date(r.opening_date),
    'institutionId', r.institution_id, 'creditLimitMinor', r.credit_limit_minor,
    'archivedAt', finance.fmt_ts(r.archived_at),
    'createdAt', finance.fmt_ts(r.created_at), 'updatedAt', finance.fmt_ts(r.updated_at),
    'deletedAt', finance.fmt_ts(r.deleted_at))
$$;

create function finance.category_json(r finance.categories) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'name', r.name, 'normalizedName', r.normalized_name,
    'sortOrder', r.sort_order, 'archivedAt', finance.fmt_ts(r.archived_at),
    'createdAt', finance.fmt_ts(r.created_at), 'updatedAt', finance.fmt_ts(r.updated_at),
    'deletedAt', finance.fmt_ts(r.deleted_at))
$$;

create function finance.merchant_json(r finance.merchants) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'name', r.name, 'normalizedName', r.normalized_name,
    'createdAt', finance.fmt_ts(r.created_at), 'updatedAt', finance.fmt_ts(r.updated_at),
    'deletedAt', finance.fmt_ts(r.deleted_at))
$$;

create function finance.movement_json(r finance.movements) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'type', r.type, 'amountMinor', r.amount_minor, 'currency', r.currency,
    'accountId', r.account_id, 'counterAccountId', r.counter_account_id,
    'categoryId', r.category_id, 'merchantId', r.merchant_id, 'refundOfId', r.refund_of_id,
    'occurredOn', finance.fmt_date(r.occurred_on), 'note', r.note,
    'createdAt', finance.fmt_ts(r.created_at), 'updatedAt', finance.fmt_ts(r.updated_at),
    'deletedAt', finance.fmt_ts(r.deleted_at))
$$;

-- ---------------------------------------------------------------------------------------------
-- Lectura estricta de los campos entrantes. Cualquier error aborta el lote completo (22023): el
-- cliente no da por subidas filas que el servidor no guardó.
-- ---------------------------------------------------------------------------------------------

create function finance.bad_row(what text, detail text) returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'invalid_row: % (%)', what, detail using errcode = '22023';
end
$$;

create function finance.expect_keys(j jsonb, keys text[], what text) returns void
language plpgsql
set search_path = ''
as $$
declare
  got text[];
begin
  if j is null or jsonb_typeof(j) <> 'object' then
    perform finance.bad_row(what, 'not an object');
  end if;
  select coalesce(array_agg(k order by k collate "C"), '{}') into got from jsonb_object_keys(j) as k;
  if got <> (select array_agg(k order by k collate "C") from unnest(keys) as k) then
    perform finance.bad_row(what, 'keys ' || array_to_string(got, ','));
  end if;
end
$$;

create function finance.read_uuid(j jsonb, k text, nullable boolean) returns uuid
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(j -> k) = 'null' and nullable then
    return null;
  end if;
  if jsonb_typeof(j -> k) is distinct from 'string'
     or (j ->> k) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform finance.bad_row(k, 'uuid');
  end if;
  return (j ->> k)::uuid;
end
$$;

create function finance.read_text(j jsonb, k text, nullable boolean) returns text
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(j -> k) = 'null' and nullable then
    return null;
  end if;
  if jsonb_typeof(j -> k) is distinct from 'string' then
    perform finance.bad_row(k, 'text');
  end if;
  return j ->> k;
end
$$;

create function finance.read_int(j jsonb, k text, nullable boolean) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  n numeric;
begin
  if jsonb_typeof(j -> k) = 'null' and nullable then
    return null;
  end if;
  if jsonb_typeof(j -> k) is distinct from 'number' then
    perform finance.bad_row(k, 'integer');
  end if;
  n := (j ->> k)::numeric;
  if n <> trunc(n) or abs(n) > 9007199254740991 then
    perform finance.bad_row(k, 'safe integer');
  end if;
  return n::bigint;
end
$$;

/** UtcTimestamp exacto: se rechaza todo lo que no vuelva a dar el mismo texto (p. ej. segundo 60). */
create function finance.read_ts(j jsonb, k text, nullable boolean) returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  s text;
  t timestamptz;
begin
  if jsonb_typeof(j -> k) = 'null' and nullable then
    return null;
  end if;
  s := j ->> k;
  if jsonb_typeof(j -> k) is distinct from 'string'
     or s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' then
    perform finance.bad_row(k, 'timestamp');
  end if;
  begin
    t := s::timestamptz;
  exception when others then
    perform finance.bad_row(k, 'timestamp');
  end;
  if finance.fmt_ts(t) <> s then
    perform finance.bad_row(k, 'timestamp');
  end if;
  return t;
end
$$;

/** CivilDate 'YYYY-MM-DD' válida del calendario (D-10). */
create function finance.read_date(j jsonb, k text) returns date
language plpgsql
set search_path = ''
as $$
declare
  s text := j ->> k;
  d date;
begin
  if jsonb_typeof(j -> k) is distinct from 'string' or s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    perform finance.bad_row(k, 'date');
  end if;
  begin
    d := s::date;
  exception when others then
    perform finance.bad_row(k, 'date');
  end;
  if finance.fmt_date(d) <> s then
    perform finance.bad_row(k, 'date');
  end if;
  return d;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- LWW (C-20): mismo orden total que compareVersions/incomingWins del dominio.
--   1) updated_at mayor; 2) updated_by (device_id) mayor; 3) JSON canónico mayor.
-- Estrictamente mayor: reaplicar la misma versión es un no-op (EJ-S4).
-- ---------------------------------------------------------------------------------------------

create function finance.incoming_wins(
  in_at timestamptz, in_by uuid, in_json jsonb,
  st_at timestamptz, st_by uuid, st_json jsonb
) returns boolean
language sql immutable
set search_path = ''
as $$
  select case
    when in_at <> st_at then in_at > st_at
    when in_by <> st_by then in_by::text collate "C" > st_by::text collate "C"
    else finance.canonical_json(in_json) collate "C" > finance.canonical_json(st_json) collate "C"
  end
$$;

-- Cada apply_* devuelve el server_seq asignado, o null si la versión guardada gana.

create function finance.apply_institution(p_user uuid, p_by uuid, j jsonb) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  n finance.institutions;
  s finance.institutions;
  seq bigint;
begin
  perform finance.expect_keys(j, array['id', 'name', 'normalizedName', 'createdAt', 'updatedAt', 'deletedAt'], 'institution');
  n.user_id := p_user;
  n.id := finance.read_uuid(j, 'id', false);
  n.name := finance.read_text(j, 'name', false);
  n.normalized_name := finance.read_text(j, 'normalizedName', false);
  n.created_at := finance.read_ts(j, 'createdAt', false);
  n.updated_at := finance.read_ts(j, 'updatedAt', false);
  n.deleted_at := finance.read_ts(j, 'deletedAt', true);
  n.updated_by := p_by;
  select * into s from finance.institutions where user_id = p_user and id = n.id for update;
  if found and not finance.incoming_wins(n.updated_at, n.updated_by, finance.institution_json(n),
                                         s.updated_at, s.updated_by, finance.institution_json(s)) then
    -- Pierde por LWW, pero se valida igual (las CHECK se evalúan antes del conflicto): un
    -- cambio inválido nunca se acepta en silencio.
    insert into finance.institutions select n.* on conflict (user_id, id) do nothing;
    return null;
  end if;
  insert into finance.institutions select n.*
  on conflict (user_id, id) do update set
    name = excluded.name, normalized_name = excluded.normalized_name,
    created_at = excluded.created_at, updated_at = excluded.updated_at,
    updated_by = excluded.updated_by, deleted_at = excluded.deleted_at
  returning server_seq into seq;
  return seq;
end
$$;

create function finance.apply_account(p_user uuid, p_by uuid, j jsonb) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  n finance.accounts;
  s finance.accounts;
  seq bigint;
begin
  perform finance.expect_keys(j, array['id', 'name', 'kind', 'currency', 'openingBalanceMinor', 'openingDate',
    'institutionId', 'creditLimitMinor', 'archivedAt', 'createdAt', 'updatedAt', 'deletedAt'], 'account');
  n.user_id := p_user;
  n.id := finance.read_uuid(j, 'id', false);
  n.name := finance.read_text(j, 'name', false);
  n.kind := finance.read_text(j, 'kind', false);
  n.currency := finance.read_text(j, 'currency', false);
  n.opening_balance_minor := finance.read_int(j, 'openingBalanceMinor', false);
  n.opening_date := finance.read_date(j, 'openingDate');
  n.institution_id := finance.read_uuid(j, 'institutionId', true);
  n.credit_limit_minor := finance.read_int(j, 'creditLimitMinor', true);
  n.archived_at := finance.read_ts(j, 'archivedAt', true);
  n.created_at := finance.read_ts(j, 'createdAt', false);
  n.updated_at := finance.read_ts(j, 'updatedAt', false);
  n.deleted_at := finance.read_ts(j, 'deletedAt', true);
  n.updated_by := p_by;
  select * into s from finance.accounts where user_id = p_user and id = n.id for update;
  if found and not finance.incoming_wins(n.updated_at, n.updated_by, finance.account_json(n),
                                         s.updated_at, s.updated_by, finance.account_json(s)) then
    -- Pierde por LWW, pero se valida igual (las CHECK se evalúan antes del conflicto): un
    -- cambio inválido nunca se acepta en silencio.
    insert into finance.accounts select n.* on conflict (user_id, id) do nothing;
    return null;
  end if;
  insert into finance.accounts select n.*
  on conflict (user_id, id) do update set
    name = excluded.name, kind = excluded.kind, currency = excluded.currency,
    opening_balance_minor = excluded.opening_balance_minor, opening_date = excluded.opening_date,
    institution_id = excluded.institution_id, credit_limit_minor = excluded.credit_limit_minor,
    archived_at = excluded.archived_at, created_at = excluded.created_at,
    updated_at = excluded.updated_at, updated_by = excluded.updated_by, deleted_at = excluded.deleted_at
  returning server_seq into seq;
  return seq;
end
$$;

create function finance.apply_category(p_user uuid, p_by uuid, j jsonb) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  n finance.categories;
  s finance.categories;
  seq bigint;
begin
  perform finance.expect_keys(j, array['id', 'kind', 'name', 'normalizedName', 'sortOrder', 'archivedAt',
    'createdAt', 'updatedAt', 'deletedAt'], 'category');
  n.user_id := p_user;
  n.id := finance.read_uuid(j, 'id', false);
  n.kind := finance.read_text(j, 'kind', false);
  n.name := finance.read_text(j, 'name', false);
  n.normalized_name := finance.read_text(j, 'normalizedName', false);
  n.sort_order := finance.read_int(j, 'sortOrder', false);
  n.archived_at := finance.read_ts(j, 'archivedAt', true);
  n.created_at := finance.read_ts(j, 'createdAt', false);
  n.updated_at := finance.read_ts(j, 'updatedAt', false);
  n.deleted_at := finance.read_ts(j, 'deletedAt', true);
  n.updated_by := p_by;
  select * into s from finance.categories where user_id = p_user and id = n.id for update;
  if found and not finance.incoming_wins(n.updated_at, n.updated_by, finance.category_json(n),
                                         s.updated_at, s.updated_by, finance.category_json(s)) then
    -- Pierde por LWW, pero se valida igual (las CHECK se evalúan antes del conflicto): un
    -- cambio inválido nunca se acepta en silencio.
    insert into finance.categories select n.* on conflict (user_id, id) do nothing;
    return null;
  end if;
  insert into finance.categories select n.*
  on conflict (user_id, id) do update set
    kind = excluded.kind, name = excluded.name, normalized_name = excluded.normalized_name,
    sort_order = excluded.sort_order, archived_at = excluded.archived_at,
    created_at = excluded.created_at, updated_at = excluded.updated_at,
    updated_by = excluded.updated_by, deleted_at = excluded.deleted_at
  returning server_seq into seq;
  return seq;
end
$$;

create function finance.apply_merchant(p_user uuid, p_by uuid, j jsonb) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  n finance.merchants;
  s finance.merchants;
  seq bigint;
begin
  perform finance.expect_keys(j, array['id', 'name', 'normalizedName', 'createdAt', 'updatedAt', 'deletedAt'], 'merchant');
  n.user_id := p_user;
  n.id := finance.read_uuid(j, 'id', false);
  n.name := finance.read_text(j, 'name', false);
  n.normalized_name := finance.read_text(j, 'normalizedName', false);
  n.created_at := finance.read_ts(j, 'createdAt', false);
  n.updated_at := finance.read_ts(j, 'updatedAt', false);
  n.deleted_at := finance.read_ts(j, 'deletedAt', true);
  n.updated_by := p_by;
  select * into s from finance.merchants where user_id = p_user and id = n.id for update;
  if found and not finance.incoming_wins(n.updated_at, n.updated_by, finance.merchant_json(n),
                                         s.updated_at, s.updated_by, finance.merchant_json(s)) then
    -- Pierde por LWW, pero se valida igual (las CHECK se evalúan antes del conflicto): un
    -- cambio inválido nunca se acepta en silencio.
    insert into finance.merchants select n.* on conflict (user_id, id) do nothing;
    return null;
  end if;
  insert into finance.merchants select n.*
  on conflict (user_id, id) do update set
    name = excluded.name, normalized_name = excluded.normalized_name,
    created_at = excluded.created_at, updated_at = excluded.updated_at,
    updated_by = excluded.updated_by, deleted_at = excluded.deleted_at
  returning server_seq into seq;
  return seq;
end
$$;

create function finance.apply_movement(p_user uuid, p_by uuid, j jsonb) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  n finance.movements;
  s finance.movements;
  seq bigint;
begin
  perform finance.expect_keys(j, array['id', 'type', 'amountMinor', 'currency', 'accountId', 'counterAccountId',
    'categoryId', 'merchantId', 'refundOfId', 'occurredOn', 'note', 'createdAt', 'updatedAt', 'deletedAt'], 'movement');
  n.user_id := p_user;
  n.id := finance.read_uuid(j, 'id', false);
  n.type := finance.read_text(j, 'type', false);
  n.amount_minor := finance.read_int(j, 'amountMinor', false);
  n.currency := finance.read_text(j, 'currency', false);
  n.account_id := finance.read_uuid(j, 'accountId', false);
  n.counter_account_id := finance.read_uuid(j, 'counterAccountId', true);
  n.category_id := finance.read_uuid(j, 'categoryId', true);
  n.merchant_id := finance.read_uuid(j, 'merchantId', true);
  n.refund_of_id := finance.read_uuid(j, 'refundOfId', true);
  n.occurred_on := finance.read_date(j, 'occurredOn');
  n.note := finance.read_text(j, 'note', true);
  n.created_at := finance.read_ts(j, 'createdAt', false);
  n.updated_at := finance.read_ts(j, 'updatedAt', false);
  n.deleted_at := finance.read_ts(j, 'deletedAt', true);
  n.updated_by := p_by;
  select * into s from finance.movements where user_id = p_user and id = n.id for update;
  if found and not finance.incoming_wins(n.updated_at, n.updated_by, finance.movement_json(n),
                                         s.updated_at, s.updated_by, finance.movement_json(s)) then
    -- Pierde por LWW, pero se valida igual (las CHECK se evalúan antes del conflicto): un
    -- cambio inválido nunca se acepta en silencio.
    insert into finance.movements select n.* on conflict (user_id, id) do nothing;
    return null;
  end if;
  insert into finance.movements select n.*
  on conflict (user_id, id) do update set
    type = excluded.type, amount_minor = excluded.amount_minor, currency = excluded.currency,
    account_id = excluded.account_id, counter_account_id = excluded.counter_account_id,
    category_id = excluded.category_id, merchant_id = excluded.merchant_id,
    refund_of_id = excluded.refund_of_id, occurred_on = excluded.occurred_on, note = excluded.note,
    created_at = excluded.created_at, updated_at = excluded.updated_at,
    updated_by = excluded.updated_by, deleted_at = excluded.deleted_at
  returning server_seq into seq;
  return seq;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC públicas
-- ---------------------------------------------------------------------------------------------

/**
 * Aplica por LWW cada cambio `{entity, deviceId, row}` y devuelve el server_seq máximo asignado
 * en esta llamada (0 si ninguna fila ganó). Un cambio inválido aborta el lote completo.
 */
create function public.push_changes(rows jsonb) returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  change jsonb;
  entity text;
  by_device uuid;
  seq bigint;
  max_seq bigint := 0;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if rows is null or jsonb_typeof(rows) <> 'array' then
    perform finance.bad_row('rows', 'not an array');
  end if;
  if jsonb_array_length(rows) > 1000 then
    perform finance.bad_row('rows', 'more than 1000 changes');
  end if;
  -- Serializa las escrituras de esta usuaria: su server_seq sigue el orden de commit y el cursor
  -- de pull nunca se salta una fila que se confirma más tarde con una secuencia menor.
  perform pg_advisory_xact_lock(hashtextextended('finance.push:' || uid::text, 0));
  for change in select value from jsonb_array_elements(rows) loop
    perform finance.expect_keys(change, array['entity', 'deviceId', 'row'], 'change');
    entity := finance.read_text(change, 'entity', false);
    by_device := finance.read_uuid(change, 'deviceId', false);
    if entity = 'institution' then
      seq := finance.apply_institution(uid, by_device, change -> 'row');
    elsif entity = 'account' then
      seq := finance.apply_account(uid, by_device, change -> 'row');
    elsif entity = 'category' then
      seq := finance.apply_category(uid, by_device, change -> 'row');
    elsif entity = 'merchant' then
      seq := finance.apply_merchant(uid, by_device, change -> 'row');
    elsif entity = 'movement' then
      seq := finance.apply_movement(uid, by_device, change -> 'row');
    else
      perform finance.bad_row('entity', entity);
    end if;
    max_seq := greatest(max_seq, coalesce(seq, 0));
  end loop;
  return max_seq;
end
$$;

/**
 * Filas de la usuaria con server_seq > since, en orden de server_seq, incluidas las marcadas con
 * deleted_at. `data` es la fila del dominio (camelCase) y `device_id` quien escribió la versión.
 * lim se acota a 1..1000.
 */
create function public.pull_changes(since bigint, lim integer default 500)
returns table (server_seq bigint, entity text, device_id uuid, data jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select (select auth.uid()) as uid,
           coalesce(since, 0) as after_seq,
           greatest(1, least(coalesce(lim, 500), 1000)) as n
  )
  select c.server_seq, c.entity, c.device_id, c.data
  from (
    (select t.server_seq, 'institution'::text as entity, t.updated_by as device_id, finance.institution_json(t) as data
       from finance.institutions t, params p
      where t.user_id = p.uid and t.server_seq > p.after_seq order by t.server_seq limit (select n from params))
    union all
    (select t.server_seq, 'account', t.updated_by, finance.account_json(t)
       from finance.accounts t, params p
      where t.user_id = p.uid and t.server_seq > p.after_seq order by t.server_seq limit (select n from params))
    union all
    (select t.server_seq, 'category', t.updated_by, finance.category_json(t)
       from finance.categories t, params p
      where t.user_id = p.uid and t.server_seq > p.after_seq order by t.server_seq limit (select n from params))
    union all
    (select t.server_seq, 'merchant', t.updated_by, finance.merchant_json(t)
       from finance.merchants t, params p
      where t.user_id = p.uid and t.server_seq > p.after_seq order by t.server_seq limit (select n from params))
    union all
    (select t.server_seq, 'movement', t.updated_by, finance.movement_json(t)
       from finance.movements t, params p
      where t.user_id = p.uid and t.server_seq > p.after_seq order by t.server_seq limit (select n from params))
  ) as c
  order by c.server_seq
  limit (select n from params)
$$;

/**
 * Elimina la cuenta de quien llama y todos sus datos (DAT-07, CA-DAT-07-3). security definer porque
 * borra su fila de auth.users; solo puede afectar a auth.uid().
 */
create function public.delete_my_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  delete from finance.movements where user_id = uid;
  delete from finance.merchants where user_id = uid;
  delete from finance.categories where user_id = uid;
  delete from finance.accounts where user_id = uid;
  delete from finance.institutions where user_id = uid;
  delete from auth.users where id = uid;
end
$$;

/**
 * Purga de tombstones (§12.3, paso 6): elimina las filas marcadas hace más de `retention`.
 * Devuelve cuántas filas eliminó. No se expone a los clientes. Programación sugerida (pg_cron):
 *   select cron.schedule('finance-purge-tombstones', '17 3 * * *',
 *                        $$select finance.purge_tombstones()$$);
 */
create function finance.purge_tombstones(retention interval default interval '90 days') returns bigint
language plpgsql
set search_path = ''
as $$
declare
  cutoff timestamptz := now() - retention;
  total bigint := 0;
  n bigint;
begin
  delete from finance.movements where deleted_at < cutoff;
  get diagnostics n = row_count; total := total + n;
  delete from finance.merchants where deleted_at < cutoff;
  get diagnostics n = row_count; total := total + n;
  delete from finance.categories where deleted_at < cutoff;
  get diagnostics n = row_count; total := total + n;
  delete from finance.accounts where deleted_at < cutoff;
  get diagnostics n = row_count; total := total + n;
  delete from finance.institutions where deleted_at < cutoff;
  get diagnostics n = row_count; total := total + n;
  return total;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Privilegios. Supabase concede por defecto EXECUTE de las funciones de `public` a anon y
-- authenticated; aquí se quita todo y se concede solo lo necesario a `authenticated`.
-- ---------------------------------------------------------------------------------------------

revoke all on all tables in schema finance from public, anon, authenticated;
revoke all on all sequences in schema finance from public, anon, authenticated;
revoke all on all functions in schema finance from public, anon, authenticated;
revoke all on function public.push_changes(jsonb) from public, anon, authenticated;
revoke all on function public.pull_changes(bigint, integer) from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon, authenticated;

grant usage on schema finance to authenticated;
-- Las RPC son security invoker: quien llama necesita estos privilegios; RLS limita las filas.
grant select, insert, update on all tables in schema finance to authenticated;
grant usage on sequence finance.server_seq to authenticated;
grant execute on all functions in schema finance to authenticated;
revoke execute on function finance.purge_tombstones(interval) from authenticated;

grant execute on function public.push_changes(jsonb) to authenticated;
grant execute on function public.pull_changes(bigint, integer) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
