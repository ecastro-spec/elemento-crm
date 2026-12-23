import { z } from 'zod'
import type { Persona } from './actividad'

const textos = z.array(z.string()).catch([])
const pendientes = z
  .array(z.object({ descripcion: z.string(), responsable: z.string().catch(''), fecha_limite: z.string().catch('') }))
  .catch([])

/** Lo que envía el conector (supabase/functions/crm-mcp). Tolera campos ausentes o con otra forma. */
const esquema = z.object({
  resumen: z.string().catch(''),
  participantes_elemento: textos,
  participantes_cliente: textos,
  acuerdos: textos,
  compromisos_cliente: pendientes,
  tareas_elemento: pendientes,
})
export const leerContenido = (contenido: unknown) => esquema.safeParse(contenido).data ?? esquema.parse({})

const palabras = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * Id de la opción que corresponde a un nombre dicho en la reunión: 'jorge' → 'Jorge Pérez'.
 * Si no hay ninguna o hay más de una posible devuelve '' para que decida la persona.
 */
export function emparejar(nombre: string, opciones: Persona[]): string {
  const n = palabras(nombre)
  if (!n.length) return ''
  const exactas = opciones.filter((o) => palabras(o.nombre).join(' ') === n.join(' '))
  const posibles = exactas.length
    ? exactas
    : opciones.filter((o) => {
        const p = palabras(o.nombre)
        return p.length > 0 && (n.every((x) => p.includes(x)) || p.every((x) => n.includes(x)))
      })
  return posibles.length === 1 ? posibles[0].id : ''
}

export const emparejarTodos = (nombres: string[], opciones: Persona[]) => [
  ...new Set(nombres.map((n) => emparejar(n, opciones)).filter(Boolean)),
]
