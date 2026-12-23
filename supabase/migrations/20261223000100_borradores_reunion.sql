-- ════════════════════════════════════════════════════════════════════
-- Borradores de reunión enviados por Claude (conector MCP).
--
-- El token OAuth de una app conectada trae el claim client_id y actúa con
-- la identidad del usuario. Supabase no limita la base por scopes, así que
-- el límite se pone aquí: para una app, mi_rol() es null y por tanto no ve
-- ni edita nada del CRM. Lo único que puede hacer es insertar borradores.
-- ════════════════════════════════════════════════════════════════════

create or replace function public.mi_rol() returns public.rol_usuario
language sql stable security definer set search_path = public as $$
  select rol from public.profiles
   where id = auth.uid() and estado = 'activo' and (auth.jwt() ->> 'client_id') is null
$$;

-- El perfil propio se puede leer y editar sin pasar por mi_rol().
create policy sin_apps on public.profiles as restrictive for update to authenticated
  using ((auth.jwt() ->> 'client_id') is null);

-- Sin trigger de auditoría a propósito: audit_log lo leen todos los usuarios
-- activos y un borrador solo lo ven quien lo envió y los administradores.
create table public.reunion_borradores (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null check (length(trim(titulo)) between 1 and 300),
  fecha       date not null,
  cliente     text not null check (length(trim(cliente)) between 1 and 300), -- nombre tal como lo dijo Claude
  contenido   jsonb not null check (length(contenido::text) <= 200000),
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'descartado')),
  accion_id   uuid references public.acciones (id) on delete set null,          -- lo que se creó al aprobar
  created_at  timestamptz not null default now(),
  created_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade
);
create index reunion_borradores_autor_idx on public.reunion_borradores (created_by);

alter table public.reunion_borradores enable row level security;
create policy ver on public.reunion_borradores for select to authenticated
  using (public.es_activo() and (created_by = auth.uid() or public.es_admin()));
-- Consulta profiles y no puede_editar(), que para una app siempre es false.
create policy crear on public.reunion_borradores for insert to authenticated
  with check (
    created_by = auth.uid() and estado = 'pendiente'
    and exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.estado = 'activo' and p.rol in ('admin', 'consultor'))
  );
-- Solo se resuelve lo pendiente: un borrador aprobado o descartado ya no cambia.
create policy resolver on public.reunion_borradores for update to authenticated
  using (estado = 'pendiente' and public.puede_editar() and (created_by = auth.uid() or public.es_admin()))
  with check (public.puede_editar());
revoke all on public.reunion_borradores from anon, authenticated;
grant select, insert, update (estado, accion_id) on public.reunion_borradores to authenticated;

-- Aprueba un borrador con los datos ya revisados en pantalla:
-- { cliente_id, fecha, resumen, equipo_ids[], contacto_ids[],
--   accion_id (reunión ya planificada)  o  titulo, responsable_id, pilar_id, actores,
--   acuerdos[{ tipo, descripcion, contacto_id, fecha_limite }],
--   tareas[{ descripcion, responsable_id, fecha }] }
-- Todo o nada: si algo falla no se crea ningún registro.
create function public.aprobar_borrador(p_id uuid, datos jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_accion public.acciones;
  v_fecha  date := (datos ->> 'fecha')::date;
begin
  -- El bloqueo de fila evita que dos personas aprueben lo mismo a la vez.
  perform 1 from public.reunion_borradores where id = p_id and estado = 'pendiente' for update;
  if not found then
    raise exception 'El borrador ya fue revisado o no tienes permiso para aprobarlo.';
  end if;

  if datos ->> 'accion_id' is not null then
    update public.acciones a
       set estado = 'completada', realizada_en = v_fecha, fecha_ejecucion = coalesce(fecha_ejecucion, v_fecha)
     where id = (datos ->> 'accion_id')::uuid and cliente_id = (datos ->> 'cliente_id')::uuid
       and estado <> 'completada' and deleted_at is null
       and not exists (select 1 from public.actividad_detalle d where d.accion_id = a.id)
    returning * into v_accion;
    if not found then
      raise exception 'La reunión planificada que elegiste ya no está disponible. Recarga y vuelve a elegir.';
    end if;
  else
    insert into public.acciones (cliente_id, pilar_id, tema, actores, responsable_id, tipo_actividad,
                                 estado, fecha_ejecucion, realizada_en)
    values ((datos ->> 'cliente_id')::uuid, (datos ->> 'pilar_id')::uuid, datos ->> 'titulo', datos ->> 'actores',
            (datos ->> 'responsable_id')::uuid, 'reunion', 'completada', v_fecha, v_fecha)
    returning * into v_accion;
  end if;

  insert into public.actividad_detalle (accion_id, resumen, equipo_ids, contacto_ids)
  values (v_accion.id, datos ->> 'resumen',
          array(select x::uuid from jsonb_array_elements_text(datos -> 'equipo_ids') x),
          array(select x::uuid from jsonb_array_elements_text(datos -> 'contacto_ids') x));

  insert into public.acuerdos (accion_id, tipo, descripcion, contacto_id, fecha_limite)
  select v_accion.id, x.tipo, x.descripcion, x.contacto_id, x.fecha_limite
    from jsonb_to_recordset(datos -> 'acuerdos') as x(tipo text, descripcion text, contacto_id uuid, fecha_limite date);

  insert into public.acciones (cliente_id, objetivo_id, pilar_id, area, origen_id, tema, responsable_id, fecha_ejecucion)
  select v_accion.cliente_id, v_accion.objetivo_id, v_accion.pilar_id, v_accion.area, v_accion.id,
         x.descripcion, x.responsable_id, x.fecha
    from jsonb_to_recordset(datos -> 'tareas') as x(descripcion text, responsable_id uuid, fecha date);

  update public.reunion_borradores set estado = 'aprobado', accion_id = v_accion.id where id = p_id;
  return v_accion.id;
end $$;
revoke execute on function public.aprobar_borrador(uuid, jsonb) from public, anon;
grant execute on function public.aprobar_borrador(uuid, jsonb) to authenticated;
