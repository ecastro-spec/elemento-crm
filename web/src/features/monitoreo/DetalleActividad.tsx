import { AcuerdoFila, TareaFila } from './ActividadPanel'
import type { ActividadRealizada, Persona } from '../../lib/actividad'

/** Qué se hizo, acuerdos y tareas de una actividad (solo lectura). */
export function DetalleActividad({ actividad: a, equipo, contactos }: { actividad: ActividadRealizada; equipo: Persona[]; contactos: Persona[] }) {
  return (
    <>
      <section>
        <h3 className="label-mono mb-1">Qué se hizo</h3>
        <p className="text-sm whitespace-pre-line">{a.detalle?.resumen ?? a.notas ?? 'Sin detalle registrado.'}</p>
      </section>
      {a.acuerdos.length > 0 && (
        <section>
          <h3 className="label-mono mb-1">Acuerdos y compromisos del cliente</h3>
          <ul className="flex flex-col gap-2">
            {a.acuerdos.map((x) => <AcuerdoFila key={x.id} acuerdo={x} contactos={contactos} />)}
          </ul>
        </section>
      )}
      {a.tareas.length > 0 && (
        <section>
          <h3 className="label-mono mb-1">Tareas de Elemento</h3>
          <ul className="flex flex-col gap-2">
            {a.tareas.map((t) => (
              <TareaFila key={t.id} tarea={t} responsable={equipo.find((m) => m.id === t.responsable_id)?.nombre} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
