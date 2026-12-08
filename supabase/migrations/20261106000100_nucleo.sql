-- ════════════════════════════════════════════════════════════════════
-- Núcleo: perfiles, helpers de permisos, triggers genéricos,
-- catálogos, equipo y clientes.
-- ════════════════════════════════════════════════════════════════════

-- ── Perfiles (1:1 con auth.users) ───────────────────────────────────
create type public.rol_usuario as enum ('admin', 'consultor', 'lectura');
create type public.estado_usuario as enum ('pendiente', 'activo', 'suspendido');

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null unique,
  nombre      text not null default '',
  rol         public.rol_usuario not null default 'lectura',
  estado      public.estado_usuario not null default 'pendiente',
  area        text,                        -- código de catálogo 'area'; null = todas
  comercial   boolean not null default false,
  port        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── Helpers de permisos (security definer: leen profiles sin RLS) ───
create function public.mi_rol() returns public.rol_usuario
language sql stable security definer set search_path = public as $$
  select rol from public.profiles where id = auth.uid() and estado = 'activo'
$$;

create function public.es_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() is not null
$$;

create function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mi_rol() = 'admin', false)
$$;

create function public.puede_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mi_rol() in ('admin', 'consultor'), false)
$$;

-- Dominios de correo aceptados al registrarse.
create function public.dominios_permitidos() returns text[]
language sql immutable as $$
  select array['elemento.la']
$$;

-- ── Trigger genérico: created/updated + borrado lógico solo admin ───
create function public.tg_campos_control() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    if new.deleted_at is distinct from old.deleted_at
       and auth.uid() is not null and not public.es_admin() then
      raise exception 'Solo un administrador puede eliminar o restaurar registros'
        using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

-- ── Trigger genérico: bloqueo optimista por columna version ─────────
-- El cliente envía la versión que leyó. Si no coincide con la actual,
-- otra persona guardó antes: se rechaza con HTTP 409 (SQLSTATE PT409).
-- Si el cliente no envía version, la actualización pasa (opt-in).
create function public.tg_version() returns trigger
language plpgsql as $$
begin
  if new.version is distinct from old.version then
    raise exception 'El registro fue modificado por otra persona. Recarga para ver los cambios.'
      using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  new.version := old.version + 1;
  return new;
end $$;

-- ── Log de auditoría ────────────────────────────────────────────────
create table public.audit_log (
  id           bigint generated always as identity primary key,
  tabla        text not null,
  registro_id  uuid,
  operacion    text not null,              -- insert | update | delete
  antes        jsonb,
  despues      jsonb,
  cambios      jsonb,                      -- { campo: [antes, despues] }
  usuario_id   uuid,
  creado_en    timestamptz not null default now()
);
create index audit_log_registro_idx on public.audit_log (tabla, registro_id, creado_en desc);

create function public.tg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_antes   jsonb;
  v_despues jsonb;
  v_cambios jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_antes := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_despues := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_array(v_antes -> k, v_despues -> k))
      into v_cambios
      from jsonb_object_keys(v_despues) as k
     where k not in ('updated_at', 'updated_by', 'version')
       and (v_antes -> k) is distinct from (v_despues -> k);
    if v_cambios is null then return null; end if;   -- nada relevante cambió
  end if;

  insert into public.audit_log (tabla, registro_id, operacion, antes, despues, cambios, usuario_id)
  values (tg_table_name,
          coalesce((v_despues ->> 'id')::uuid, (v_antes ->> 'id')::uuid),
          lower(tg_op), v_antes, v_despues, v_cambios, auth.uid());
  return null;
end $$;

-- ── Catálogos editables ─────────────────────────────────────────────
-- tipos: sector, estado_cliente, area, servicio, estado_accion,
--        tipo_actividad, tipo_contacto
-- meta (estado_accion): { completa, cancelada, requiere_fecha, siguientes[] }
create table public.catalogos (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null,
  codigo      text not null,
  etiqueta    text not null,
  color       text check (color in ('gold', 'green', 'blue', 'red', 'amber', 'gray')),
  orden       int not null default 0,
  activo      boolean not null default true,
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  deleted_at  timestamptz,
  unique (tipo, codigo)
);

-- ── Equipo (responsables / gestores; pueden o no tener login) ───────
create table public.equipo (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  iniciales   text,
  email       text,
  cargo       text,
  profile_id  uuid unique references public.profiles (id) on delete set null,
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  deleted_at  timestamptz
);
create unique index equipo_email_idx on public.equipo (lower(email)) where email is not null;

-- ── Clientes ────────────────────────────────────────────────────────
create table public.clientes (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (length(trim(nombre)) > 0),
  sector      text,
  estado      text not null default 'activo',
  gestor_id   uuid references public.equipo (id) on delete set null,
  area        text,
  desde       date,
  color       text,
  notas       text,
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  deleted_at  timestamptz
);
create unique index clientes_nombre_idx on public.clientes (lower(nombre)) where deleted_at is null;

create table public.contactos (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references public.clientes (id) on delete cascade,
  nombre       text not null,
  cargo        text,
  email        text,
  telefono     text,
  tipo         text,
  servicio     text,
  es_receptor  boolean not null default false,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  deleted_at   timestamptz
);
create index contactos_cliente_idx on public.contactos (cliente_id);

create table public.cliente_servicios (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  uuid not null references public.clientes (id) on delete cascade,
  servicio    text not null,
  activo      boolean not null default true,
  temas       text[] not null default '{}',
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  deleted_at  timestamptz,
  unique (cliente_id, servicio)
);

-- ── Alta de usuarios ────────────────────────────────────────────────
-- Vincula (o crea) el miembro de equipo de un perfil activo.
create function public.asegurar_miembro_equipo(p_profile public.profiles) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.equipo set profile_id = p_profile.id
   where lower(email) = lower(p_profile.email) and profile_id is null;
  if not found and not exists (select 1 from public.equipo where profile_id = p_profile.id) then
    insert into public.equipo (nombre, email, profile_id, iniciales)
    values (p_profile.nombre, p_profile.email, p_profile.id,
            upper(left(split_part(p_profile.nombre, ' ', 1), 1) || left(split_part(p_profile.nombre, ' ', 2), 1)));
  end if;
end $$;

-- Crea el perfil al registrarse. El primer usuario es admin activo;
-- el resto queda pendiente de aprobación. Rechaza otros dominios.
create function public.tg_nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_primero boolean;
  v_perfil  public.profiles;
begin
  if lower(split_part(new.email, '@', 2)) <> all (public.dominios_permitidos()) then
    raise exception 'Solo se permiten cuentas @%', array_to_string(public.dominios_permitidos(), ', @')
      using errcode = '42501';
  end if;

  select not exists (select 1 from public.profiles) into v_primero;

  insert into public.profiles (id, email, nombre, rol, estado)
  values (new.id,
          lower(new.email),
          coalesce(new.raw_user_meta_data ->> 'full_name',
                   new.raw_user_meta_data ->> 'name',
                   split_part(new.email, '@', 1)),
          case when v_primero then 'admin'::public.rol_usuario else 'lectura'::public.rol_usuario end,
          case when v_primero then 'activo'::public.estado_usuario else 'pendiente'::public.estado_usuario end)
  returning * into v_perfil;

  if v_primero then
    perform public.asegurar_miembro_equipo(v_perfil);
  end if;
  return new;
end $$;

create trigger nuevo_usuario after insert on auth.users
  for each row execute function public.tg_nuevo_usuario();

-- Protege columnas sensibles del perfil y crea el miembro de equipo al aprobar.
create function public.tg_profiles_control() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.rol is distinct from old.rol or new.estado is distinct from old.estado
       or new.area is distinct from old.area or new.comercial is distinct from old.comercial
       or new.port is distinct from old.port or new.email is distinct from old.email then
      raise exception 'Solo un administrador puede cambiar rol, estado, área o permisos'
        using errcode = '42501';
    end if;
  end if;

  -- Nunca dejar el sistema sin un admin activo.
  if old.rol = 'admin' and old.estado = 'activo'
     and (new.rol <> 'admin' or new.estado <> 'activo')
     and not exists (select 1 from public.profiles
                      where rol = 'admin' and estado = 'activo' and id <> old.id) then
    raise exception 'Debe existir al menos un administrador activo' using errcode = '23514';
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger control before update on public.profiles
  for each row execute function public.tg_profiles_control();

create function public.tg_profiles_aprobado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'activo' and old.estado is distinct from 'activo' then
    perform public.asegurar_miembro_equipo(new);
  end if;
  return null;
end $$;

create trigger aprobado after update on public.profiles
  for each row execute function public.tg_profiles_aprobado();

create trigger auditoria after insert or update or delete on public.profiles
  for each row execute function public.tg_audit();

-- ── Catálogos iniciales ─────────────────────────────────────────────
insert into public.catalogos (tipo, codigo, etiqueta, color, orden, meta) values
  ('sector', 'energia',    'Energía',     null, 1, '{}'),
  ('sector', 'financiero', 'Financiero',  null, 2, '{}'),
  ('sector', 'telecom',    'Telecom',     null, 3, '{}'),
  ('sector', 'oil_gas',    'Oil & Gas',   null, 4, '{}'),
  ('sector', 'retail',     'Retail',      null, 5, '{}'),
  ('sector', 'publico',    'Sector público', null, 6, '{}'),
  ('sector', 'otro',       'Otro',        null, 99, '{}'),

  ('estado_cliente', 'onboarding',  'Onboarding',     'blue',  1, '{}'),
  ('estado_cliente', 'activo',      'Activo',         'green', 2, '{}'),
  ('estado_cliente', 'negociacion', 'En negociación', 'amber', 3, '{}'),
  ('estado_cliente', 'crisis',      'Crisis activa',  'red',   4, '{}'),
  ('estado_cliente', 'pausado',     'Pausado',        'gray',  5, '{}'),

  ('area', 'ap',  'Asuntos Públicos', 'gold',  1, '{}'),
  ('area', 'com', 'Comunicación',     'green', 2, '{}'),

  ('servicio', 'reg',     'Regulatoria',       null, 1,  '{"pilar":"Corporate Affairs","grupo":"Inteligencia & Información","area":"ap"}'),
  ('servicio', 'pol',     'Política',          null, 2,  '{"pilar":"Corporate Affairs","grupo":"Inteligencia & Información","area":"ap"}'),
  ('servicio', 'eco',     'Económica',         null, 3,  '{"pilar":"Corporate Affairs","grupo":"Inteligencia & Información","area":"ap"}'),
  ('servicio', 'mapeos',  'Mapeos / Perfiles', null, 4,  '{"pilar":"Corporate Affairs","grupo":"Inteligencia & Información","area":"ap"}'),
  ('servicio', 'lobby',   'Lobby',             null, 5,  '{"pilar":"Corporate Affairs","grupo":"Relacionamiento","area":"ap"}'),
  ('servicio', 'crisis',  'Manejo de crisis',  null, 6,  '{"pilar":"Corporate Affairs","grupo":"Relacionamiento","area":"ap"}'),
  ('servicio', 'rrpp',    'RRPP',              null, 7,  '{"pilar":"Comunicación Estratégica","grupo":"Servicios","area":"com"}'),
  ('servicio', 'eventos', 'Eventos',           null, 8,  '{"pilar":"Comunicación Estratégica","grupo":"Servicios","area":"com"}'),
  ('servicio', 'social',  'Social Media',      null, 9,  '{"pilar":"Comunicación Estratégica","grupo":"Servicios","area":"com"}'),
  ('servicio', 'otro',    'Otro',              null, 10, '{"pilar":"Comunicación Estratégica","grupo":"Servicios"}'),

  ('tipo_contacto', 'decisor',        'Decisor',        null, 1, '{}'),
  ('tipo_contacto', 'operativo',      'Operativo',      null, 2, '{}'),
  ('tipo_contacto', 'tecnico',        'Técnico',        null, 3, '{}'),
  ('tipo_contacto', 'comunicaciones', 'Comunicaciones', null, 4, '{}'),
  ('tipo_contacto', 'otro',           'Otro',           null, 5, '{}');
