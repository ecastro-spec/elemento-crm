// Utilidades de formato compartidas (una sola definición para toda la app).

export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export const MESES_LARGOS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

/** '2026-03-05' → '5 Mar 2026'. Interpreta la fecha sin zona horaria. */
export function fecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!a || !m || !d) return '—'
  return `${d} ${MESES[m - 1]} ${a}`
}

/** '2026-03' → 'Mar 2026' */
export function mes(clave: string): string {
  const [a, m] = clave.split('-').map(Number)
  return a && m ? `${MESES[m - 1]} ${a}` : clave
}

/** 'María Andrade' → 'MA' */
export function iniciales(nombre: string | null | undefined): string {
  if (!nombre) return '?'
  const partes = nombre.trim().split(/\s+/)
  return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** Fecha local (hoy + dias) en formato ISO (YYYY-MM-DD). */
export function hoyISO(dias = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function porcentaje(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)}%`
}

const PALETA_AVATAR = ['#116dff', '#1a7a49', '#d4600a', '#2a56b0', '#c0392b', '#7b4fd6', '#0f8b8d']

/** Color estable a partir de un texto (para avatares). */
export function colorDe(texto: string): string {
  let h = 0
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETA_AVATAR[h % PALETA_AVATAR.length]
}
