import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { aFechaISO, convertirFilas, leerLibro, normalizar, sugerirMapeo } from './importExcel'
import type { Catalogo } from './tipos'

const cat = (tipo: Catalogo['tipo'], codigo: string, etiqueta: string, meta: Catalogo['meta'] = {}) =>
  ({ tipo, codigo, etiqueta, meta, activo: true }) as Catalogo

const CATALOGOS = [
  cat('estado_accion', 'pendiente', 'Pendiente'),
  cat('estado_accion', 'en_curso', 'En curso', { requiere_fecha: true }),
  cat('estado_accion', 'completada', 'Completada', { completa: true }),
  cat('tipo_actividad', 'reunion', 'Reunión'),
  cat('tipo_actividad', 'gestion', 'Gestión'),
  cat('area', 'ap', 'Asuntos Públicos'),
]

function libroDePrueba(): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Seguimiento clientes 2026'], // título que debe ignorarse
    [],
    ['Cliente', 'Pilar', 'Área', 'Acción', 'Responsable', 'Fecha', 'Estado', 'Tipo de actividad', 'Observaciones'],
    ['Endesa', 'Gobierno', 'Asuntos públicos', 'Reunión con ministerio', 'María', 46300, 'Realizado', 'Reunión', 'ok'],
    ['', '', '', '', '', '', '', '', ''],
    ['Endesa', 'Gobierno', '', 'Seguimiento ley', 'Carlos', '15/11/2026', 'En proceso', 'gestion', ''],
    ['', 'Prensa', '', 'Sin cliente', '', '31/02/2026', 'Raro', 'Llamada', ''],
  ])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Acciones')
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
}

describe('importación de Excel', () => {
  it('normaliza acentos y signos', () => {
    expect(normalizar('  Fecha de Ejecución: ')).toBe('fecha de ejecucion')
  })

  it('convierte fechas de Excel y texto latino', () => {
    expect(aFechaISO(46300)).toBe('2026-10-05')
    expect(aFechaISO('5/3/2026')).toBe('2026-03-05')
    expect(aFechaISO('2026-03-05')).toBe('2026-03-05')
    expect(aFechaISO('31/02/2026')).toBeNull()
    expect(aFechaISO('')).toBeUndefined()
  })

  it('detecta encabezado, sugiere mapeo y convierte filas', () => {
    const [hoja] = leerLibro(libroDePrueba())
    expect(hoja.encabezados[0]).toBe('Cliente')

    const mapeo = sugerirMapeo(hoja.encabezados)
    expect(mapeo).toMatchObject({
      cliente: 0, pilar: 1, area: 2, tema: 3, responsable: 4,
      fecha_ejecucion: 5, estado: 6, tipo_actividad: 7, notas: 8,
    })

    const filas = convertirFilas(hoja, mapeo, CATALOGOS)
    expect(filas).toHaveLength(3) // la fila vacía se omite
    expect(filas[0]).toMatchObject({
      numero: 4,
      errores: [],
      datos: { cliente: 'Endesa', area: 'ap', estado: 'completada', tipo_actividad: 'reunion', fecha_ejecucion: '2026-10-05' },
    })
    expect(filas[1].datos).toMatchObject({ estado: 'en_curso', fecha_ejecucion: '2026-11-15', tipo_actividad: 'gestion' })
    expect(filas[1].errores).toEqual([])
    expect(filas[2].numero).toBe(7)
    expect(filas[2].errores).toEqual([
      'Falta el cliente',
      'Fecha no reconocida: "31/02/2026"',
      'Estado desconocido: "Raro"',
      'Tipo de actividad desconocido: "Llamada"',
    ])
  })
})
