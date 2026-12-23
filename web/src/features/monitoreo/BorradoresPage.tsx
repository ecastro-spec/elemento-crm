import { useEffect, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFieldArray, useForm } from 'react-hook-form'
import { Campo, Card, Cargando, Encabezado, ErrorCaja, Vacio } from '../../components/ui'
import { useToast } from '../../components/Toast'
import { useCatalogos, useClientes, useEquipo } from '../../hooks/datos'
import { useContactos, useEstructura, useGuardar } from '../clientes/api'
import { Participantes, TIPOS } from './ActividadPanel'
import { useBorradores, useResolverBorrador, useReunionesPlanificadas } from './api'
import { emparejar, emparejarTodos, leerContenido } from '../../lib/borrador'
import { fecha, hoyISO } from '../../lib/format'
import type { Acuerdo, Borrador, Cliente, Miembro } from '../../lib/tipos'

/** Reuniones que envió Claude: se revisan aquí antes de crear nada en el CRM. */
export function BorradoresPage() {
  const { id } = useParams()
  const q = useBorradores()
  const clientes = useClientes()
  const equipo = useEquipo()
  const error = q.error ?? clientes.error ?? equipo.error

  if (error) return <ErrorCaja error={error} reintentar={() => [q, clientes, equipo].forEach((x) => void x.refetch())} />
  // El formulario toma sus valores iniciales una sola vez: espera a tener las listas.
  if (!q.data || !clientes.data || !equipo.data) return <Cargando />

  const autor = (b: Borrador) => equipo.data.find((m) => m.profile_id === b.created_by)
  const elegido = q.data.find((b) => b.id === id)
  if (elegido) return <Revisar key={elegido.id} borrador={elegido} clientes={clientes.data} equipo={equipo.data} autor={autor(elegido)} />

  return (
    <>
      <Encabezado titulo="Reuniones por aprobar" sub="Borradores enviados por Claude. Nada se registra hasta que los apruebes." />
      {id && <p role="status" className="text-sm mb-4">Ese borrador ya fue revisado o no está disponible para ti.</p>}
      <Card sinPadding>
        {q.data.length ? (
          <ul className="divide-y divide-line">
            {q.data.map((b) => (
              <li key={b.id}>
                <Link to={`/borradores/${b.id}`} className="block px-5 py-4 hover:underline">
                  <div className="font-medium">{b.titulo}</div>
                  <div className="text-xs text-faint">
                    {[fecha(b.fecha), b.cliente, `enviado por ${autor(b)?.nombre ?? 'alguien fuera del equipo'}`].join(' · ')}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Vacio>No hay reuniones por aprobar.</Vacio>
        )}
      </Card>
    </>
  )
}

interface Valores {
  cliente_id: string
  /** Reunión ya planificada; vacío = crear una nueva. */
  accion_id: string
  titulo: string
  fecha: string
  responsable_id: string
  pilar_id: string
  resumen: string
  equipo_ids: string[]
  contacto_ids: string[]
  /** `indicado`: el nombre que dijo Claude, para mostrarlo si no se reconoce. */
  acuerdos: { tipo: Acuerdo['tipo']; descripcion: string; contacto_id: string; fecha_limite: string; indicado: string }[]
  tareas: { descripcion: string; responsable_id: string; fecha: string; indicado: string }[]
}

const conTexto = { validate: (v: string) => !!v.trim() || 'Escribe una descripción o quita la fila' }

function Revisar({ borrador, clientes, equipo, autor }: { borrador: Borrador; clientes: Cliente[]; equipo: Miembro[]; autor?: Miembro }) {
  const navigate = useNavigate()
  const { avisar, avisarError } = useToast()
  const cat = useCatalogos()
  const { aprobar, descartar } = useResolverBorrador()
  const dicho = leerContenido(borrador.contenido)

  const { register, control, handleSubmit, watch, setValue, getValues, formState } = useForm<Valores>({
    defaultValues: {
      cliente_id: emparejar(borrador.cliente, clientes),
      accion_id: '',
      titulo: borrador.titulo,
      fecha: borrador.fecha,
      responsable_id: autor?.id ?? '',
      pilar_id: '',
      resumen: dicho.resumen,
      equipo_ids: emparejarTodos(dicho.participantes_elemento, equipo),
      contacto_ids: [],
      acuerdos: [
        ...dicho.acuerdos.map((descripcion) => ({ tipo: 'acuerdo' as const, descripcion, contacto_id: '', fecha_limite: '', indicado: '' })),
        ...dicho.compromisos_cliente.map((c) => ({
          tipo: 'compromiso_cliente' as const, descripcion: c.descripcion, contacto_id: '', fecha_limite: c.fecha_limite, indicado: c.responsable,
        })),
      ],
      tareas: dicho.tareas_elemento.map((t) => ({
        descripcion: t.descripcion, responsable_id: emparejar(t.responsable, equipo), fecha: t.fecha_limite, indicado: t.responsable,
      })),
    },
  })
  const acuerdos = useFieldArray({ control, name: 'acuerdos' })
  const tareas = useFieldArray({ control, name: 'tareas' })
  const v = watch()
  const { errors } = formState

  const contactos = useContactos(v.cliente_id || undefined)
  const estructura = useEstructura(v.cliente_id || undefined).data ?? []
  const abiertos = cat.porTipo('estado_accion').filter((e) => !e.meta.completa && !e.meta.cancelada).map((e) => e.codigo)
  const planificadas = useReunionesPlanificadas(v.cliente_id, abiertos).data ?? []
  const nuevoContacto = useGuardar('contactos', [['contactos', v.cliente_id]])

  // Los contactos dependen del cliente elegido: al cambiarlo se vuelven a reconocer todos;
  // si solo se agregó un contacto, se completan los que faltaban.
  const reconocido = useRef('')
  useEffect(() => {
    const lista = contactos.data
    if (!lista) return
    const cambio = reconocido.current !== v.cliente_id
    reconocido.current = v.cliente_id
    if (cambio) setValue('contacto_ids', emparejarTodos(dicho.participantes_cliente, lista))
    getValues('acuerdos').forEach((a, i) => {
      if (cambio || !a.contacto_id) setValue(`acuerdos.${i}.contacto_id`, emparejar(a.indicado, lista))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactos.data, v.cliente_id])

  const sinContacto = contactos.data ? dicho.participantes_cliente.filter((n) => !emparejar(n, contactos.data)) : []
  const sinEquipo = dicho.participantes_elemento.filter((n) => !emparejar(n, equipo))

  async function agregarContacto(nombre: string) {
    try {
      const c = (await nuevoContacto.mutateAsync({ datos: { cliente_id: v.cliente_id, nombre } })) as { id: string }
      setValue('contacto_ids', [...new Set([...getValues('contacto_ids'), c.id])])
    } catch (e) {
      avisarError(e)
    }
  }

  async function enviar(d: Valores) {
    try {
      await aprobar.mutateAsync({
        id: borrador.id,
        datos: {
          cliente_id: d.cliente_id,
          accion_id: d.accion_id || null,
          titulo: d.titulo.trim(),
          fecha: d.fecha,
          responsable_id: d.responsable_id || null,
          pilar_id: d.pilar_id || null,
          actores: sinContacto.join(', ') || null,
          resumen: d.resumen.trim() || null,
          equipo_ids: d.equipo_ids,
          contacto_ids: d.contacto_ids,
          acuerdos: d.acuerdos.map((a) => ({
            tipo: a.tipo, descripcion: a.descripcion.trim(), contacto_id: a.contacto_id || null, fecha_limite: a.fecha_limite || null,
          })),
          tareas: d.tareas.map((t) => ({ descripcion: t.descripcion.trim(), responsable_id: t.responsable_id || null, fecha: t.fecha || null })),
        },
      })
      avisar('Reunión registrada en el CRM')
      navigate(`/clientes/${d.cliente_id}?tab=actividad`)
    } catch (e) {
      avisarError(e)
    }
  }

  async function borrar() {
    if (!confirm('¿Descartar este borrador? No se registrará nada en el CRM.')) return
    try {
      await descartar.mutateAsync(borrador.id)
      avisar('Borrador descartado')
      navigate('/borradores')
    } catch (e) {
      avisarError(e)
    }
  }

  const ocupado = aprobar.isPending || descartar.isPending
  return (
    <form onSubmit={handleSubmit(enviar)} className="max-w-3xl flex flex-col gap-5">
      <Encabezado
        titulo="Revisar reunión"
        sub={`Enviado por ${autor?.nombre ?? 'alguien fuera del equipo'}. Lo escribió Claude: corrige lo que haga falta antes de aprobar.`}
        acciones={<Link className="btn btn-outline" to="/borradores">← Volver</Link>}
      />

      <Card titulo="Reunión">
        <div className="grid sm:grid-cols-2 gap-4">
          <Campo etiqueta="Cliente *" error={errors.cliente_id?.message}>
            <select
              className="input"
              {...register('cliente_id', {
                required: 'Elige un cliente',
                onChange: () => {
                  setValue('accion_id', '')
                  setValue('pilar_id', '')
                },
              })}
            >
              <option value="">Elegir…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            {!v.cliente_id && <span className="text-xs text-faint">Claude indicó «{borrador.cliente}». Si no está en la lista, créalo primero en Clientes.</span>}
          </Campo>
          <Campo etiqueta="Fecha de la reunión *" error={errors.fecha?.message}>
            <input
              className="input"
              type="date"
              {...register('fecha', { required: 'Indica la fecha', validate: (f) => f <= hoyISO() || 'La fecha no puede ser futura' })}
            />
          </Campo>
          {planificadas.length > 0 && (
            <Campo etiqueta="¿Ya estaba planificada en el CRM?" className="sm:col-span-2">
              <select className="input" {...register('accion_id')}>
                <option value="">No, registrar como reunión nueva</option>
                {planificadas.map((a) => (
                  <option key={a.id} value={a.id}>Sí: {a.tema}{a.fecha_ejecucion && ` (${fecha(a.fecha_ejecucion)})`}</option>
                ))}
              </select>
            </Campo>
          )}
          {!v.accion_id && (
            <>
              <Campo etiqueta="Tema *" error={errors.titulo?.message} className="sm:col-span-2">
                <input className="input" {...register('titulo', { validate: (t) => !!t.trim() || 'Escribe el tema' })} />
              </Campo>
              <Campo etiqueta="Responsable">
                <select className="input" {...register('responsable_id')}>
                  <option value="">Sin responsable</option>
                  {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Pilar / frente">
                <select className="input" {...register('pilar_id')} disabled={!v.cliente_id}>
                  <option value="">Sin pilar</option>
                  {estructura.map((o) => (
                    <optgroup key={o.id} label={o.titulo}>
                      {o.pilares.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    </optgroup>
                  ))}
                </select>
              </Campo>
            </>
          )}
          <Campo etiqueta="Qué se hizo" className="sm:col-span-2">
            <textarea className="input min-h-32" {...register('resumen')} />
          </Campo>
        </div>
      </Card>

      <Card titulo="Participantes">
        <div className="flex flex-col gap-4">
          <Participantes titulo="De Elemento" opciones={equipo} elegidos={v.equipo_ids} onCambio={(ids) => setValue('equipo_ids', ids)} vacio="No hay miembros en el equipo." />
          {sinEquipo.length > 0 && <p className="text-xs text-faint">Claude también mencionó, sin reconocer en el equipo: {sinEquipo.join(', ')}.</p>}
          {contactos.error ? (
            <ErrorCaja error={contactos.error} reintentar={() => contactos.refetch()} />
          ) : v.cliente_id ? (
            <Participantes titulo="Del cliente" opciones={contactos.data ?? []} elegidos={v.contacto_ids} onCambio={(ids) => setValue('contacto_ids', ids)} vacio="Este cliente no tiene contactos." />
          ) : (
            <p className="text-sm text-faint">Elige el cliente para ver sus contactos.</p>
          )}
          {sinContacto.length > 0 && (
            <div className="text-sm flex flex-wrap items-center gap-2">
              <span className="text-faint">No están en sus contactos:</span>
              {sinContacto.map((n) => (
                <button key={n} type="button" className="btn btn-sm btn-outline" disabled={nuevoContacto.isPending} onClick={() => agregarContacto(n)}>
                  + Agregar a {n}
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card
        titulo="Acuerdos y compromisos del cliente"
        acciones={
          <button type="button" className="btn btn-sm btn-outline" onClick={() => acuerdos.append({ tipo: 'acuerdo', descripcion: '', contacto_id: '', fecha_limite: '', indicado: '' })}>
            + Acuerdo
          </button>
        }
      >
        {!acuerdos.fields.length && <p className="text-sm text-faint">Sin acuerdos.</p>}
        <ul className="flex flex-col gap-3">
          {acuerdos.fields.map((f, i) => (
            <li key={f.id} className="grid sm:grid-cols-3 gap-3 p-3 rounded-lg border border-line">
              <Campo etiqueta="Descripción *" className="sm:col-span-3" error={errors.acuerdos?.[i]?.descripcion?.message}>
                <textarea className="input" rows={2} {...register(`acuerdos.${i}.descripcion`, conTexto)} />
              </Campo>
              <Campo etiqueta="Tipo">
                <select className="input" {...register(`acuerdos.${i}.tipo`)}>
                  {Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Quién lo asume (cliente)">
                <select className="input" {...register(`acuerdos.${i}.contacto_id`)}>
                  <option value="">—</option>
                  {contactos.data?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
                {f.indicado && !v.acuerdos[i]?.contacto_id && <span className="text-xs text-faint">Claude indicó: {f.indicado}</span>}
              </Campo>
              <Campo etiqueta="Fecha límite">
                <input className="input" type="date" {...register(`acuerdos.${i}.fecha_limite`)} />
              </Campo>
              <button type="button" className="btn btn-sm btn-outline justify-self-start" onClick={() => acuerdos.remove(i)}>Quitar</button>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        titulo="Tareas de Elemento"
        acciones={
          <button type="button" className="btn btn-sm btn-outline" onClick={() => tareas.append({ descripcion: '', responsable_id: '', fecha: '', indicado: '' })}>
            + Tarea
          </button>
        }
      >
        {!tareas.fields.length && <p className="text-sm text-faint">Sin tareas.</p>}
        <ul className="flex flex-col gap-3">
          {tareas.fields.map((f, i) => (
            <li key={f.id} className="grid sm:grid-cols-2 gap-3 p-3 rounded-lg border border-line">
              <Campo etiqueta="Tarea *" className="sm:col-span-2" error={errors.tareas?.[i]?.descripcion?.message}>
                <textarea className="input" rows={2} {...register(`tareas.${i}.descripcion`, conTexto)} />
              </Campo>
              <Campo etiqueta="Responsable">
                <select className="input" {...register(`tareas.${i}.responsable_id`)}>
                  <option value="">Sin responsable</option>
                  {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
                {f.indicado && !v.tareas[i]?.responsable_id && <span className="text-xs text-faint">Claude indicó: {f.indicado}</span>}
              </Campo>
              <Campo etiqueta="Fecha">
                <input className="input" type="date" {...register(`tareas.${i}.fecha`)} />
              </Campo>
              <button type="button" className="btn btn-sm btn-outline justify-self-start" onClick={() => tareas.remove(i)}>Quitar</button>
            </li>
          ))}
        </ul>
      </Card>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-danger mr-auto" disabled={ocupado} onClick={borrar}>Descartar</button>
        {/* Sin los contactos del cliente elegido aún quedarían marcados los del anterior. */}
        <button type="submit" className="btn btn-primary" disabled={ocupado || (!!v.cliente_id && !contactos.data)}>
          {aprobar.isPending ? 'Registrando…' : 'Aprobar y registrar'}
        </button>
      </div>
    </form>
  )
}
