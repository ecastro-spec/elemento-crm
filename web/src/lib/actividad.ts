// Lectura de una actividad realizada: quién, con quién, cuándo y totales.
import type { Accion, AccionDetalle, ActividadDetalle, Acuerdo } from './tipos'

export type Persona = { id: string; nombre: string }
export type ActividadRealizada = AccionDetalle & {
  detalle: ActividadDetalle | null
  acuerdos: Acuerdo[]
  tareas: Accion[]
}

const lista = new Intl.ListFormat('es')

export const fechaReal = (a: Accion) => a.realizada_en ?? a.fecha_ejecucion

/** Ids del equipo que participaron; si no se registró nadie, el responsable. */
export function participantes(a: ActividadRealizada): string[] {
  if (a.detalle?.equipo_ids.length) return a.detalle.equipo_ids
  return a.responsable_id ? [a.responsable_id] : []
}

const nombres = (ids: string[], de: Persona[]) => ids.map((id) => de.find((x) => x.id === id)?.nombre ?? 'una persona no disponible')

/** "Juan se reunió con Jorge" */
export function fraseActividad(a: ActividadRealizada, equipo: Persona[], contactos: Persona[], tipo: string): string {
  const nuestros = nombres(participantes(a), a.responsable ? [...equipo, a.responsable] : equipo)
  const suyos = nombres(a.detalle?.contacto_ids ?? [], contactos)
  const contraparte = suyos.length ? lista.format(suyos) : a.actores
  const con = contraparte ? ` con ${contraparte}` : ''
  if (a.tipo_actividad === 'reunion' && nuestros.length && (con || nuestros.length > 1))
    return `${lista.format(nuestros)} ${nuestros.length > 1 ? 'se reunieron' : 'se reunió'}${con}`
  return `${tipo}${nuestros.length ? ` de ${lista.format(nuestros)}` : ''}${con}`
}

export interface Conteo {
  clave: string
  actividades: number
  tareas: number
}

/**
 * Totales del reporte. Las tareas nacidas de otra actividad se cuentan aparte
 * y lo cancelado no entra en los totales de acuerdos y tareas.
 */
export function resumirReporte(filas: ActividadRealizada[], completas: string[], canceladas: string[]) {
  const contar = (claves: (a: ActividadRealizada) => string[]): Conteo[] => {
    const m = new Map<string, Conteo>()
    for (const a of filas)
      for (const clave of claves(a)) {
        const c = m.get(clave) ?? { clave, actividades: 0, tareas: 0 }
        c[a.origen_id ? 'tareas' : 'actividades']++
        m.set(clave, c)
      }
    return [...m.values()].sort((a, b) => b.actividades - a.actividades || b.tareas - a.tareas)
  }
  const acuerdos = (tipo: Acuerdo['tipo']) => {
    const xs = filas.flatMap((a) => a.acuerdos).filter((x) => x.tipo === tipo && x.estado !== 'cancelado')
    return { total: xs.length, cumplidos: xs.filter((x) => x.estado === 'cumplido').length }
  }
  const generadas = filas.flatMap((a) => a.tareas).filter((t) => !canceladas.includes(t.estado))
  return {
    actividades: filas.filter((a) => !a.origen_id).length,
    tareasHechas: filas.filter((a) => a.origen_id).length,
    reuniones: filas.filter((a) => !a.origen_id && a.tipo_actividad === 'reunion').length,
    acuerdos: acuerdos('acuerdo'),
    compromisos: acuerdos('compromiso_cliente'),
    generadas: { total: generadas.length, cumplidas: generadas.filter((t) => completas.includes(t.estado)).length },
    porTipo: contar((a) => [a.tipo_actividad]),
    porCliente: contar((a) => [a.cliente_id]),
    porPersona: contar((a) => (participantes(a).length ? participantes(a) : [''])),
  }
}
