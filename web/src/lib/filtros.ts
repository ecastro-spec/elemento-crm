// Filtros del módulo Monitoreo ↔ parámetros de URL (para que sean compartibles)
// ↔ JSON que recibe la RPC acciones_filtradas / kpis_monitoreo.

export interface Filtros {
  clientes: string[]
  estados: string[]
  area: string
  responsable: string
  tipo: string
  mes: string // YYYY-MM
  desde: string // YYYY-MM-DD
  hasta: string
  q: string
  vencidas: boolean
}

export const FILTROS_VACIOS: Filtros = {
  clientes: [],
  estados: [],
  area: '',
  responsable: '',
  tipo: '',
  mes: '',
  desde: '',
  hasta: '',
  q: '',
  vencidas: false,
}

const LISTAS = { clientes: 'cliente', estados: 'estado' } as const
const TEXTOS = {
  area: 'area',
  responsable: 'responsable',
  tipo: 'tipo',
  mes: 'mes',
  desde: 'desde',
  hasta: 'hasta',
  q: 'q',
} as const

/** Todos los parámetros de URL que pertenecen a los filtros. */
export const PARAMS_FILTRO = [...Object.values(LISTAS), ...Object.values(TEXTOS), 'vencidas']

export function filtrosDesdeURL(params: URLSearchParams): Filtros {
  const f: Filtros = { ...FILTROS_VACIOS, clientes: [], estados: [] }
  for (const [campo, param] of Object.entries(LISTAS) as [keyof typeof LISTAS, string][]) {
    f[campo] = (params.get(param) ?? '').split(',').filter(Boolean)
  }
  for (const [campo, param] of Object.entries(TEXTOS) as [keyof typeof TEXTOS, string][]) {
    f[campo] = params.get(param) ?? ''
  }
  f.vencidas = params.get('vencidas') === '1'
  return f
}

/** Escribe los filtros en una copia de params, conservando los demás parámetros. */
export function filtrosAURL(f: Filtros, base?: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(base)
  for (const k of PARAMS_FILTRO) p.delete(k)
  for (const [campo, param] of Object.entries(LISTAS) as [keyof typeof LISTAS, string][]) {
    if (f[campo].length) p.set(param, f[campo].join(','))
  }
  for (const [campo, param] of Object.entries(TEXTOS) as [keyof typeof TEXTOS, string][]) {
    const v = f[campo].trim()
    if (v) p.set(param, v)
  }
  if (f.vencidas) p.set('vencidas', '1')
  return p
}

/** JSON compacto para las RPC (omite filtros vacíos). */
export function filtrosRPC(f: Filtros): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (f.clientes.length) out.clientes = f.clientes
  if (f.estados.length) out.estados = f.estados
  for (const k of Object.keys(TEXTOS) as (keyof typeof TEXTOS)[]) {
    const v = f[k].trim()
    if (v) out[k] = v
  }
  if (f.vencidas) out.vencidas = true
  return out
}

export function cuantosFiltros(f: Filtros): number {
  return Object.keys(filtrosRPC(f)).length
}
