import { useState } from 'react'
import { useContactos } from './api'
import { AccionForm } from '../monitoreo/AccionForm'
import { DetalleActividad } from '../monitoreo/DetalleActividad'
import { useRealizadas } from '../monitoreo/api'
import { useCatalogos, useEquipo } from '../../hooks/datos'
import { Card, Cargando, ErrorCaja, Tag, Vacio } from '../../components/ui'
import { fechaReal, fraseActividad, type ActividadRealizada } from '../../lib/actividad'
import { fecha } from '../../lib/format'

const POR_PAGINA = 50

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
                  <span className="label-mono mr-2">{fecha(fechaReal(a))}</span>
                  <span className="font-semibold mr-2">{fraseActividad(a, equipo.data, contactos.data, cat.etiqueta('tipo_actividad', a.tipo_actividad))}</span>
                  <Tag color={cat.buscar('tipo_actividad', a.tipo_actividad)?.color}>{cat.etiqueta('tipo_actividad', a.tipo_actividad)}</Tag>
                  <span className="block text-sm text-dim">{a.tema}</span>
                </summary>
                <div className="flex flex-col gap-4 py-3">
                  <DetalleActividad actividad={a} equipo={equipo.data} contactos={contactos.data} />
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
