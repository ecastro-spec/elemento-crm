-- ════════════════════════════════════════════════════════════════════
-- Detalle de actividad: qué se hizo, con quién, acuerdos, compromisos
-- del cliente y tareas derivadas (acciones con origen_id).
-- ════════════════════════════════════════════════════════════════════

-- ── reuniones → actividad_detalle (para cualquier tipo de actividad) ─
-- Conserva RLS, auditoría y la relación 1:1 con la acción.
do $$
begin
  if exists (select 1 from public.reuniones) then
    raise exception 'public.reuniones tiene datos: hay que migrarlos antes de aplicar esta migración';
  end if;
end $$;

alter table public.reuniones rename to actividad_detalle;
alter table public.actividad_detalle rename column minuta to resumen;
alter table public.actividad_detalle
  drop column fecha,                                     -- la fecha real es acciones.realizada_en
  drop column asistentes,
  drop column acuerdos,
  add column equipo_ids   uuid[] not null default '{}',  -- participantes de Elemento (equipo)
  add column contacto_ids uuid[] not null default '{}',  -- participantes del cliente (contactos)
  add column version      int not null default 1;

create trigger version before update on public.actividad_detalle
  for each row execute function public.tg_version();

-- ── Acuerdos y compromisos del cliente ──────────────────────────────
-- Las tareas de Elemento no van aquí: son acciones con origen_id.
create table public.acuerdos (
  id            uuid primary key default gen_random_uuid(),
  accion_id     uuid not null references public.acciones (id) on delete cascade,
  tipo          text not null default 'acuerdo' check (tipo in ('acuerdo', 'compromiso_cliente')),
  descripcion   text not null check (length(trim(descripcion)) > 0),
  contacto_id   uuid references public.contactos (id) on delete set null, -- quién lo asume
  fecha_limite  date,
  estado        text not null default 'abierto' check (estado in ('abierto', 'cumplido', 'cancelado')),
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  deleted_at    timestamptz
);
create index acuerdos_accion_idx on public.acuerdos (accion_id);

alter table public.acuerdos enable row level security;
create policy ver on public.acuerdos for select to authenticated
  using (public.es_activo() and (deleted_at is null or public.es_admin()));
create policy crear on public.acuerdos for insert to authenticated with check (public.puede_editar());
create policy editar on public.acuerdos for update to authenticated
  using (public.puede_editar()) with check (public.puede_editar());
revoke all on public.acuerdos from anon;
grant select, insert, update on public.acuerdos to authenticated;

create trigger campos before insert or update on public.acuerdos
  for each row execute function public.tg_campos_control();
create trigger auditoria after insert or update or delete on public.acuerdos
  for each row execute function public.tg_audit();
create trigger version before update on public.acuerdos
  for each row execute function public.tg_version();

-- ── Tareas derivadas de una actividad ───────────────────────────────
alter table public.acciones
  add column origen_id uuid references public.acciones (id) on delete set null
    check (origen_id <> id);
create index acciones_origen_idx on public.acciones (origen_id) where origen_id is not null;

-- ── Fecha de realización para todos los tipos de actividad ──────────
create or replace function public.tg_acciones_reglas() returns trigger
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

  -- Actividad completada sin fecha de realización → se registra. Las que ya
  -- estaban completadas no se fechan al editarlas (salvo reuniones, como antes).
  if coalesce((v_estado.meta ->> 'completa')::boolean, false) and new.realizada_en is null
     and (new.tipo_actividad = 'reunion' or tg_op = 'INSERT' or new.estado is distinct from old.estado) then
    new.realizada_en := least(coalesce(new.fecha_ejecucion, current_date), current_date);
  end if;

  return new;
end $$;
