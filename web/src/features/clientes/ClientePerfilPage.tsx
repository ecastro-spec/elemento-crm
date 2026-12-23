import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useCliente, useContactos, useEliminar, useEstructura, useGuardar, useServicios } from './api'
import { ClienteForm } from './ClientesPage'
import { HistorialActividades } from './HistorialActividades'
import { AccionForm } from '../monitoreo/AccionForm'
import { useAccionesTodas, useKpis } from '../monitoreo/api'
import { useCatalogos, useEquipo, useRealtime } from '../../hooks/datos'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../../components/Toast'
import { Avatar, Barra, Campo, Card, Cargando, ErrorCaja, KpiCard, Modal, Punto, Tag, Vacio } from '../../components/ui'
import { FILTROS_VACIOS, filtrosAURL } from '../../lib/filtros'
import { fecha, porcentaje } from '../../lib/format'
import type { AccionDetalle, Contacto, Objetivo, Pilar } from '../../lib/tipos'

const PESTANAS = [
  ['resumen', 'Resumen'],
  ['estructura', 'Objetivos y acciones'],
  ['actividad', 'Historial de actividades'],
  ['contactos', 'Contactos'],
  ['servicios', 'Servicios'],
] as const
type Pestana = (typeof PESTANAS)[number][0]

export function ClientePerfilPage() {
  const { id } = useParams<{ id: string }>()
  const [params, setParams] = useSearchParams()
  const pestana = (PESTANAS.find(([k]) => k === params.get('tab'))?.[0] ?? 'resumen') as Pestana
  const cliente = useCliente(id)
  const cat = useCatalogos()
  const equipo = useEquipo().data ?? []
  const { puedeEditar } = useAuth()
  const [editando, setEditando] = useState(false)
  useRealtime(['clientes', 'objetivos', 'pilares', 'acciones'], [['cliente', id!], ['estructura', id!], ['acciones']])

  if (cliente.error) return <ErrorCaja error={cliente.error} reintentar={() => cliente.refetch()} />
  if (!cliente.data) return <Cargando />
  const c = cliente.data
  const est = cat.buscar('estado_cliente', c.estado)

  return (
    <div className="vista">
      <Link to="/clientes" className="label-mono hover:text-accent inline-block mb-4">← Clientes</Link>

      <section className="card p-6 mb-5 flex flex-wrap items-center gap-5">
        <Avatar nombre={c.nombre} tam={56} />
        <div className="flex-1 min-w-48">
          <h1 className="text-[26px] font-bold leading-tight">{c.nombre}</h1>
          <div className="flex flex-wrap gap-2 mt-1">
            {c.sector && <Tag color="gold">{cat.etiqueta('sector', c.sector)}</Tag>}
            {c.area && <Tag color={cat.buscar('area', c.area)?.color}>{cat.etiqueta('area', c.area)}</Tag>}
          </div>
        </div>
        <dl className="flex flex-wrap gap-6 text-sm">
          {[
            ['Estado', <span key="estado" className="inline-flex items-center gap-2"><Punto color={est?.color} />{est?.etiqueta ?? c.estado}</span>],
            ['Gestor', equipo.find((m) => m.id === c.gestor_id)?.nombre ?? '—'],
            ['Cliente desde', fecha(c.desde)],
          ].map(([k, v]) => (
            <div key={k as string} className="border-l border-line pl-4">
              <dt className="label-mono mb-1">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {puedeEditar && (
          <button className="btn btn-outline" onClick={() => setEditando(true)}>Editar</button>
        )}
        {c.notas && <p className="w-full text-sm text-dim whitespace-pre-line">{c.notas}</p>}
      </section>

      <nav className="flex gap-2 mb-5 overflow-x-auto" role="tablist">
        {PESTANAS.map(([k, t]) => (
          <button
            key={k}
            role="tab"
            aria-selected={pestana === k}
            aria-pressed={pestana === k}
            className="chip"
            onClick={() => setParams(k === 'resumen' ? {} : { tab: k }, { replace: true })}
          >
            {t}
          </button>
        ))}
      </nav>

      {pestana === 'resumen' && <Resumen clienteId={c.id} />}
      {pestana === 'estructura' && <Estructura clienteId={c.id} />}
      {pestana === 'actividad' && <HistorialActividades key={c.id} clienteId={c.id} />}
      {pestana === 'contactos' && <Contactos clienteId={c.id} />}
      {pestana === 'servicios' && <Servicios clienteId={c.id} />}

      <ClienteForm abierto={editando} cliente={c} onCerrar={() => setEditando(false)} />
    </div>
  )
}

// ── Resumen ───────────────────────────────────────────────────────────
function Resumen({ clienteId }: { clienteId: string }) {
  const filtros = { ...FILTROS_VACIOS, clientes: [clienteId] }
  const k = useKpis(filtros).data
  if (!k) return <Cargando />
  const enlace = (extra = {}) => `/acciones?${filtrosAURL({ ...filtros, ...extra })}`
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <KpiCard etiqueta="Acciones" valor={k.total} color="gold" />
        <KpiCard etiqueta="Avance" valor={porcentaje(k.avance)} sub={`${k.completadas} completadas`} color="green" />
        <KpiCard etiqueta="Reuniones" valor={`${k.reuniones_realizadas}/${k.reuniones_planificadas}`} sub="realizadas / planificadas" color="blue" />
        <KpiCard etiqueta="Vencidas" valor={k.vencidas} color={k.vencidas ? 'red' : 'amber'} />
      </div>
      <div className="grid lg:grid-cols-2 gap-5">
        <Card titulo="Avance por área / frente">
          {k.por_area.length === 0 ? (
            <Vacio>Sin acciones registradas.</Vacio>
          ) : (
            <ul className="flex flex-col gap-4">
              {k.por_area.map((a) => (
                <li key={a.clave}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{a.etiqueta}</span>
                    <span className="text-faint tabular-nums">{a.completadas}/{a.total}</span>
                  </div>
                  <Barra valor={a.total ? (100 * a.completadas) / a.total : 0} color="green" />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card titulo="Accesos rápidos">
          <div className="flex flex-col gap-2">
            <Link className="btn btn-outline justify-start" to={enlace()}>Ver todas las acciones del cliente →</Link>
            <Link className="btn btn-outline justify-start" to={enlace({ vencidas: true })}>Acciones vencidas ({k.vencidas}) →</Link>
            <Link className="btn btn-outline justify-start" to={enlace({ tipo: 'reunion' })}>Reuniones →</Link>
            <Link className="btn btn-outline justify-start" to={`/?${filtrosAURL(filtros)}`}>Dashboard del cliente →</Link>
          </div>
        </Card>
      </div>
    </>
  )
}

// ── Objetivos → Pilares → Acciones ────────────────────────────────────
type EdicionNombre =
  | { tipo: 'objetivo'; item?: Objetivo }
  | { tipo: 'pilar'; objetivoId: string; item?: Pilar }

function Estructura({ clienteId }: { clienteId: string }) {
  const estructura = useEstructura(clienteId)
  const acciones = useAccionesTodas({ ...FILTROS_VACIOS, clientes: [clienteId] })
  const cat = useCatalogos()
  const { puedeEditar, esAdmin } = useAuth()
  const { avisar, avisarError } = useToast()
  const [edicion, setEdicion] = useState<EdicionNombre | null>(null)
  const [accion, setAccion] = useState<AccionDetalle | null>(null)
  const [nueva, setNueva] = useState<Partial<AccionDetalle> | null>(null)
  const elimObj = useEliminar('objetivos', [['estructura', clienteId], ['acciones']])
  const elimPil = useEliminar('pilares', [['estructura', clienteId], ['acciones']])

  if (estructura.error) return <ErrorCaja error={estructura.error} />
  if (estructura.isLoading || acciones.isLoading) return <Cargando />

  const todas = acciones.data ?? []
  const delPilar = (pid: string) => todas.filter((a) => a.pilar_id === pid)
  const sinPilar = todas.filter((a) => !a.pilar_id)

  async function borrar(tipo: 'objetivo' | 'pilar', id: string, nombre: string) {
    if (!confirm(`¿Eliminar ${tipo} "${nombre}"? Sus acciones se conservan.`)) return
    try {
      await (tipo === 'objetivo' ? elimObj : elimPil).mutateAsync(id)
      avisar('Eliminado')
    } catch (e) {
      avisarError(e)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {puedeEditar && (
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => setEdicion({ tipo: 'objetivo' })}>+ Objetivo</button>
          <button className="btn btn-outline" onClick={() => setNueva({ cliente_id: clienteId })}>+ Acción</button>
        </div>
      )}

      {estructura.data?.length === 0 && <Card><Vacio>Este cliente aún no tiene objetivos. Crea uno para organizar sus pilares y acciones.</Vacio></Card>}

      {estructura.data?.map((o, i) => (
        <Card
          key={o.id}
          titulo={<><span className="label-mono mr-2">Objetivo {i + 1}</span>{o.titulo}</>}
          acciones={
            puedeEditar && (
              <>
                <button className="btn btn-sm btn-outline" onClick={() => setEdicion({ tipo: 'pilar', objetivoId: o.id })}>+ Pilar</button>
                <button className="btn btn-sm btn-outline" onClick={() => setEdicion({ tipo: 'objetivo', item: o })}>Editar</button>
                {esAdmin && <button className="btn btn-sm btn-danger" onClick={() => borrar('objetivo', o.id, o.titulo)}>Eliminar</button>}
              </>
            )
          }
        >
          {o.descripcion && <p className="text-sm text-dim mb-4">{o.descripcion}</p>}
          {o.pilares.length === 0 && <p className="text-sm text-faint">Sin pilares.</p>}
          <div className="flex flex-col gap-5">
            {o.pilares.map((p) => {
              const items = delPilar(p.id)
              const hechas = items.filter((a) => cat.buscar('estado_accion', a.estado)?.meta.completa).length
              return (
                <div key={p.id}>
                  <div className="flex flex-wrap items-center gap-3 mb-1">
                    <h3 className="font-semibold">{p.nombre}</h3>
                    {p.area && <Tag color={cat.buscar('area', p.area)?.color}>{cat.etiqueta('area', p.area)}</Tag>}
                    <span className="w-28"><Barra valor={items.length ? (100 * hechas) / items.length : 0} color="green" /></span>
                    <span className="text-xs text-faint">{hechas}/{items.length}</span>
                    {puedeEditar && (
                      <span className="ml-auto flex gap-1">
                        <button className="btn btn-sm btn-outline" onClick={() => setNueva({ cliente_id: clienteId, objetivo_id: o.id, pilar_id: p.id })}>+ Acción</button>
                        <button className="btn btn-sm btn-outline" onClick={() => setEdicion({ tipo: 'pilar', objetivoId: o.id, item: p })}>Editar</button>
                        {esAdmin && <button className="btn btn-sm btn-danger" onClick={() => borrar('pilar', p.id, p.nombre)}>×</button>}
                      </span>
                    )}
                  </div>
                  <ListaAcciones items={items} onAbrir={setAccion} />
                </div>
              )
            })}
          </div>
        </Card>
      ))}

      {sinPilar.length > 0 && (
        <Card titulo="Acciones sin pilar asignado">
          <ListaAcciones items={sinPilar} onAbrir={setAccion} />
        </Card>
      )}

      <NombreModal clienteId={clienteId} edicion={edicion} onCerrar={() => setEdicion(null)} />
      <AccionForm
        abierta={!!accion || !!nueva}
        accion={accion}
        iniciales={nueva ?? undefined}
        onCerrar={() => {
          setAccion(null)
          setNueva(null)
        }}
      />
    </div>
  )
}

function ListaAcciones({ items, onAbrir }: { items: AccionDetalle[]; onAbrir: (a: AccionDetalle) => void }) {
  const cat = useCatalogos()
  if (items.length === 0) return <p className="text-sm text-faint px-1 py-2">Sin acciones.</p>
  return (
    <ul className="divide-y divide-[var(--border)]">
      {items.map((a) => (
        <li key={a.id}>
          <button className="w-full text-left flex flex-wrap items-center gap-3 py-2 px-1 hover:bg-surface2 rounded" onClick={() => onAbrir(a)}>
            <Punto color={cat.buscar('estado_accion', a.estado)?.color} />
            <span className="flex-1 min-w-48 text-sm">{a.tema}</span>
            <Tag color={cat.buscar('tipo_actividad', a.tipo_actividad)?.color}>{cat.etiqueta('tipo_actividad', a.tipo_actividad)}</Tag>
            <span className="text-xs text-faint w-24">{fecha(a.fecha_ejecucion)}</span>
            <span className="text-xs text-dim w-32 truncate">{a.responsable?.nombre ?? '—'}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function NombreModal({ clienteId, edicion, onCerrar }: { clienteId: string; edicion: EdicionNombre | null; onCerrar: () => void }) {
  const cat = useCatalogos()
  const { avisar, avisarError } = useToast()
  const invalidar = [['estructura', clienteId], ['acciones']]
  const gObj = useGuardar('objetivos', invalidar)
  const gPil = useGuardar('pilares', invalidar)
  const esObj = edicion?.tipo === 'objetivo'
  const item = edicion?.item

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!edicion) return
    const fd = new FormData(e.currentTarget)
    const nombre = String(fd.get('nombre') ?? '').trim()
    if (!nombre) return
    try {
      if (edicion.tipo === 'objetivo') {
        await gObj.mutateAsync({
          id: item?.id,
          version: item?.version,
          datos: { cliente_id: clienteId, titulo: nombre, descripcion: String(fd.get('descripcion') ?? '').trim() || null },
        })
      } else {
        await gPil.mutateAsync({
          id: item?.id,
          version: item?.version,
          datos: { objetivo_id: edicion.objetivoId, nombre, area: String(fd.get('area') ?? '') || null },
        })
      }
      avisar('Guardado')
      onCerrar()
    } catch (err) {
      avisarError(err)
    }
  }

  return (
    <Modal
      abierto={!!edicion}
      onCerrar={onCerrar}
      titulo={`${item ? 'Editar' : 'Nuevo'} ${esObj ? 'objetivo' : 'pilar / frente'}`}
      pie={
        <>
          <button className="btn btn-outline" onClick={onCerrar}>Cancelar</button>
          <button className="btn btn-primary" type="submit" form="form-nombre">Guardar</button>
        </>
      }
    >
      {edicion && (
        <form id="form-nombre" key={item?.id ?? 'nuevo'} onSubmit={enviar} className="flex flex-col gap-4">
          <Campo etiqueta={esObj ? 'Objetivo *' : 'Nombre del pilar *'}>
            <input
              className="input"
              name="nombre"
              required
              autoFocus
              defaultValue={edicion.tipo === 'objetivo' ? edicion.item?.titulo : edicion.item?.nombre}
            />
          </Campo>
          {edicion.tipo === 'objetivo' ? (
            <Campo etiqueta="Descripción">
              <textarea className="input min-h-20" name="descripcion" defaultValue={edicion.item?.descripcion ?? ''} />
            </Campo>
          ) : (
            <Campo etiqueta="Área">
              <select className="input" name="area" defaultValue={edicion.item?.area ?? ''}>
                <option value="">—</option>
                {cat.porTipo('area').map((a) => (
                  <option key={a.codigo} value={a.codigo}>{a.etiqueta}</option>
                ))}
              </select>
            </Campo>
          )}
        </form>
      )}
    </Modal>
  )
}

// ── Contactos ─────────────────────────────────────────────────────────
function Contactos({ clienteId }: { clienteId: string }) {
  const q = useContactos(clienteId)
  const cat = useCatalogos()
  const { puedeEditar, esAdmin } = useAuth()
  const { avisar, avisarError } = useToast()
  const guardar = useGuardar('contactos', [['contactos', clienteId]])
  const eliminar = useEliminar('contactos', [['contactos', clienteId]])
  const [editando, setEditando] = useState<Partial<Contacto> | null>(null)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const t = (k: string) => String(fd.get(k) ?? '').trim() || null
    try {
      await guardar.mutateAsync({
        id: editando?.id,
        datos: {
          cliente_id: clienteId,
          nombre: t('nombre'),
          cargo: t('cargo'),
          email: t('email'),
          telefono: t('telefono'),
          tipo: t('tipo'),
          es_receptor: fd.get('es_receptor') === 'on',
        },
      })
      avisar('Contacto guardado')
      setEditando(null)
    } catch (err) {
      avisarError(err)
    }
  }

  return (
    <Card
      titulo="Contactos"
      acciones={puedeEditar && <button className="btn btn-sm btn-primary" onClick={() => setEditando({})}>+ Contacto</button>}
    >
      {q.isLoading ? (
        <Cargando />
      ) : !q.data?.length ? (
        <Vacio>Sin contactos registrados.</Vacio>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {q.data.map((c) => (
            <div key={c.id} className="border border-line rounded-xl p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Avatar nombre={c.nombre} tam={30} />
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{c.nombre}</div>
                  <div className="text-xs text-faint truncate">{c.cargo}</div>
                </div>
                {c.es_receptor && <Tag color="gold">Receptor</Tag>}
              </div>
              {c.tipo && <div className="label-mono mt-1">{cat.etiqueta('tipo_contacto', c.tipo)}</div>}
              {c.email && <a className="text-sm text-accent truncate" href={`mailto:${c.email}`}>{c.email}</a>}
              {c.telefono && <a className="text-sm text-dim" href={`tel:${c.telefono}`}>{c.telefono}</a>}
              {puedeEditar && (
                <div className="flex gap-2 mt-2">
                  <button className="btn btn-sm btn-outline" onClick={() => setEditando(c)}>Editar</button>
                  {esAdmin && (
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => confirm(`¿Eliminar a ${c.nombre}?`) && eliminar.mutate(c.id, { onError: avisarError })}
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Modal
        abierto={!!editando}
        onCerrar={() => setEditando(null)}
        titulo={editando?.id ? 'Editar contacto' : 'Nuevo contacto'}
        pie={
          <>
            <button className="btn btn-outline" onClick={() => setEditando(null)}>Cancelar</button>
            <button className="btn btn-primary" type="submit" form="form-contacto" disabled={guardar.isPending}>Guardar</button>
          </>
        }
      >
        {editando && (
          <form id="form-contacto" key={editando.id ?? 'nuevo'} onSubmit={enviar} className="grid sm:grid-cols-2 gap-4">
            <Campo etiqueta="Nombre *" className="sm:col-span-2"><input className="input" name="nombre" required defaultValue={editando.nombre} autoFocus /></Campo>
            <Campo etiqueta="Cargo"><input className="input" name="cargo" defaultValue={editando.cargo ?? ''} /></Campo>
            <Campo etiqueta="Tipo">
              <select className="input" name="tipo" defaultValue={editando.tipo ?? ''}>
                <option value="">—</option>
                {cat.porTipo('tipo_contacto').map((t) => <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Correo"><input className="input" type="email" name="email" defaultValue={editando.email ?? ''} /></Campo>
            <Campo etiqueta="Teléfono"><input className="input" type="tel" name="telefono" defaultValue={editando.telefono ?? ''} /></Campo>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="es_receptor" defaultChecked={editando.es_receptor} /> Recibe informes
            </label>
          </form>
        )}
      </Modal>
    </Card>
  )
}

// ── Servicios contratados ─────────────────────────────────────────────
function Servicios({ clienteId }: { clienteId: string }) {
  const q = useServicios(clienteId)
  const cat = useCatalogos()
  const { puedeEditar } = useAuth()
  const { avisarError } = useToast()
  const guardar = useGuardar('cliente_servicios', [['servicios', clienteId]])
  const [nuevoTema, setNuevoTema] = useState<Record<string, string>>({})

  if (q.isLoading) return <Cargando />
  const servicios = cat.porTipo('servicio')
  const grupos = new Map<string, typeof servicios>()
  for (const s of servicios) {
    const g = `${s.meta.pilar ?? ''} · ${s.meta.grupo ?? ''}`
    grupos.set(g, [...(grupos.get(g) ?? []), s])
  }

  const guardarServicio = (codigo: string, cambios: { activo?: boolean; temas?: string[] }) => {
    const actual = q.data?.find((x) => x.servicio === codigo)
    guardar.mutate(
      { id: actual?.id, datos: actual ? cambios : { cliente_id: clienteId, servicio: codigo, activo: true, temas: [], ...cambios } },
      { onError: avisarError },
    )
  }

  return (
    <div className="grid lg:grid-cols-2 gap-5">
      {[...grupos].map(([g, items]) => (
        <Card key={g} titulo={g}>
          <ul className="flex flex-col gap-4">
            {items.map((s) => {
              const actual = q.data?.find((x) => x.servicio === s.codigo)
              const activo = !!actual?.activo
              return (
                <li key={s.codigo}>
                  <label className="flex items-center gap-3">
                    <input type="checkbox" checked={activo} disabled={!puedeEditar} onChange={(e) => guardarServicio(s.codigo, { activo: e.target.checked })} />
                    <span className={activo ? 'font-medium' : 'text-dim'}>{s.etiqueta}</span>
                  </label>
                  {activo && (
                    <div className="flex flex-wrap gap-1.5 mt-2 ml-7">
                      {actual!.temas.map((t) => (
                        <span key={t} className="tag tag-blue gap-1">
                          {t}
                          {puedeEditar && (
                            <button aria-label={`Quitar ${t}`} onClick={() => guardarServicio(s.codigo, { temas: actual!.temas.filter((x) => x !== t) })}>×</button>
                          )}
                        </span>
                      ))}
                      {puedeEditar && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            const t = (nuevoTema[s.codigo] ?? '').trim()
                            if (!t || actual!.temas.includes(t)) return
                            guardarServicio(s.codigo, { temas: [...actual!.temas, t] })
                            setNuevoTema({ ...nuevoTema, [s.codigo]: '' })
                          }}
                        >
                          <input
                            className="input input-sm w-40"
                            placeholder="+ tema estratégico"
                            value={nuevoTema[s.codigo] ?? ''}
                            onChange={(e) => setNuevoTema({ ...nuevoTema, [s.codigo]: e.target.value })}
                          />
                        </form>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      ))}
    </div>
  )
}
