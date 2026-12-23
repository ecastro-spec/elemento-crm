import { useState } from 'react'
import { useContactos } from './api'
import { AccionForm } from '../monitoreo/AccionForm'
import { AcuerdoFila, TareaFila } from '../monitoreo/ActividadPanel'
import { useRealizadas, type ActividadRealizada } from '../monitoreo/api'
import { useCatalogos, useEquipo } from '../../hooks/datos'
import { Card, Cargando, ErrorCaja, Tag, Vacio } from '../../components/ui'
import { fecha } from '../../lib/format'

const POR_PAGINA = 50
const lista = new Intl.ListFormat('es')

/** Línea de tiempo de lo que ya se hizo con el cliente: "Juan se reunió con Jorge". */
export function HistorialActividades({ clienteId }: { clienteId: string }) {
  const cat = useCatalogos()
  const equipo = useEquipo()
  const contactos = useContactos(clienteId)
  const [limite, setLimite] = useState(POR_PAGINA)
  const [abierta, setAbierta] = useState<ActividadRealizada | null>(null)
  const completas = cat.porTipo('estado_accion', true).filter((e) => e.meta.completa).map((e) => e.codigo)
  const q = useRealizadas(clienteId, completas, limite)

  const error = q.error ?? equipo.error ?? contactos.error ?? cat.error
  if (error) return <ErrorCaja error={error} reintentar={() => [q, equipo, contactos].forEach((x) => void x.refetch())} />
  if (!q.data || !equipo.data || !contactos.data) return <Cargando />

  const nombres = (ids: string[] | undefined, de: { id: string; nombre: string }[]) =>
    (ids ?? []).map((id) => de.find((x) => x.id === id)?.nombre ?? 'una persona no disponible')

  function frase(a: ActividadRealizada) {
    const nuestros = nombres(a.detalle?.equipo_ids, equipo.data!)
    if (!nuestros.length && a.responsable) nuestros.push(a.responsable.nombre)
    const suyos = nombres(a.detalle?.contacto_ids, contactos.data!)
    const contraparte = suyos.length ? lista.format(suyos) : a.actores
    const con = contraparte ? ` con ${contraparte}` : ''
    if (a.tipo_actividad === 'reunion' && nuestros.length && (con || nuestros.length > 1))
      return `${lista.format(nuestros)} ${nuestros.length > 1 ? 'se reunieron' : 'se reunió'}${con}`
    return `${cat.etiqueta('tipo_actividad', a.tipo_actividad)}${nuestros.length ? ` de ${lista.format(nuestros)}` : ''}${con}`
  }

  const { filas, total } = q.data
  return (
    <Card titulo="Historial de actividades">
      {filas.length === 0 ? (
        <Vacio>Aún no hay actividades realizadas. Aparecen aquí cuando una acción se marca como completada.</Vacio>
      ) : (
        <ol className="flex flex-col gap-3">
          {filas.map((a) => (
            <li key={a.id}>
              <details className="border-l-2 border-line pl-4">
                <summary className="cursor-pointer py-1">
                  <span className="label-mono mr-2">{fecha(a.realizada_en ?? a.fecha_ejecucion)}</span>
                  <span className="font-semibold mr-2">{frase(a)}</span>
                  <Tag color={cat.buscar('tipo_actividad', a.tipo_actividad)?.color}>{cat.etiqueta('tipo_actividad', a.tipo_actividad)}</Tag>
                  <span className="block text-sm text-dim">{a.tema}</span>
                </summary>
                <div className="flex flex-col gap-4 py-3">
                  <section>
                    <h3 className="label-mono mb-1">Qué se hizo</h3>
                    <p className="text-sm whitespace-pre-line">{a.detalle?.resumen ?? a.notas ?? 'Sin detalle registrado.'}</p>
                  </section>
                  {a.acuerdos.length > 0 && (
                    <section>
                      <h3 className="label-mono mb-1">Acuerdos y compromisos del cliente</h3>
                      <ul className="flex flex-col gap-2">
                        {a.acuerdos.map((x) => <AcuerdoFila key={x.id} acuerdo={x} contactos={contactos.data} />)}
                      </ul>
                    </section>
                  )}
                  {a.tareas.length > 0 && (
                    <section>
                      <h3 className="label-mono mb-1">Tareas de Elemento</h3>
                      <ul className="flex flex-col gap-2">
                        {a.tareas.map((t) => (
                          <TareaFila key={t.id} tarea={t} responsable={equipo.data.find((m) => m.id === t.responsable_id)?.nombre} />
                        ))}
                      </ul>
                    </section>
                  )}
                  <button type="button" className="btn btn-sm btn-outline self-start" onClick={() => setAbierta(a)}>Abrir actividad</button>
                </div>
              </details>
            </li>
          ))}
        </ol>
      )}
      {total > filas.length && (
        <button type="button" className="btn btn-outline mt-4" disabled={q.isFetching} onClick={() => setLimite((n) => n + POR_PAGINA)}>
          Mostrar más ({filas.length} de {total})
        </button>
      )}
      <AccionForm abierta={!!abierta} accion={abierta} onCerrar={() => setAbierta(null)} />
    </Card>
  )
}
