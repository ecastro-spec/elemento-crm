// Pruebas de las migraciones de Supabase sobre PGlite (Postgres en WASM).
// Simula lo mínimo de Supabase (esquema auth, roles, publicación realtime)
// para verificar RLS, triggers y RPC sin Docker.
//
//   cd scripts && npm run test:db
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase')
const db = new PGlite()

const STUB_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to authenticated, anon;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  grant execute on function auth.uid(), auth.jwt() to authenticated, anon;
  create publication supabase_realtime;
`

/** Ejecuta fn dentro de una transacción como el usuario indicado (RLS activo). */
async function como(userId, fn, claims = {}) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      userId,
      JSON.stringify({ sub: userId, ...claims }),
    ])
    await tx.exec('set local role authenticated')
    return fn(tx)
  })
}

async function crearUsuario(email, nombre) {
  const id = randomUUID()
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
    id,
    email,
    { full_name: nombre },
  ])
  return id
}

const U = {}

async function aplicarMigraciones(base) {
  await base.exec(STUB_SUPABASE)
  const migraciones = readdirSync(join(raiz, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
  for (const m of migraciones) {
    try {
      await base.exec(readFileSync(join(raiz, 'migrations', m), 'utf8'))
    } catch (e) {
      throw new Error(`Falló la migración ${m}: ${e.message}`)
    }
  }
}

async function nuevaBase() {
  const base = new PGlite()
  await aplicarMigraciones(base)
  return base
}

before(() => aplicarMigraciones(db))

test('el primer usuario es admin activo y entra al equipo', async () => {
  U.admin = await crearUsuario('admin@elemento.la', 'Ana Admin')
  const { rows } = await db.query(`select rol, estado from public.profiles where id = $1`, [U.admin])
  assert.deepEqual(rows[0], { rol: 'admin', estado: 'activo' })
  const eq = await db.query(`select nombre, iniciales from public.equipo where profile_id = $1`, [U.admin])
  assert.deepEqual(eq.rows[0], { nombre: 'Ana Admin', iniciales: 'AA' })
})

test('se rechazan correos de otros dominios', async () => {
  await assert.rejects(crearUsuario('intruso@gmail.com', 'X'), /Solo se permiten cuentas/)
})

test('un usuario pendiente solo ve su perfil y no puede subirse el rol', async () => {
  U.consultor = await crearUsuario('carlos@elemento.la', 'Carlos Vásquez')
  await como(U.admin, (tx) => tx.query(`insert into public.clientes (nombre) values ('Cliente Visible')`))

  await como(U.consultor, async (tx) => {
    const p = await tx.query(`select estado from public.profiles`)
    assert.equal(p.rows.length, 1)
    assert.equal(p.rows[0].estado, 'pendiente')
    const c = await tx.query(`select * from public.clientes`)
    assert.equal(c.rows.length, 0)
  })
  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`update public.profiles set rol = 'admin', estado = 'activo' where id = $1`, [U.consultor])),
    /Solo un administrador/,
  )
})

test('el admin aprueba usuarios y se crean como miembros del equipo', async () => {
  U.lector = await crearUsuario('lucia@elemento.la', 'Lucía Lectora')
  await como(U.admin, async (tx) => {
    await tx.query(`update public.profiles set estado = 'activo', rol = 'consultor' where id = $1`, [U.consultor])
    await tx.query(`update public.profiles set estado = 'activo', rol = 'lectura' where id = $1`, [U.lector])
  })
  const eq = await db.query(`select count(*)::int n from public.equipo where profile_id in ($1, $2)`, [U.consultor, U.lector])
  assert.equal(eq.rows[0].n, 2)
})

test('rol lectura: ve datos pero no puede crear ni editar', async () => {
  await como(U.lector, async (tx) => {
    const c = await tx.query(`select nombre from public.clientes`)
    assert.equal(c.rows.length, 1)
  })
  await assert.rejects(
    como(U.lector, (tx) => tx.query(`insert into public.clientes (nombre) values ('No debería')`)),
    /row-level security/,
  )
  const r = await como(U.lector, (tx) => tx.query(`update public.clientes set notas = 'x'`))
  assert.equal(r.affectedRows, 0)
})

test('no se puede dejar el sistema sin admin', async () => {
  await assert.rejects(
    como(U.admin, (tx) => tx.query(`update public.profiles set rol = 'consultor' where id = $1`, [U.admin])),
    /al menos un administrador/,
  )
})

test('jerarquía: la acción hereda cliente, objetivo y área del pilar', async () => {
  await como(U.consultor, async (tx) => {
    const cli = await tx.query(`insert into public.clientes (nombre) values ('Endesa Chile') returning id`)
    U.cliente = cli.rows[0].id
    const obj = await tx.query(`insert into public.objetivos (cliente_id, titulo) values ($1, 'Posicionamiento regulatorio') returning id`, [U.cliente])
    U.objetivo = obj.rows[0].id
    const pil = await tx.query(`insert into public.pilares (objetivo_id, nombre, area) values ($1, 'Gobierno', 'ap') returning id, cliente_id`, [U.objetivo])
    U.pilar = pil.rows[0].id
    assert.equal(pil.rows[0].cliente_id, U.cliente)
    const acc = await tx.query(
      `insert into public.acciones (cliente_id, pilar_id, tema) values ($1, $2, 'Mapeo de actores') returning *`,
      [U.cliente, U.pilar],
    )
    U.accion = acc.rows[0].id
    assert.equal(acc.rows[0].objetivo_id, U.objetivo)
    assert.equal(acc.rows[0].area, 'ap')
    assert.equal(acc.rows[0].created_by, U.consultor)
  })
})

test('reglas de estado: fecha obligatoria y transiciones válidas', async () => {
  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`update public.acciones set estado = 'en_curso' where id = $1`, [U.accion])),
    /requiere fecha/,
  )
  await como(U.consultor, (tx) =>
    tx.query(`update public.acciones set estado = 'completada', fecha_ejecucion = '2026-10-01' where id = $1`, [U.accion]),
  )
  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`update public.acciones set estado = 'cancelada' where id = $1`, [U.accion])),
    /Transición de estado no permitida/,
  )
  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`update public.acciones set tipo_actividad = 'inventado' where id = $1`, [U.accion])),
    /Tipo de actividad no válido/,
  )
})

test('bloqueo optimista: una versión desactualizada devuelve PT409', async () => {
  const { rows } = await db.query(`select version from public.acciones where id = $1`, [U.accion])
  const v = rows[0].version
  await como(U.consultor, (tx) => tx.query(`update public.acciones set notas = 'A', version = $2 where id = $1`, [U.accion, v]))
  await assert.rejects(
    como(U.admin, (tx) => tx.query(`update public.acciones set notas = 'B', version = $2 where id = $1`, [U.accion, v])),
    (e) => e.code === 'PT409',
  )
})

test('reunión completada registra la fecha de realización', async () => {
  const r = await como(U.consultor, (tx) =>
    tx.query(
      `insert into public.acciones (cliente_id, pilar_id, tema, tipo_actividad, estado, fecha_ejecucion)
       values ($1, $2, 'Reunión con regulador', 'reunion', 'completada', '2026-10-15') returning realizada_en`,
      [U.cliente, U.pilar],
    ),
  )
  assert.ok(r.rows[0].realizada_en)
  await como(U.consultor, (tx) =>
    tx.query(
      `insert into public.acciones (cliente_id, pilar_id, tema, tipo_actividad, fecha_ejecucion)
       values ($1, $2, 'Reunión pendiente', 'reunion', '2020-01-10')`,
      [U.cliente, U.pilar],
    ),
  )
})

test('KPIs agregados respetan filtros', async () => {
  const { rows } = await como(U.lector, (tx) => tx.query(`select public.kpis_monitoreo($1) k`, [{ clientes: [U.cliente] }]))
  const k = rows[0].k
  assert.equal(k.total, 3)
  assert.equal(k.completadas, 2)
  assert.equal(k.reuniones_planificadas, 2)
  assert.equal(k.reuniones_realizadas, 1)
  assert.equal(k.vencidas, 1)
  assert.equal(k.avance, 66.7)
  assert.equal(k.por_area[0].clave, 'ap')
  assert.equal(k.por_mes.length, 2)

  const q = await como(U.lector, (tx) => tx.query(`select count(*)::int n from public.acciones_filtradas($1)`, [{ q: 'regulador' }]))
  assert.equal(q.rows[0].n, 1)
  const venc = await como(U.lector, (tx) => tx.query(`select count(*)::int n from public.acciones_filtradas($1)`, [{ vencidas: true }]))
  assert.equal(venc.rows[0].n, 1)
})

test('auditoría registra los cambios campo a campo', async () => {
  const { rows } = await como(U.lector, (tx) =>
    tx.query(`select cambios, usuario_id from public.audit_log where tabla = 'acciones' and registro_id = $1 and operacion = 'update' order by id`, [U.accion]),
  )
  assert.ok(rows.length >= 2)
  assert.deepEqual(rows[0].cambios.estado, ['pendiente', 'completada'])
  assert.equal(rows[0].usuario_id, U.consultor)
})

test('borrado lógico: solo admin; los demás dejan de ver el registro', async () => {
  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`update public.acciones set deleted_at = now() where id = $1`, [U.accion])),
    /Solo un administrador/,
  )
  await como(U.admin, (tx) => tx.query(`update public.acciones set deleted_at = now() where id = $1`, [U.accion]))
  const r = await como(U.consultor, (tx) => tx.query(`select * from public.acciones where id = $1`, [U.accion]))
  assert.equal(r.rows.length, 0)
  const a = await como(U.admin, (tx) => tx.query(`select * from public.acciones where id = $1`, [U.accion]))
  assert.equal(a.rows.length, 1)
})

test('importación: crea jerarquía por nombre y es transaccional', async () => {
  const filas = [
    { cliente: 'endesa chile', objetivo: 'Posicionamiento regulatorio', pilar: 'Gobierno', tema: 'Seguimiento ley', responsable: 'Carlos Vásquez', estado: 'pendiente' },
    { cliente: 'Banco Pichincha', pilar: 'Prensa', area: 'com', tema: 'Nota de prensa', responsable: 'Rosa Morales', fecha_ejecucion: '2026-11-20', tipo_actividad: 'comunicacion' },
    { cliente: 'Banco Pichincha', pilar: 'Prensa', tema: 'Reunión editor', tipo_actividad: 'reunion', fecha_ejecucion: '2026-11-21' },
  ]
  const { rows } = await como(U.consultor, (tx) => tx.query(`select public.importar_acciones($1) r`, [filas]))
  assert.deepEqual(rows[0].r, { clientes: 1, objetivos: 1, pilares: 1, equipo: 1, acciones: 3 })

  const malas = [{ cliente: 'Nuevo SA', tema: 'Ok' }, { cliente: 'Nuevo SA', tema: 'Mal', estado: 'inexistente' }]
  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`select public.importar_acciones($1)`, [malas])),
    /Fila 2: Estado no válido/,
  )
  const n = await db.query(`select count(*)::int n from public.clientes where nombre = 'Nuevo SA'`)
  assert.equal(n.rows[0].n, 0)

  await assert.rejects(
    como(U.lector, (tx) => tx.query(`select public.importar_acciones($1)`, [filas])),
    /No tienes permisos/,
  )
})

test('detalle de actividad: acuerdos, tareas derivadas, permisos y versión', async () => {
  const nueva = (tx, tema, extra = {}) =>
    tx.query(
      `insert into public.acciones (cliente_id, tema, estado, fecha_ejecucion, origen_id)
       values ($1, $2, $3, '2026-10-28', $4) returning id, realizada_en::text`,
      [U.cliente, tema, extra.estado ?? 'pendiente', extra.origen ?? null],
    )
  const { origen, detalle } = await como(U.consultor, async (tx) => {
    const a = (await nueva(tx, 'Gestión con el banco', { estado: 'completada' })).rows[0]
    assert.equal(a.realizada_en, '2026-10-28') // también para lo que no es reunión
    const d = await tx.query(`insert into public.actividad_detalle (accion_id, resumen) values ($1, 'Se revisó la propuesta') returning id`, [a.id])
    await tx.query(`insert into public.acuerdos (accion_id, tipo, descripcion) values ($1, 'compromiso_cliente', 'El banco envía los datos')`, [a.id])
    await nueva(tx, 'Preparar informe', { origen: a.id })
    return { origen: a.id, detalle: d.rows[0].id }
  })

  await como(U.lector, async (tx) => {
    assert.equal((await tx.query(`select 1 from public.actividad_detalle where accion_id = $1`, [origen])).rows.length, 1)
    assert.equal((await tx.query(`select estado from public.acuerdos where accion_id = $1`, [origen])).rows[0].estado, 'abierto')
    assert.equal((await tx.query(`select 1 from public.acciones where origen_id = $1`, [origen])).rows.length, 1)
    assert.equal((await tx.query(`update public.acuerdos set estado = 'cumplido'`)).affectedRows, 0)
  })
  await assert.rejects(
    como(U.lector, (tx) => tx.query(`insert into public.acuerdos (accion_id, descripcion) values ($1, 'x')`, [origen])),
    /row-level security/,
  )

  const guardar = (u) => como(u, (tx) => tx.query(`update public.actividad_detalle set resumen = 'otro', version = 1 where id = $1`, [detalle]))
  await guardar(U.consultor)
  await assert.rejects(guardar(U.admin), (e) => e.code === 'PT409')

  await assert.rejects(
    como(U.consultor, (tx) => tx.query(`update public.acuerdos set deleted_at = now() where accion_id = $1`, [origen])),
    /Solo un administrador/,
  )
})

test('app conectada (Claude): solo inserta borradores, aunque el usuario sea admin', async () => {
  const app = { client_id: 'claude' }
  const enviar = (tx, extra = {}) => {
    const f = { titulo: 'Reunión', fecha: '2026-10-28', cliente: 'Banco', contenido: {}, ...extra }
    return tx.query(
      `insert into public.reunion_borradores (${Object.keys(f)}) values (${Object.keys(f).map((_, i) => `$${i + 1}`)})`,
      Object.values(f),
    )
  }
  const tablas = (await db.query(`select tablename t from pg_tables where schemaname = 'public'`)).rows.map((r) => r.t)

  await como(U.admin, async (tx) => {
    await enviar(tx)
    for (const t of tablas) {
      const { rows } = await tx.query(`select * from public."${t}"`)
      if (t === 'profiles') assert.deepEqual(rows.map((r) => r.id), [U.admin])
      else assert.equal(rows.length, 0, `la app no debería leer ${t}`)
    }
    assert.equal((await tx.query(`update public.profiles set nombre = 'x'`)).affectedRows, 0)
    assert.equal((await tx.query(`update public.clientes set notas = 'x'`)).affectedRows, 0)
  }, app)
  for (const sql of [`insert into public.clientes (nombre) values ('App')`, `insert into public.acciones (cliente_id, tema) values ('${U.cliente}', 'App')`])
    await assert.rejects(como(U.admin, (tx) => tx.query(sql), app), /row-level security|no válido/)

  await assert.rejects(como(U.lector, (tx) => enviar(tx), app), /row-level security/)
  await assert.rejects(como(U.consultor, (tx) => enviar(tx, { created_by: U.admin }), app), /row-level security/)
  await assert.rejects(como(U.consultor, (tx) => enviar(tx, { estado: 'aprobado' }), app), /row-level security/)

  // En el CRM lo ven quien lo envió y los administradores; no pasa por la auditoría.
  await como(U.consultor, (tx) => enviar(tx, { titulo: 'Del consultor' }), app)
  const ve = async (u) => (await como(u, (tx) => tx.query(`select titulo from public.reunion_borradores`))).rows.length
  assert.deepEqual([await ve(U.admin), await ve(U.consultor), await ve(U.lector)], [2, 1, 0])
  assert.equal((await db.query(`select 1 from public.audit_log where tabla = 'reunion_borradores'`)).rows.length, 0)
})

test('aprobar un borrador crea todo o nada, una sola vez, y solo quien corresponde', async () => {
  const borrador = async () =>
    (await db.query(
      `insert into public.reunion_borradores (titulo, fecha, cliente, contenido, created_by)
       values ('Reunión', '2026-10-28', 'Banco', '{}', $1) returning id`, [U.consultor])).rows[0].id
  const datos = {
    cliente_id: U.cliente, fecha: '2026-10-28', titulo: 'Reunión con el banco', resumen: 'Se revisó', equipo_ids: [], contacto_ids: [],
    acuerdos: [{ tipo: 'compromiso_cliente', descripcion: 'Enviar datos', fecha_limite: '2026-11-10' }],
    tareas: [{ descripcion: 'Preparar informe', fecha: null }],
  }
  const aprobar = (u, id, d = datos, claims) =>
    como(u, async (tx) => (await tx.query(`select public.aprobar_borrador($1, $2) id`, [id, d])).rows[0].id, claims)
  const contar = async () => (await db.query(`select count(*)::int n from public.acciones`)).rows[0].n

  const id = await borrador()
  const antes = await contar()
  await assert.rejects(aprobar(U.lector, id), /ya fue revisado o no tienes permiso/)
  await assert.rejects(aprobar(U.consultor, id, datos, { client_id: 'claude' }), /ya fue revisado o no tienes permiso/)
  await assert.rejects(aprobar(U.consultor, id, { ...datos, tareas: [{ descripcion: ' ' }] }), /check constraint/)
  assert.equal(await contar(), antes)

  const accion = await aprobar(U.consultor, id)
  const { rows } = await db.query(
    `select a.estado, a.tipo_actividad, a.realizada_en::text, d.resumen, c.tipo, t.tema tarea, t.estado tarea_estado, b.estado borrador
       from public.acciones a join public.actividad_detalle d on d.accion_id = a.id join public.acuerdos c on c.accion_id = a.id
       join public.acciones t on t.origen_id = a.id join public.reunion_borradores b on b.accion_id = a.id where a.id = $1`, [accion])
  assert.deepEqual(rows, [{ estado: 'completada', tipo_actividad: 'reunion', realizada_en: '2026-10-28', resumen: 'Se revisó',
    tipo: 'compromiso_cliente', tarea: 'Preparar informe', tarea_estado: 'pendiente', borrador: 'aprobado' }])
  await assert.rejects(aprobar(U.admin, id), /ya fue revisado/)

  // Sobre una reunión ya planificada no duplica la acción; un admin puede aprobar lo de otra persona.
  const plan = (await db.query(
    `insert into public.acciones (cliente_id, tema, tipo_actividad, fecha_ejecucion) values ($1, 'Planificada', 'reunion', '2026-10-27') returning id`, [U.cliente])).rows[0].id
  assert.equal(await aprobar(U.admin, await borrador(), { ...datos, accion_id: plan, tareas: [] }), plan)
  const p = await db.query(`select tema, estado, fecha_ejecucion::text f, realizada_en::text r from public.acciones where id = $1`, [plan])
  assert.deepEqual(p.rows[0], { tema: 'Planificada', estado: 'completada', f: '2026-10-27', r: '2026-10-28' })
  await assert.rejects(aprobar(U.admin, await borrador(), { ...datos, accion_id: plan }), /ya no está disponible/)

  // Descartar: un borrador resuelto no se puede reabrir ni se puede tocar su contenido.
  const otro = await borrador()
  const marcar = (e) => como(U.consultor, (tx) => tx.query(`update public.reunion_borradores set estado = $1 where id = $2`, [e, otro]))
  assert.equal((await marcar('descartado')).affectedRows, 1)
  assert.equal((await marcar('pendiente')).affectedRows, 0)
  await assert.rejects(como(U.consultor, (tx) => tx.query(`update public.reunion_borradores set contenido = '[]'`)), /permission denied/)
})

test('seed.sql de demo se aplica sin errores sobre una base limpia', async () => {
  const limpia = await nuevaBase()
  await limpia.exec(readFileSync(join(raiz, 'seed.sql'), 'utf8'))
  const { rows } = await limpia.query(`select count(*)::int n from public.acciones`)
  assert.equal(rows[0].n, 40)
  await limpia.close()
})
