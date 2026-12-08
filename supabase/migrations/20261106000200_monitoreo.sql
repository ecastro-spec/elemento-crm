-- ════════════════════════════════════════════════════════════════════
-- Módulo Monitoreo: Cliente → Objetivos → Pilares → Acciones (+ Reuniones)
-- ════════════════════════════════════════════════════════════════════

create table public.objetivos (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references public.clientes (id) on delete cascade,
  titulo       text not null check (length(trim(titulo)) > 0),
  descripcion  text,
  orden        int not null default 0,
  version      int not null default 1,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  deleted_at   timestamptz
);
create index objetivos_cliente_idx on public.objetivos (cliente_id);

create table public.pilares (
  id           uuid primary key default gen_random_uuid(),
  objetivo_id  uuid not null references public.objetivos (id) on delete cascade,
  cliente_id   uuid not null references public.clientes (id) on delete cascade, -- derivado del objetivo
  nombre       text not null check (length(trim(nombre)) > 0),
  area         text,                                   -- catálogo 'area'
  orden        int not null default 0,
  version      int not null default 1,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  deleted_at   timestamptz
);
create index pilares_objetivo_idx on public.pilares (objetivo_id);

create table public.acciones (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid not null references public.clientes (id) on delete cascade,
  objetivo_id      uuid references public.objetivos (id) on delete set null,
  pilar_id         uuid references public.pilares (id) on delete set null,
  area             text,                               -- catálogo 'area' (se hereda del pilar)
  tema             text not null check (length(trim(tema)) > 0),
  actores          text,
  responsable_id   uuid references public.equipo (id) on delete set null,
  fecha_ejecucion  date,
  estado           text not null default 'pendiente', -- catálogo 'estado_accion'
  tipo_actividad   text not null default 'gestion',   -- catálogo 'tipo_actividad' (explícito)
  realizada_en     date,
  notas            text,
  version          int not null default 1,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  deleted_at       timestamptz
);
create index acciones_cliente_idx on public.acciones (cliente_id) where deleted_at is null;
create index acciones_fecha_idx on public.acciones (fecha_ejecucion) where deleted_at is null;
create index acciones_responsable_idx on public.acciones (responsable_id) where deleted_at is null;
create index acciones_pilar_idx on public.acciones (pilar_id);

-- Detalle de reunión realizada (UI completa en Fase 2).
create table public.reuniones (
  id          uuid primary key default gen_random_uuid(),
  accion_id   uuid not null unique references public.acciones (id) on delete cascade,
  fecha       timestamptz,
  asistentes  text[] not null default '{}',
  minuta      text,
  acuerdos    text,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  deleted_at  timestamptz
);

-- ── Reglas de jerarquía ─────────────────────────────────────────────
create function public.tg_pilares_jerarquia() returns trigger
language plpgsql set search_path = public as $$
begin
  select cliente_id into new.cliente_id from public.objetivos where id = new.objetivo_id;
  if new.cliente_id is null then
    raise exception 'Objetivo inexistente' using errcode = '23503';
  end if;
  return new;
end $$;

create trigger jerarquia before insert or update of objetivo_id on public.pilares
  for each row execute function public.tg_pilares_jerarquia();

-- Si cambia el objetivo, sus pilares y acciones siguen al nuevo cliente.
create function public.tg_objetivos_propagar() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.cliente_id is distinct from old.cliente_id then
    update public.pilares  set cliente_id = new.cliente_id where objetivo_id = new.id;
    update public.acciones set cliente_id = new.cliente_id where objetivo_id = new.id;
  end if;
  return null;
end $$;

create trigger propagar after update of cliente_id on public.objetivos
  for each row execute function public.tg_objetivos_propagar();

-- ── Reglas de negocio de acciones ───────────────────────────────────
create function public.tg_acciones_reglas() returns trigger
language plpgsql set search_path = public as $$
declare
  v_pilar     public.pilares;
  v_estado    public.catalogos;
  v_anterior  public.catalogos;
begin
  -- Jerarquía: el pilar determina objetivo, cliente y área.
  if new.pilar_id is not null then
    select * into v_pilar from public.pilares where id = new.pilar_id;
    if v_pilar.id is null then
      raise exception 'Pilar inexistente' using errcode = '23503';
    end if;
    new.objetivo_id := v_pilar.objetivo_id;
    new.cliente_id  := v_pilar.cliente_id;
    if tg_op = 'INSERT' or new.pilar_id is distinct from old.pilar_id then
      new.area := coalesce(v_pilar.area, new.area);
    end if;
  elsif new.objetivo_id is not null then
    select cliente_id into new.cliente_id from public.objetivos where id = new.objetivo_id;
  end if;

  -- Tipo de actividad: campo explícito validado contra catálogo.
  if not exists (select 1 from public.catalogos
                  where tipo = 'tipo_actividad' and codigo = new.tipo_actividad and activo) then
    raise exception 'Tipo de actividad no válido: %', new.tipo_actividad using errcode = '23514';
  end if;

  -- Estado válido.
  select * into v_estado from public.catalogos
   where tipo = 'estado_accion' and codigo = new.estado and activo;
  if v_estado.id is null then
    raise exception 'Estado no válido: %', new.estado using errcode = '23514';
  end if;

  -- Transiciones permitidas (meta.siguientes del estado anterior).
  if tg_op = 'UPDATE' and new.estado is distinct from old.estado then
    select * into v_anterior from public.catalogos
     where tipo = 'estado_accion' and codigo = old.estado;
    if v_anterior.meta ? 'siguientes'
       and not (v_anterior.meta -> 'siguientes') ? new.estado then
      raise exception 'Transición de estado no permitida: % → %', v_anterior.etiqueta, v_estado.etiqueta
        using errcode = '23514';
    end if;
  end if;

  -- Fechas obligatorias según estado.
  if coalesce((v_estado.meta ->> 'requiere_fecha')::boolean, false) and new.fecha_ejecucion is null then
    raise exception 'El estado "%" requiere fecha de ejecución', v_estado.etiqueta using errcode = '23514';
  end if;

  -- Reunión completada sin fecha de realización → se registra.
  if coalesce((v_estado.meta ->> 'completa')::boolean, false)
     and new.tipo_actividad = 'reunion' and new.realizada_en is null then
    new.realizada_en := least(coalesce(new.fecha_ejecucion, current_date), current_date);
  end if;

  return new;
end $$;

create trigger reglas before insert or update on public.acciones
  for each row execute function public.tg_acciones_reglas();

-- ── Catálogos del módulo ────────────────────────────────────────────
insert into public.catalogos (tipo, codigo, etiqueta, color, orden, meta) values
  ('estado_accion', 'pendiente',  'Pendiente',  'amber', 1, '{"siguientes":["en_curso","completada","cancelada"]}'),
  ('estado_accion', 'en_curso',   'En curso',   'blue',  2, '{"siguientes":["pendiente","completada","cancelada"],"requiere_fecha":true}'),
  ('estado_accion', 'completada', 'Completada', 'green', 3, '{"siguientes":["en_curso"],"completa":true}'),
  ('estado_accion', 'cancelada',  'Cancelada',  'gray',  4, '{"siguientes":["pendiente"],"cancelada":true}'),

  ('tipo_actividad', 'reunion',      'Reunión',        'blue',  1, '{}'),
  ('tipo_actividad', 'gestion',      'Gestión',        'gold',  2, '{}'),
  ('tipo_actividad', 'comunicacion', 'Comunicación',   'green', 3, '{}'),
  ('tipo_actividad', 'documento',    'Informe / Documento', 'amber', 4, '{}'),
  ('tipo_actividad', 'evento',       'Evento',         'red',   5, '{}'),
  ('tipo_actividad', 'otro',         'Otro',           'gray',  6, '{}');
