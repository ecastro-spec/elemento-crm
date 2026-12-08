-- ════════════════════════════════════════════════════════════════════
-- Filtros, KPIs e importación del módulo Monitoreo.
-- Todas las funciones son SECURITY INVOKER: respetan RLS.
-- ════════════════════════════════════════════════════════════════════

-- Filtro único (lo usan la tabla, el kanban, los KPIs y la exportación).
-- filtros: { clientes: uuid[], area, estados: text[], responsable, tipo,
--            mes: 'YYYY-MM', desde, hasta, q, vencidas: bool }
create function public.acciones_filtradas(filtros jsonb default '{}'::jsonb)
returns setof public.acciones
language sql stable security invoker set search_path = public as $$
  select a.*
    from public.acciones a
   where a.deleted_at is null
     and (jsonb_typeof(filtros -> 'clientes') is distinct from 'array'
          or a.cliente_id in (select x::uuid from jsonb_array_elements_text(filtros -> 'clientes') x))
     and (jsonb_typeof(filtros -> 'estados') is distinct from 'array'
          or a.estado in (select jsonb_array_elements_text(filtros -> 'estados')))
     and (nullif(filtros ->> 'area', '') is null
          or (filtros ->> 'area' = '_sin' and a.area is null)
          or a.area = filtros ->> 'area')
     and (nullif(filtros ->> 'responsable', '') is null
          or a.responsable_id = (filtros ->> 'responsable')::uuid)
     and (nullif(filtros ->> 'tipo', '') is null or a.tipo_actividad = filtros ->> 'tipo')
     and (nullif(filtros ->> 'mes', '') is null
          or to_char(a.fecha_ejecucion, 'YYYY-MM') = filtros ->> 'mes')
     and (nullif(filtros ->> 'desde', '') is null or a.fecha_ejecucion >= (filtros ->> 'desde')::date)
     and (nullif(filtros ->> 'hasta', '') is null or a.fecha_ejecucion <= (filtros ->> 'hasta')::date)
     and (nullif(filtros ->> 'q', '') is null
          or a.tema    ilike '%' || (filtros ->> 'q') || '%'
          or a.actores ilike '%' || (filtros ->> 'q') || '%'
          or a.notas   ilike '%' || (filtros ->> 'q') || '%')
     and (not coalesce((filtros ->> 'vencidas')::boolean, false)
          or (a.fecha_ejecucion < current_date
              and not exists (select 1 from public.catalogos c
                               where c.tipo = 'estado_accion' and c.codigo = a.estado
                                 and (coalesce((c.meta ->> 'completa')::boolean, false)
                                      or coalesce((c.meta ->> 'cancelada')::boolean, false)))))
$$;

-- KPIs agregados en servidor.
create function public.kpis_monitoreo(filtros jsonb default '{}'::jsonb)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with a as (
    select f.*,
           coalesce((c.meta ->> 'completa')::boolean, false)  as es_completa,
           coalesce((c.meta ->> 'cancelada')::boolean, false) as es_cancelada
      from public.acciones_filtradas(filtros) f
      left join public.catalogos c on c.tipo = 'estado_accion' and c.codigo = f.estado
  ),
  b as (
    select count(*)                                                          as total,
           count(*) filter (where es_completa)                               as completadas,
           count(*) filter (where es_cancelada)                              as canceladas,
           count(*) filter (where fecha_ejecucion < current_date
                              and not es_completa and not es_cancelada)      as vencidas,
           count(*) filter (where tipo_actividad = 'reunion' and not es_cancelada) as reuniones_planificadas,
           count(*) filter (where tipo_actividad = 'reunion' and realizada_en is not null) as reuniones_realizadas
      from a
  )
  select jsonb_build_object(
    'total',                  b.total,
    'completadas',            b.completadas,
    'canceladas',             b.canceladas,
    'vencidas',               b.vencidas,
    'avance',                 case when b.total - b.canceladas > 0
                                   then round(100.0 * b.completadas / (b.total - b.canceladas), 1)
                                   else 0 end,
    'reuniones_planificadas', b.reuniones_planificadas,
    'reuniones_realizadas',   b.reuniones_realizadas,

    'por_mes', (select coalesce(jsonb_agg(to_jsonb(x) order by x.clave), '[]'::jsonb) from (
        select to_char(fecha_ejecucion, 'YYYY-MM') as clave,
               count(*) as total,
               count(*) filter (where es_completa) as completadas,
               count(*) filter (where tipo_actividad = 'reunion' and not es_cancelada) as reuniones_planificadas,
               count(*) filter (where tipo_actividad = 'reunion' and realizada_en is not null) as reuniones_realizadas
          from a where fecha_ejecucion is not null group by 1) x),

    'por_cliente', (select coalesce(jsonb_agg(to_jsonb(x) order by x.total desc), '[]'::jsonb) from (
        select a.cliente_id as clave, cl.nombre as etiqueta,
               count(*) as total, count(*) filter (where es_completa) as completadas
          from a join public.clientes cl on cl.id = a.cliente_id group by 1, 2) x),

    'por_area', (select coalesce(jsonb_agg(to_jsonb(x) order by x.total desc), '[]'::jsonb) from (
        select coalesce(a.area, '_sin') as clave, coalesce(ca.etiqueta, a.area, 'Sin área') as etiqueta,
               count(*) as total, count(*) filter (where es_completa) as completadas
          from a left join public.catalogos ca on ca.tipo = 'area' and ca.codigo = a.area
         group by 1, 2) x),

    'por_responsable', (select coalesce(jsonb_agg(to_jsonb(x) order by x.total desc), '[]'::jsonb) from (
        select a.responsable_id as clave, coalesce(e.nombre, 'Sin responsable') as etiqueta,
               count(*) as total, count(*) filter (where es_completa) as completadas
          from a left join public.equipo e on e.id = a.responsable_id group by 1, 2) x),

    'por_estado', (select coalesce(jsonb_agg(to_jsonb(x) order by x.orden), '[]'::jsonb) from (
        select a.estado as clave, coalesce(ce.etiqueta, a.estado) as etiqueta, ce.color,
               coalesce(min(ce.orden), 99) as orden, count(*) as total
          from a left join public.catalogos ce on ce.tipo = 'estado_accion' and ce.codigo = a.estado
         group by 1, 2, 3) x)
  )
  from b
$$;

-- Importación transaccional (Excel → filas planas ya mapeadas).
-- Cada fila: { cliente, objetivo?, pilar?, area?, tema, actores?, responsable?,
--              fecha_ejecucion?, estado?, tipo_actividad?, realizada_en?, notas? }
-- Clientes, objetivos, pilares y responsables se buscan por nombre
-- (sin distinguir mayúsculas) y se crean si no existen.
-- Si una fila falla, no se importa nada y se informa el número de fila.
create function public.importar_acciones(filas jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  f          jsonb;
  i          int := 0;
  v_cliente  uuid;
  v_objetivo uuid;
  v_pilar    uuid;
  v_resp     uuid;
  n_cli int := 0; n_obj int := 0; n_pil int := 0; n_eq int := 0; n_acc int := 0;
begin
  if not public.puede_editar() then
    raise exception 'No tienes permisos para importar' using errcode = '42501';
  end if;
  if jsonb_typeof(filas) <> 'array' then
    raise exception 'Se esperaba una lista de filas' using errcode = '22023';
  end if;

  begin
    for f in select value from jsonb_array_elements(filas) loop
      i := i + 1;

      if nullif(trim(f ->> 'cliente'), '') is null then
        raise exception 'falta el cliente' using errcode = '23502';
      end if;

      -- Cliente
      v_cliente := null;
      select id into v_cliente from public.clientes
       where lower(nombre) = lower(trim(f ->> 'cliente')) and deleted_at is null;
      if v_cliente is null then
        insert into public.clientes (nombre) values (trim(f ->> 'cliente')) returning id into v_cliente;
        n_cli := n_cli + 1;
      end if;

      -- Objetivo (si hay pilar sin objetivo se usa "General")
      v_objetivo := null;
      if nullif(trim(f ->> 'objetivo'), '') is not null or nullif(trim(f ->> 'pilar'), '') is not null then
        select id into v_objetivo from public.objetivos
         where cliente_id = v_cliente and deleted_at is null
           and lower(titulo) = lower(coalesce(nullif(trim(f ->> 'objetivo'), ''), 'General'));
        if v_objetivo is null then
          insert into public.objetivos (cliente_id, titulo)
          values (v_cliente, coalesce(nullif(trim(f ->> 'objetivo'), ''), 'General'))
          returning id into v_objetivo;
          n_obj := n_obj + 1;
        end if;
      end if;

      -- Pilar
      v_pilar := null;
      if nullif(trim(f ->> 'pilar'), '') is not null then
        select id into v_pilar from public.pilares
         where objetivo_id = v_objetivo and deleted_at is null
           and lower(nombre) = lower(trim(f ->> 'pilar'));
        if v_pilar is null then
          insert into public.pilares (objetivo_id, nombre, area)
          values (v_objetivo, trim(f ->> 'pilar'), nullif(trim(f ->> 'area'), ''))
          returning id into v_pilar;
          n_pil := n_pil + 1;
        end if;
      end if;

      -- Responsable
      v_resp := null;
      if nullif(trim(f ->> 'responsable'), '') is not null then
        select id into v_resp from public.equipo
         where lower(nombre) = lower(trim(f ->> 'responsable')) and deleted_at is null
         limit 1;
        if v_resp is null then
          insert into public.equipo (nombre) values (trim(f ->> 'responsable')) returning id into v_resp;
          n_eq := n_eq + 1;
        end if;
      end if;

      insert into public.acciones (cliente_id, objetivo_id, pilar_id, area, tema, actores,
                                   responsable_id, fecha_ejecucion, estado, tipo_actividad,
                                   realizada_en, notas)
      values (v_cliente, v_objetivo, v_pilar,
              nullif(trim(f ->> 'area'), ''),
              trim(f ->> 'tema'),
              nullif(trim(f ->> 'actores'), ''),
              v_resp,
              nullif(f ->> 'fecha_ejecucion', '')::date,
              coalesce(nullif(f ->> 'estado', ''), 'pendiente'),
              coalesce(nullif(f ->> 'tipo_actividad', ''), 'gestion'),
              nullif(f ->> 'realizada_en', '')::date,
              nullif(trim(f ->> 'notas'), ''));
      n_acc := n_acc + 1;
    end loop;
  exception when others then
    raise exception 'Fila %: %', i, sqlerrm using errcode = sqlstate;
  end;

  return jsonb_build_object('clientes', n_cli, 'objetivos', n_obj, 'pilares', n_pil,
                            'equipo', n_eq, 'acciones', n_acc);
end $$;

grant execute on function public.acciones_filtradas(jsonb), public.kpis_monitoreo(jsonb),
  public.importar_acciones(jsonb) to authenticated;
revoke execute on function public.acciones_filtradas(jsonb), public.kpis_monitoreo(jsonb),
  public.importar_acciones(jsonb) from anon, public;
