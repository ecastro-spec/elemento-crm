// Lectura y normalización del Excel de acciones para importarlo.
// El parser es puro (sin red) para poder probarlo; la importación real
// la hace la RPC transaccional importar_acciones.
import * as XLSX from 'xlsx'
import type { Catalogo } from './tipos'

export const CAMPOS_IMPORT = [
  { campo: 'cliente', etiqueta: 'Cliente', requerido: true, sinonimos: ['cliente', 'empresa', 'cuenta', 'organizacion'] },
  { campo: 'objetivo', etiqueta: 'Objetivo', sinonimos: ['objetivo', 'objetivo general', 'objetivos'] },
  { campo: 'pilar', etiqueta: 'Pilar / Frente', sinonimos: ['pilar', 'frente', 'eje', 'linea', 'linea de trabajo', 'pilares'] },
  { campo: 'area', etiqueta: 'Área', sinonimos: ['area', 'areas'] },
  { campo: 'tema', etiqueta: 'Tema / Acción', requerido: true, sinonimos: ['tema', 'accion', 'acciones', 'actividad', 'descripcion', 'asunto', 'tarea'] },
  { campo: 'actores', etiqueta: 'Actores', sinonimos: ['actores', 'actor', 'stakeholders', 'stakeholder', 'contraparte', 'con quien', 'participantes'] },
  { campo: 'responsable', etiqueta: 'Responsable', sinonimos: ['responsable', 'encargado', 'consultor', 'gestor', 'equipo'] },
  { campo: 'fecha_ejecucion', etiqueta: 'Fecha de ejecución', sinonimos: ['fecha de ejecucion', 'fecha ejecucion', 'fecha', 'fecha planificada', 'fecha programada'] },
  { campo: 'estado', etiqueta: 'Estado', sinonimos: ['estado', 'status', 'situacion'] },
  { campo: 'tipo_actividad', etiqueta: 'Tipo de actividad', sinonimos: ['tipo de actividad', 'tipo actividad', 'tipo', 'categoria', 'clasificacion'] },
  { campo: 'realizada_en', etiqueta: 'Fecha realizada', sinonimos: ['fecha realizada', 'fecha de realizacion', 'realizada', 'fecha real'] },
  { campo: 'notas', etiqueta: 'Notas', sinonimos: ['notas', 'nota', 'observaciones', 'observacion', 'comentarios', 'minuta'] },
] as const

export type CampoImport = (typeof CAMPOS_IMPORT)[number]['campo']
export type Mapeo = Partial<Record<CampoImport, number>> // campo → índice de columna
export type FilaImport = Partial<Record<CampoImport, string>>

export interface Hoja {
  nombre: string
  encabezados: string[]
  filas: unknown[][]
  /** Número de fila (1-based) del encabezado en el Excel. */
  filaEncabezado: number
}

export interface FilaConvertida {
  numero: number // fila en el Excel (1-based)
  datos: FilaImport
  errores: string[]
}

/** Quita acentos, signos y espacios extra; minúsculas. */
export function normalizar(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Lee todas las hojas. Toma como encabezado la primera fila con ≥3 celdas no vacías. */
export function leerLibro(datos: ArrayBuffer): Hoja[] {
  const libro = XLSX.read(datos, { type: 'array' })
  return libro.SheetNames.map((nombre) => {
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[nombre], { header: 1, raw: true, defval: '' })
    const idx = matriz.findIndex((f) => f.filter((c) => String(c).trim() !== '').length >= 3)
    if (idx < 0) return { nombre, encabezados: [], filas: [], filaEncabezado: 0 }
    return {
      nombre,
      encabezados: matriz[idx].map((c) => String(c).trim()),
      filas: matriz.slice(idx + 1),
      filaEncabezado: idx + 1,
    }
  })
}

/** Propone qué columna corresponde a cada campo según el nombre del encabezado. */
export function sugerirMapeo(encabezados: string[]): Mapeo {
  const norm = encabezados.map(normalizar)
  const usados = new Set<number>()
  const mapeo: Mapeo = {}
  // 1ª pasada: coincidencia exacta; 2ª: el encabezado contiene el sinónimo.
  for (const exacta of [true, false]) {
    for (const def of CAMPOS_IMPORT) {
      if (mapeo[def.campo] !== undefined) continue
      for (const sin of def.sinonimos) {
        const i = norm.findIndex((h, j) => !usados.has(j) && h !== '' && (exacta ? h === sin : h.includes(sin)))
        if (i >= 0) {
          mapeo[def.campo] = i
          usados.add(i)
          break
        }
      }
    }
  }
  return mapeo
}

/** Convierte una celda de fecha (serial de Excel, Date o texto) a YYYY-MM-DD. */
export function aFechaISO(v: unknown): string | null | undefined {
  if (v === '' || v === null || v === undefined) return undefined
  const pad = (n: number) => String(n).padStart(2, '0')
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v)
    return d && d.y > 1900 ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : null
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return valida(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/) // dd/mm/aaaa (formato latino)
  if (m) {
    const a = m[3].length === 2 ? 2000 + +m[3] : +m[3]
    return valida(a, +m[2], +m[1])
  }
  return null

  function valida(a: number, mes: number, d: number) {
    const f = new Date(a, mes - 1, d)
    return f.getFullYear() === a && f.getMonth() === mes - 1 && f.getDate() === d ? `${a}-${pad(mes)}-${pad(d)}` : null
  }
}

const SINONIMOS_ESTADO: Record<string, string> = {
  realizado: 'completada', realizada: 'completada', hecho: 'completada', completado: 'completada',
  finalizado: 'completada', finalizada: 'completada', terminado: 'completada', cumplido: 'completada', ok: 'completada',
  'en proceso': 'en_curso', 'en progreso': 'en_curso', 'en ejecucion': 'en_curso', 'en curso': 'en_curso',
  planificado: 'pendiente', planificada: 'pendiente', 'por hacer': 'pendiente', programado: 'pendiente', programada: 'pendiente',
  cancelado: 'cancelada', suspendido: 'cancelada', suspendida: 'cancelada', 'no realizado': 'cancelada',
}

/** Busca el código de catálogo por código, etiqueta o sinónimo. */
export function codigoCatalogo(valor: string, opciones: Catalogo[], sinonimos: Record<string, string> = {}): string | null {
  const n = normalizar(valor)
  if (!n) return null
  const directo = opciones.find((o) => normalizar(o.codigo) === n || normalizar(o.etiqueta) === n)
  if (directo) return directo.codigo
  const sin = sinonimos[n]
  return sin && opciones.some((o) => o.codigo === sin) ? sin : null
}

export function convertirFilas(hoja: Hoja, mapeo: Mapeo, catalogos: Catalogo[]): FilaConvertida[] {
  const estados = catalogos.filter((c) => c.tipo === 'estado_accion' && c.activo)
  const tipos = catalogos.filter((c) => c.tipo === 'tipo_actividad' && c.activo)
  const areas = catalogos.filter((c) => c.tipo === 'area' && c.activo)
  const offset = hoja.filaEncabezado + 1

  const out: FilaConvertida[] = []
  hoja.filas.forEach((fila, i) => {
    if (!fila.some((c) => String(c).trim() !== '')) return // fila vacía
    const celda = (campo: CampoImport) => (mapeo[campo] === undefined ? '' : fila[mapeo[campo]!])
    const texto = (campo: CampoImport) => String(celda(campo) ?? '').replace(/\s+/g, ' ').trim()
    const datos: FilaImport = {}
    const errores: string[] = []

    for (const c of ['cliente', 'objetivo', 'pilar', 'tema', 'actores', 'responsable', 'notas'] as const) {
      const v = texto(c)
      if (v) datos[c] = v
    }
    if (!datos.cliente) errores.push('Falta el cliente')
    if (!datos.tema) errores.push('Falta el tema / acción')

    for (const c of ['fecha_ejecucion', 'realizada_en'] as const) {
      const f = aFechaISO(celda(c))
      if (f === null) errores.push(`Fecha no reconocida: "${texto(c)}"`)
      else if (f) datos[c] = f
    }

    const estadoTxt = texto('estado')
    if (estadoTxt) {
      const cod = codigoCatalogo(estadoTxt, estados, SINONIMOS_ESTADO)
      if (cod) datos.estado = cod
      else errores.push(`Estado desconocido: "${estadoTxt}"`)
    }
    const tipoTxt = texto('tipo_actividad')
    if (tipoTxt) {
      const cod = codigoCatalogo(tipoTxt, tipos)
      if (cod) datos.tipo_actividad = cod
      else errores.push(`Tipo de actividad desconocido: "${tipoTxt}"`)
    }
    const areaTxt = texto('area')
    if (areaTxt) {
      const cod = codigoCatalogo(areaTxt, areas)
      if (cod) datos.area = cod
      else errores.push(`Área desconocida: "${areaTxt}"`)
    }

    const estadoCat = estados.find((e) => e.codigo === (datos.estado ?? 'pendiente'))
    if (estadoCat?.meta.requiere_fecha && !datos.fecha_ejecucion) {
      errores.push(`El estado "${estadoCat.etiqueta}" requiere fecha de ejecución`)
    }

    out.push({ numero: i + offset, datos, errores })
  })
  return out
}
