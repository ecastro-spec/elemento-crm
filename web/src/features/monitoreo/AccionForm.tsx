import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQueryClient } from '@tanstack/react-query'
import { Campo, Modal } from '../../components/ui'
import { useToast } from '../../components/Toast'
import { useAuth } from '../auth/AuthProvider'
import { useCatalogos, useClientes, useEquipo } from '../../hooks/datos'
import { useEstructura, useEliminar } from '../clientes/api'
import { ActividadPanel } from './ActividadPanel'
import { SELECT_DETALLE, useHistorial, useMutacionesAcciones, type CambiosAccion } from './api'
import { supabase } from '../../lib/supabase'
import { esConflictoVersion, mensajeError, ok } from '../../lib/errores'
import { hoyISO } from '../../lib/format'
import type { AccionDetalle, Catalogo } from '../../lib/tipos'

const esquema = z.object({
  cliente_id: z.string().min(1, 'Elige un cliente'),
  objetivo_id: z.string(),
  pilar_id: z.string(),
  tema: z.string().trim().min(1, 'Describe la acción'),
  actores: z.string(),
  responsable_id: z.string(),
  fecha_ejecucion: z.string(),
  estado: z.string().min(1),
  tipo_actividad: z.string().min(1),
  realizada_en: z.string(),
  notas: z.string(),
})
type Valores = z.infer<typeof esquema>

const nulo = (s: string) => (s.trim() === '' ? null : s.trim())

function aValores(a?: Partial<AccionDetalle> | null): Valores {
  return {
    cliente_id: a?.cliente_id ?? '',
    objetivo_id: a?.objetivo_id ?? '',
    pilar_id: a?.pilar_id ?? '',
    tema: a?.tema ?? '',
    actores: a?.actores ?? '',
    responsable_id: a?.responsable_id ?? '',
    fecha_ejecucion: a?.fecha_ejecucion ?? '',
    estado: a?.estado ?? 'pendiente',
    tipo_actividad: a?.tipo_actividad ?? 'gestion',
    realizada_en: a?.realizada_en ?? '',
    notas: a?.notas ?? '',
  }
}

function aCambios(v: Valores): CambiosAccion & { cliente_id: string; tema: string } {
  return {
    cliente_id: v.cliente_id,
    objetivo_id: nulo(v.objetivo_id),
    pilar_id: nulo(v.pilar_id),
    tema: v.tema.trim(),
    actores: nulo(v.actores),
    responsable_id: nulo(v.responsable_id),
    fecha_ejecucion: nulo(v.fecha_ejecucion),
    estado: v.estado,
    tipo_actividad: v.tipo_actividad,
    realizada_en: nulo(v.realizada_en),
    notas: nulo(v.notas),
  }
}

export function AccionForm({
  abierta,
  accion,
  iniciales,
  onCerrar,
}: {
  abierta: boolean
  /** Acción a editar; si es null se crea una nueva. */
  accion: AccionDetalle | null
  /** Valores iniciales al crear (p. ej. cliente/pilar desde el perfil). */
  iniciales?: Partial<AccionDetalle>
  onCerrar: () => void
}) {
  const { puedeEditar, esAdmin } = useAuth()
  const { avisar, avisarError } = useToast()
  const qc = useQueryClient()
  const cat = useCatalogos()
  const clientes = useClientes().data ?? []
  const equipo = useEquipo().data ?? []
  const { crear, actualizar } = useMutacionesAcciones()
  const eliminar = useEliminar('acciones', [['acciones']])
  const [pestana, setPestana] = useState<'detalle' | 'actividad' | 'historial'>('detalle')
  const [conflicto, setConflicto] = useState(false)
  const [version, setVersion] = useState(accion?.version ?? 1)

  const form = useForm<Valores>({ resolver: zodResolver(esquema), defaultValues: aValores(accion ?? iniciales) })
  const { register, handleSubmit, watch, setValue, reset, setError, formState } = form

  useEffect(() => {
    if (!abierta) return
    reset(aValores(accion ?? iniciales))
    setVersion(accion?.version ?? 1)
    setConflicto(false)
    setPestana('detalle')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, accion?.id])

  const clienteId = watch('cliente_id')
  const objetivoId = watch('objetivo_id')
  const estado = watch('estado')
  const tipo = watch('tipo_actividad')
  const estructura = useEstructura(clienteId || undefined).data ?? []
  const pilares = estructura.find((o) => o.id === objetivoId)?.pilares ?? []
  const estadoActual = accion?.estado ?? 'pendiente'
  const opcionesEstado: Catalogo[] = accion ? cat.estadosSiguientes(estadoActual) : cat.porTipo('estado_accion')
  const soloLectura = !puedeEditar

  async function guardar(v: Valores, forzarVersion?: number) {
    const def = cat.buscar('estado_accion', v.estado)
    if (def?.meta.requiere_fecha && !v.fecha_ejecucion) {
      setError('fecha_ejecucion', { message: `El estado "${def.etiqueta}" requiere fecha` })
      return
    }
    try {
      if (accion) {
        await actualizar.mutateAsync({ id: accion.id, version: forzarVersion ?? version, cambios: aCambios(v) })
      } else {
        await crear.mutateAsync(aCambios(v))
      }
      avisar(accion ? 'Acción actualizada' : 'Acción creada')
      onCerrar()
    } catch (e) {
      if (esConflictoVersion(e)) setConflicto(true)
      else avisarError(e)
    }
  }

  async function recargar() {
    if (!accion) return
    const fresca = ok(await supabase.from('acciones').select(SELECT_DETALLE).eq('id', accion.id).single()) as unknown as AccionDetalle
    reset(aValores(fresca))
    setVersion(fresca.version)
    setConflicto(false)
    void qc.invalidateQueries({ queryKey: ['acciones'] })
  }

  async function sobrescribir() {
    if (!accion) return
    const { data } = await supabase.from('acciones').select('version').eq('id', accion.id).single()
    setConflicto(false)
    if (data) await handleSubmit((v) => guardar(v, data.version))()
  }

  function marcarRealizada() {
    setValue('estado', 'completada', { shouldDirty: true })
    if (!form.getValues('realizada_en')) setValue('realizada_en', hoyISO(), { shouldDirty: true })
    if (!form.getValues('fecha_ejecucion')) setValue('fecha_ejecucion', hoyISO(), { shouldDirty: true })
  }

  async function borrar() {
    if (!accion || !confirm('¿Eliminar esta acción? Un administrador puede restaurarla desde la base de datos.')) return
    try {
      await eliminar.mutateAsync(accion.id)
      avisar('Acción eliminada')
      onCerrar()
    } catch (e) {
      avisarError(e)
    }
  }

  const ocupado = crear.isPending || actualizar.isPending
  const puedeMarcar = accion && tipo === 'reunion' && !cat.buscar('estado_accion', estado)?.meta.completa &&
    opcionesEstado.some((o) => o.codigo === 'completada')

  return (
    <Modal
      abierto={abierta}
      onCerrar={onCerrar}
      ancho={680}
      titulo={accion ? (soloLectura ? 'Acción' : 'Editar acción') : 'Nueva acción'}
      pie={
        pestana === 'detalle' && !soloLectura ? (
          <>
            {accion && esAdmin && (
              <button type="button" className="btn btn-danger mr-auto" onClick={borrar}>
                Eliminar
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={onCerrar}>
              Cancelar
            </button>
            <button type="submit" form="form-accion" className="btn btn-primary" disabled={ocupado}>
              {ocupado ? 'Guardando…' : 'Guardar'}
            </button>
          </>
        ) : undefined
      }
    >
      {accion && (
        <div className="flex gap-2 mb-4" role="tablist">
          {(['detalle', 'actividad', 'historial'] as const).map((p) => (
            <button key={p} role="tab" aria-selected={pestana === p} className="chip" aria-pressed={pestana === p} onClick={() => setPestana(p)}>
              {{ detalle: 'Datos', actividad: 'Detalle de la actividad', historial: 'Historial de cambios' }[p]}
            </button>
          ))}
        </div>
      )}

      {/* Oculto en vez de desmontado: cambiar de pestaña no pierde lo escrito. */}
      {accion && (
        <div hidden={pestana !== 'actividad'}>
          <ActividadPanel key={accion.id} accion={accion} />
        </div>
      )}
      {pestana === 'historial' && accion && <Historial id={accion.id} />}
      {pestana === 'detalle' && (
        <form id="form-accion" onSubmit={handleSubmit((v) => guardar(v))} className="grid sm:grid-cols-2 gap-4">
          <fieldset disabled={soloLectura} className="contents">
            {conflicto && (
              <div role="alert" className="sm:col-span-2 p-3 rounded-lg text-sm flex flex-wrap items-center gap-2" style={{ background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                <span className="flex-1 min-w-48">Otra persona guardó cambios en esta acción mientras la editabas.</span>
                <button type="button" className="btn btn-sm btn-outline" onClick={recargar}>Ver sus cambios</button>
                <button type="button" className="btn btn-sm btn-outline" onClick={sobrescribir}>Guardar los míos</button>
              </div>
            )}

            <Campo etiqueta="Tema / acción *" error={formState.errors.tema?.message} className="sm:col-span-2">
              <input className="input" {...register('tema')} autoFocus />
            </Campo>

            <Campo etiqueta="Cliente *" error={formState.errors.cliente_id?.message}>
              <select
                className="input"
                {...register('cliente_id', {
                  onChange: () => {
                    setValue('objetivo_id', '')
                    setValue('pilar_id', '')
                  },
                })}
              >
                <option value="">Elegir…</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Responsable">
              <select className="input" {...register('responsable_id')}>
                <option value="">Sin responsable</option>
                {equipo.map((m) => (
                  <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
              </select>
            </Campo>

            <Campo etiqueta="Objetivo">
              <select className="input" {...register('objetivo_id', { onChange: () => setValue('pilar_id', '') })} disabled={!clienteId}>
                <option value="">Sin objetivo</option>
                {estructura.map((o) => (
                  <option key={o.id} value={o.id}>{o.titulo}</option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Pilar / frente">
              <select className="input" {...register('pilar_id')} disabled={!objetivoId}>
                <option value="">Sin pilar</option>
                {pilares.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </Campo>

            <Campo etiqueta="Tipo de actividad">
              <select className="input" {...register('tipo_actividad')}>
                {cat.porTipo('tipo_actividad').map((t) => (
                  <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Estado">
              <div className="flex gap-2">
                <select className="input" {...register('estado')}>
                  {opcionesEstado.map((e) => (
                    <option key={e.codigo} value={e.codigo}>{e.etiqueta}</option>
                  ))}
                </select>
                {puedeMarcar && (
                  <button type="button" className="btn btn-sm btn-outline" onClick={marcarRealizada} title="Marcar la reunión como realizada hoy">
                    ✓ Realizada
                  </button>
                )}
              </div>
            </Campo>

            <Campo etiqueta="Fecha de ejecución" error={formState.errors.fecha_ejecucion?.message}>
              <input className="input" type="date" {...register('fecha_ejecucion')} />
            </Campo>
            <Campo etiqueta="Fecha en que se realizó">
              <input className="input" type="date" {...register('realizada_en')} />
            </Campo>

            <Campo etiqueta="Actores / contraparte" className="sm:col-span-2">
              <input className="input" {...register('actores')} placeholder="Ministerio de Energía, gremio, medios…" />
            </Campo>
            <Campo etiqueta="Notas" className="sm:col-span-2">
              <textarea className="input min-h-24" {...register('notas')} />
            </Campo>
          </fieldset>
          {formState.errors.root && <p className="text-sm text-bad sm:col-span-2">{mensajeError(formState.errors.root)}</p>}
        </form>
      )}
    </Modal>
  )
}

function Historial({ id }: { id: string }) {
  const h = useHistorial('acciones', id)
  const equipo = useEquipo().data ?? []
  const clientes = useClientes().data ?? []
  const { etiqueta } = useCatalogos()
  const nombreUsuario = (uid: string | null) => equipo.find((m) => m.profile_id === uid)?.nombre ?? 'Sistema'
  const OCULTOS = ['objetivo_id', 'pilar_id', 'origen_id', 'created_by', 'updated_by']
  const NOMBRES: Record<string, string> = {
    responsable_id: 'responsable', cliente_id: 'cliente', fecha_ejecucion: 'fecha', tipo_actividad: 'tipo',
    realizada_en: 'realizada', deleted_at: 'eliminada',
  }
  const valor = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—'
    const s = String(v)
    if (k === 'responsable_id') return equipo.find((m) => m.id === s)?.nombre ?? s
    if (k === 'cliente_id') return clientes.find((c) => c.id === s)?.nombre ?? s
    if (k === 'estado') return etiqueta('estado_accion', s)
    if (k === 'tipo_actividad') return etiqueta('tipo_actividad', s)
    if (k === 'area') return etiqueta('area', s)
    return s
  }

  if (h.isLoading) return <p className="text-faint text-sm">Cargando historial…</p>
  if (!h.data?.length) return <p className="text-faint text-sm">Sin cambios registrados.</p>
  return (
    <ol className="flex flex-col gap-3">
      {h.data.map((e) => (
        <li key={e.id} className="border-l-2 border-line pl-3">
          <div className="text-xs text-faint">
            {new Date(e.creado_en).toLocaleString('es')} · {nombreUsuario(e.usuario_id)}
          </div>
          {e.operacion === 'insert' ? (
            <div className="text-sm">Creó la acción</div>
          ) : (
            <ul className="text-sm">
              {Object.entries(e.cambios ?? {})
                .filter(([k]) => !OCULTOS.includes(k))
                .map(([k, [antes, despues]]) => (
                  <li key={k}>
                    <span className="label-mono">{NOMBRES[k] ?? k}</span>: <s className="text-faint">{valor(k, antes)}</s> → {valor(k, despues)}
                  </li>
                ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  )
}
