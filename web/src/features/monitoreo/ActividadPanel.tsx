import { useState, type FormEvent, type ReactNode } from 'react'
import { Campo, Cargando, ErrorCaja, Tag } from '../../components/ui'
import { useToast } from '../../components/Toast'
import { useAuth } from '../auth/AuthProvider'
import { useCatalogos, useEquipo } from '../../hooks/datos'
import { useContactos, useGuardar } from '../clientes/api'
import { useActividad, useMutacionesAcciones, useTareas } from './api'
import { esConflictoVersion } from '../../lib/errores'
import type { Persona } from '../../lib/actividad'
import { fecha } from '../../lib/format'
import type { Accion, AccionDetalle, ActividadDetalle, Acuerdo, ColorTag, Contacto } from '../../lib/tipos'

export const TIPOS: Record<Acuerdo['tipo'], string> = { acuerdo: 'Acuerdo', compromiso_cliente: 'Compromiso del cliente' }
const ESTADOS: Record<Acuerdo['estado'], [string, ColorTag]> = {
  abierto: ['Abierto', 'amber'],
  cumplido: ['Cumplido', 'green'],
  cancelado: ['Cancelado', 'gray'],
}
const texto = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim() || null

/** Qué se hizo, con quién, qué se acordó y qué tareas salieron de una acción. */
export function ActividadPanel({ accion }: { accion: AccionDetalle }) {
  const q = useActividad(accion.id)
  const contactos = useContactos(accion.cliente_id)
  const [carga, setCarga] = useState(0) // al recargar tras un conflicto, vuelve a montar el formulario

  if (q.error) return <ErrorCaja error={q.error} reintentar={() => q.refetch()} />
  // Se espera a la lectura fresca: el formulario toma sus valores iniciales una sola vez.
  if (!q.data || !q.isFetchedAfterMount) return <Cargando />
  return (
    <div className="flex flex-col gap-7">
      <QueSeHizo
        key={carga}
        accionId={accion.id}
        detalle={q.data.detalle}
        contactos={contactos.data ?? []}
        leer={async () => (await q.refetch({ throwOnError: true })).data?.detalle ?? null}
        onRecargar={() => setCarga((n) => n + 1)}
      />
      <Acuerdos accionId={accion.id} acuerdos={q.data.acuerdos} contactos={contactos.data ?? []} />
      <Tareas accion={accion} />
    </div>
  )
}

function QueSeHizo({
  accionId,
  detalle,
  contactos,
  leer,
  onRecargar,
}: {
  accionId: string
  detalle: ActividadDetalle | null
  contactos: Contacto[]
  leer: () => Promise<ActividadDetalle | null>
  onRecargar: () => void
}) {
  const { puedeEditar } = useAuth()
  const { avisar, avisarError } = useToast()
  const equipo = useEquipo().data ?? []
  const guardar = useGuardar('actividad_detalle', [['actividad', accionId], ['acciones', 'realizadas']])
  const [base, setBase] = useState(detalle)
  const [resumen, setResumen] = useState(detalle?.resumen ?? '')
  const [equipoIds, setEquipoIds] = useState(detalle?.equipo_ids ?? [])
  const [contactoIds, setContactoIds] = useState(detalle?.contacto_ids ?? [])
  const [conflicto, setConflicto] = useState(false)

  async function enviar(sobre: ActividadDetalle | null) {
    try {
      const fila = await guardar.mutateAsync({
        id: sobre?.id,
        version: sobre?.version,
        datos: { accion_id: accionId, resumen: resumen.trim() || null, equipo_ids: equipoIds, contacto_ids: contactoIds },
      })
      setBase(fila as ActividadDetalle)
      setConflicto(false)
      avisar('Detalle guardado')
    } catch (e) {
      // 23505: otra persona creó el detalle de esta misma acción mientras tanto.
      if (esConflictoVersion(e) || (e as { code?: string }).code === '23505') setConflicto(true)
      else avisarError(e)
    }
  }

  async function resolver(conservarLoMio: boolean) {
    try {
      const actual = await leer()
      if (conservarLoMio) await enviar(actual)
      else onRecargar()
    } catch (e) {
      avisarError(e)
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void enviar(base)
      }}
    >
      {conflicto && (
        <div role="alert" className="p-3 rounded-lg text-sm flex flex-wrap items-center gap-2" style={{ background: 'var(--amber-dim)', color: 'var(--amber)' }}>
          <span className="flex-1 min-w-48">Otra persona guardó este detalle mientras lo editabas.</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => resolver(false)}>Ver sus cambios</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => resolver(true)}>Guardar los míos</button>
        </div>
      )}
      <fieldset disabled={!puedeEditar} className="contents">
        <Campo etiqueta="Qué se hizo">
          <textarea className="input min-h-24" value={resumen} onChange={(e) => setResumen(e.target.value)} />
        </Campo>
        <Participantes titulo="Participantes de Elemento" opciones={equipo} elegidos={equipoIds} onCambio={setEquipoIds} vacio="No hay miembros en el equipo." />
        <Participantes titulo="Participantes del cliente" opciones={contactos} elegidos={contactoIds} onCambio={setContactoIds} vacio="Este cliente no tiene contactos. Agrégalos en su perfil." />
      </fieldset>
      {puedeEditar && (
        <button type="submit" className="btn btn-primary self-end" disabled={guardar.isPending}>
          {guardar.isPending ? 'Guardando…' : 'Guardar detalle'}
        </button>
      )}
    </form>
  )
}

export function Participantes({
  titulo,
  opciones,
  elegidos,
  onCambio,
  vacio,
}: {
  titulo: string
  opciones: { id: string; nombre: string }[]
  elegidos: string[]
  onCambio: (ids: string[]) => void
  vacio: string
}) {
  // Los eliminados (o de otro cliente) se siguen mostrando para poder quitarlos.
  const todas = [
    ...opciones,
    ...elegidos.filter((id) => !opciones.some((o) => o.id === id)).map((id) => ({ id, nombre: 'No disponible' })),
  ]
  return (
    <fieldset>
      <legend className="label-mono mb-2">{titulo}</legend>
      {todas.length === 0 ? (
        <p className="text-sm text-faint">{vacio}</p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2 max-h-36 overflow-y-auto">
          {todas.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={elegidos.includes(o.id)}
                onChange={(e) => onCambio(e.target.checked ? [...elegidos, o.id] : elegidos.filter((id) => id !== o.id))}
              />
              {o.nombre}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  )
}

export function AcuerdoFila({ acuerdo: a, contactos, children }: { acuerdo: Acuerdo; contactos: Persona[]; children?: ReactNode }) {
  return (
    <li className="border border-line rounded-lg p-3 flex flex-wrap items-center gap-2 text-sm">
      <div className="flex-1 min-w-48">
        <div className="whitespace-pre-line">{a.descripcion}</div>
        <div className="text-xs text-faint">
          {[
            TIPOS[a.tipo],
            a.contacto_id && (contactos.find((c) => c.id === a.contacto_id)?.nombre ?? 'Contacto no disponible'),
            a.fecha_limite && `para el ${fecha(a.fecha_limite)}`,
          ].filter(Boolean).join(' · ')}
        </div>
      </div>
      <Tag color={ESTADOS[a.estado][1]}>{ESTADOS[a.estado][0]}</Tag>
      {children}
    </li>
  )
}

export function TareaFila({ tarea: t, responsable }: { tarea: Accion; responsable?: string }) {
  const cat = useCatalogos()
  return (
    <li className="border border-line rounded-lg p-3 flex flex-wrap items-center gap-2 text-sm">
      <div className="flex-1 min-w-48">
        <div>{t.tema}</div>
        <div className="text-xs text-faint">
          {[responsable ?? 'Sin responsable', t.fecha_ejecucion && `para el ${fecha(t.fecha_ejecucion)}`].filter(Boolean).join(' · ')}
        </div>
      </div>
      <Tag color={cat.buscar('estado_accion', t.estado)?.color}>{cat.etiqueta('estado_accion', t.estado)}</Tag>
    </li>
  )
}

function Acuerdos({ accionId, acuerdos, contactos }: { accionId: string; acuerdos: Acuerdo[]; contactos: Contacto[] }) {
  const { puedeEditar } = useAuth()
  const { avisarError } = useToast()
  const guardar = useGuardar('acuerdos', [['actividad', accionId], ['acciones', 'realizadas']])
  const [editando, setEditando] = useState<Partial<Acuerdo> | null>(null)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    try {
      await guardar.mutateAsync({
        id: editando?.id,
        version: editando?.version,
        datos: {
          accion_id: accionId,
          tipo: texto(fd, 'tipo'),
          descripcion: texto(fd, 'descripcion'),
          contacto_id: texto(fd, 'contacto_id'),
          fecha_limite: texto(fd, 'fecha_limite'),
          estado: texto(fd, 'estado'),
        },
      })
      setEditando(null)
    } catch (err) {
      avisarError(err)
    }
  }

  return (
    <section>
      <header className="flex items-center justify-between mb-2">
        <h3 className="font-semibold">Acuerdos y compromisos del cliente</h3>
        {puedeEditar && !editando && (
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setEditando({})}>+ Acuerdo</button>
        )}
      </header>
      {!acuerdos.length && !editando && <p className="text-sm text-faint">Sin acuerdos registrados.</p>}
      <ul className="flex flex-col gap-2">
        {acuerdos.map((a) => (
          <AcuerdoFila key={a.id} acuerdo={a} contactos={contactos}>
            {puedeEditar && (
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setEditando(a)}>Editar</button>
            )}
          </AcuerdoFila>
        ))}
      </ul>
      {editando && (
        <form key={editando.id ?? 'nuevo'} onSubmit={enviar} className="grid sm:grid-cols-2 gap-3 mt-3 p-3 rounded-lg border border-line">
          <Campo etiqueta="Descripción *" className="sm:col-span-2">
            <input className="input" name="descripcion" required pattern=".*\S.*" defaultValue={editando.descripcion} autoFocus />
          </Campo>
          <Campo etiqueta="Tipo">
            <select className="input" name="tipo" defaultValue={editando.tipo ?? 'acuerdo'}>
              {Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Quién lo asume (cliente)">
            <select className="input" name="contacto_id" defaultValue={editando.contacto_id ?? ''}>
              <option value="">—</option>
              {editando.contacto_id && !contactos.some((c) => c.id === editando.contacto_id) && (
                <option value={editando.contacto_id}>Contacto no disponible</option>
              )}
              {contactos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Fecha límite">
            <input className="input" type="date" name="fecha_limite" defaultValue={editando.fecha_limite ?? ''} />
          </Campo>
          <Campo etiqueta="Estado">
            <select className="input" name="estado" defaultValue={editando.estado ?? 'abierto'}>
              {Object.entries(ESTADOS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </Campo>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" className="btn btn-sm btn-outline" onClick={() => setEditando(null)}>Cancelar</button>
            <button type="submit" className="btn btn-sm btn-primary" disabled={guardar.isPending}>Guardar</button>
          </div>
        </form>
      )}
    </section>
  )
}

function Tareas({ accion }: { accion: AccionDetalle }) {
  const { puedeEditar } = useAuth()
  const { avisar, avisarError } = useToast()
  const equipo = useEquipo().data ?? []
  const q = useTareas(accion.id)
  const { crear } = useMutacionesAcciones()
  const [abierto, setAbierto] = useState(false)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    try {
      await crear.mutateAsync({
        cliente_id: accion.cliente_id,
        objetivo_id: accion.objetivo_id,
        pilar_id: accion.pilar_id,
        area: accion.area,
        origen_id: accion.id,
        tema: texto(fd, 'tema') ?? '',
        responsable_id: texto(fd, 'responsable_id'),
        fecha_ejecucion: texto(fd, 'fecha_ejecucion'),
      })
      avisar('Tarea creada')
      setAbierto(false)
    } catch (err) {
      avisarError(err)
    }
  }

  return (
    <section>
      <header className="flex items-center justify-between mb-2">
        <h3 className="font-semibold">Tareas de Elemento</h3>
        {puedeEditar && !abierto && (
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setAbierto(true)}>+ Tarea</button>
        )}
      </header>
      {q.error ? (
        <ErrorCaja error={q.error} reintentar={() => q.refetch()} />
      ) : q.data?.length ? (
        <ul className="flex flex-col gap-2">
          {q.data.map((t) => (
            <TareaFila key={t.id} tarea={t} responsable={t.responsable?.nombre} />
          ))}
        </ul>
      ) : (
        !q.isLoading && !abierto && <p className="text-sm text-faint">Sin tareas. Las que agregues aparecerán también en la lista de acciones.</p>
      )}
      {abierto && (
        <form onSubmit={enviar} className="grid sm:grid-cols-2 gap-3 mt-3 p-3 rounded-lg border border-line">
          <Campo etiqueta="Tarea *" className="sm:col-span-2">
            <input className="input" name="tema" required pattern=".*\S.*" autoFocus />
          </Campo>
          <Campo etiqueta="Responsable">
            <select className="input" name="responsable_id">
              <option value="">Sin responsable</option>
              {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Fecha">
            <input className="input" type="date" name="fecha_ejecucion" />
          </Campo>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" className="btn btn-sm btn-outline" onClick={() => setAbierto(false)}>Cancelar</button>
            <button type="submit" className="btn btn-sm btn-primary" disabled={crear.isPending}>Crear tarea</button>
          </div>
        </form>
      )}
    </section>
  )
}
