import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const base = { tema: 't', tipo_actividad: 'reunion', estado: 'completada', realizada_en: '2026-10-28', fecha_ejecucion: '2026-10-01', actores: null, notas: null, responsable_id: null, responsable: null, detalle: null, acuerdos: [], tareas: [] }
const det = (equipo_ids: string[], contacto_ids: string[]) => ({ resumen: 'Revisamos el plan', equipo_ids, contacto_ids })
const filas = [
  { ...base, id: '1', detalle: det(['e1'], ['c1']), acuerdos: [{ id: 'x', tipo: 'compromiso_cliente', descripcion: 'Enviar cifras', contacto_id: 'c1', fecha_limite: null, estado: 'abierto' }], tareas: [{ id: 't1', tema: 'Preparar propuesta', estado: 'pendiente', responsable_id: 'e2', fecha_ejecucion: null }] },
  { ...base, id: '2', detalle: det(['e1', 'e2'], ['borrado']) },
  { ...base, id: '3', tipo_actividad: 'gestion', realizada_en: null, responsable_id: 'e9', responsable: { id: 'e9', nombre: 'Ana' }, actores: 'Ministerio' },
  { ...base, id: '4', responsable_id: 'e9', responsable: { id: 'e9', nombre: 'Ana' } },
]
vi.mock('../../hooks/datos', () => ({
  useCatalogos: () => ({ porTipo: () => [{ codigo: 'completada', meta: { completa: true } }], buscar: () => undefined, etiqueta: (_: string, c: string) => ({ reunion: 'Reunión', gestion: 'Gestión' })[c] ?? c }),
  useEquipo: () => ({ data: [{ id: 'e1', nombre: 'Juan' }, { id: 'e2', nombre: 'Ana' }] }),
}))
vi.mock('./api', () => ({ useContactos: () => ({ data: [{ id: 'c1', nombre: 'Jorge' }] }) }))
vi.mock('../monitoreo/api', () => ({ useRealizadas: () => ({ data: { filas, total: 4 } }) }))
vi.mock('../monitoreo/AccionForm', () => ({ AccionForm: () => null }))

const { HistorialActividades } = await import('./HistorialActividades')
afterEach(cleanup)

test('cuenta quién hizo qué, con quién y cuándo, con su detalle', () => {
  render(<HistorialActividades clienteId="cli" />)
  for (const t of ['Juan se reunió con Jorge', 'Juan y Ana se reunieron con una persona no disponible', 'Gestión de Ana con Ministerio', 'Reunión de Ana', '1 Oct 2026', 'Enviar cifras', 'Preparar propuesta'])
    expect(screen.getByText(t)).toBeTruthy()
  expect(screen.getAllByText('28 Oct 2026')).toHaveLength(3)
  expect(screen.queryByText(/Mostrar más/)).toBeNull()
})
