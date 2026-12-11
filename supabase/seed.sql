-- Datos de demostración (solo entornos locales / dev).
-- Clientes tomados de la v47; acciones ficticias con fechas relativas a hoy, para que parezcan trabajo reciente.
do $$
declare
  v_maria  uuid;
  v_carlos uuid;
  v_rosa   uuid;
  v_cli    uuid;
  v_obj    uuid;
  v_pil    uuid;
  r        record;
  i        int;
  estados  text[] := array['completada', 'completada', 'en_curso', 'pendiente', 'pendiente'];
  tipos    text[] := array['reunion', 'gestion', 'comunicacion', 'reunion', 'documento'];
  resp     uuid[];
begin
  insert into public.equipo (nombre, iniciales, cargo) values ('María Andrade', 'MA', 'Directora') returning id into v_maria;
  insert into public.equipo (nombre, iniciales, cargo) values ('Carlos Vásquez', 'CV', 'Consultor senior') returning id into v_carlos;
  insert into public.equipo (nombre, iniciales, cargo) values ('Rosa Morales', 'RM', 'Consultora') returning id into v_rosa;
  resp := array[v_maria, v_carlos, v_rosa];

  for r in
    select * from (values
      ('Endesa Chile',       'energia',    'activo',     'Posicionamiento ante el nuevo marco regulatorio', 'Gobierno y reguladores', 'ap', 'Medios y opinión pública', 'com', 0),
      ('Banco Pichincha',    'financiero', 'activo',     'Reputación corporativa',                          'Relacionamiento gremial', 'ap', 'Comunicación digital',     'com', 1),
      ('Telefónica Ecuador', 'telecom',    'onboarding', 'Renovación de concesión',                         'Agenda legislativa',      'ap', 'Vocería',                  'com', 2),
      ('OCP Ecuador',        'oil_gas',    'crisis',     'Gestión de crisis ambiental',                     'Autoridades locales',     'ap', 'Comunidades y medios',     'com', 0),
      ('Primax',             'retail',     'activo',     'Licencia social para expansión',                  'Municipios',              'ap', 'Marca y RRPP',             'com', 1)
    ) as t(nombre, sector, estado, objetivo, pilar1, area1, pilar2, area2, gestor)
  loop
    insert into public.clientes (nombre, sector, estado, gestor_id, desde)
    values (r.nombre, r.sector, r.estado, resp[r.gestor + 1], date '2024-01-01' + (r.gestor * 90))
    returning id into v_cli;

    insert into public.objetivos (cliente_id, titulo) values (v_cli, r.objetivo) returning id into v_obj;

    for i in 1..2 loop
      insert into public.pilares (objetivo_id, nombre, area, orden)
      values (v_obj, case i when 1 then r.pilar1 else r.pilar2 end, case i when 1 then r.area1 else r.area2 end, i)
      returning id into v_pil;

      for j in 1..5 loop
        insert into public.acciones (cliente_id, pilar_id, tema, actores, responsable_id,
                                     fecha_ejecucion, estado, tipo_actividad, notas)
        values (v_cli, v_pil,
                (case tipos[j]
                   when 'reunion'      then 'Reunión de seguimiento #' || j
                   when 'gestion'      then 'Gestión ante autoridad #' || j
                   when 'comunicacion' then 'Publicación / nota de prensa #' || j
                   else                     'Informe de coyuntura #' || j end) || ' — ' || r.nombre,
                case when tipos[j] = 'reunion' then 'Gerencia de asuntos corporativos' end,
                resp[((j + i) % 3) + 1],
                case estados[j]
                  when 'completada' then current_date - (j * 4 + i)        -- hace 5 a 10 días
                  when 'en_curso'   then current_date + (i - 1)            -- hoy o mañana
                  else                   current_date + ((j - 3) * 4 + i)  -- en 5 a 10 días
                end,
                estados[j], tipos[j], null);
      end loop;
    end loop;
  end loop;
end $$;
