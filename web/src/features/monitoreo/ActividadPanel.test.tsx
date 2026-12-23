import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AccionDetalle } from '../../lib/tipos'

const guardar = vi.fn()
const crear = vi.fn()
const fila = (version: number, resumen: string) => ({ id: 'd1', accion_id: 'a1', resumen, equipo_ids: ['e1'], contacto_ids: ['borrado'], version })

vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ puedeEditar: true }) }))
vi.mock('../../components/Toast', () => ({ useToast: () => ({ avisar: vi.fn(), avisarError: vi.fn() }) }))
vi.mock('../../hooks/datos', () => ({
  useCatalogos: () => ({ buscar: () => undefined, etiqueta: (_: string, c: string) => c }),
  useEquipo: () => ({ data: [{ id: 'e1', nombre: 'Juan' }] }),
}))
vi.mock('../clientes/api', () => ({
  useContactos: () => ({ data: [{ id: 'c1', nombre: 'Jorge' }] }),
  useGuardar: () => ({ mutateAsync: guardar, isPending: false }),
}))
vi.mock('./api', () => ({
  useActividad: () => ({
    data: { detalle: fila(1, 'original'), acuerdos: [] },
    isFetchedAfterMount: true,
    refetch: async () => ({ data: { detalle: fila(2, 'de otra persona'), acuerdos: [] } }),
  }),
  useTareas: () => ({ data: [] }),
  useMutacionesAcciones: () => ({ crear: { mutateAsync: crear, isPending: false } }),
}))

const { ActividadPanel } = await import('./ActividadPanel')
const accion = { id: 'a1', cliente_id: 'cli', objetivo_id: 'o', pilar_id: 'p', area: 'ap' } as AccionDetalle
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

test('en conflicto avisa y "Guardar los míos" reenvía sobre la versión nueva', async () => {
  guardar.mockRejectedValueOnce({ code: 'PT409' }).mockResolvedValueOnce(fila(3, 'lo mío'))
  render(<ActividadPanel accion={accion} />)
  fireEvent.change(screen.getByLabelText('Qué se hizo'), { target: { value: 'lo mío' } })
  fireEvent.click(screen.getByLabelText('Jorge'))
  fireEvent.click(screen.getByLabelText('No disponible')) // contacto eliminado: se puede quitar
  fireEvent.click(screen.getByText('Guardar detalle'))
  fireEvent.click(await screen.findByText('Guardar los míos'))
  await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2))
  expect(guardar.mock.calls.map(([c]) => c.version)).toEqual([1, 2])
  expect(guardar.mock.calls[1][0].datos).toEqual({ accion_id: 'a1', resumen: 'lo mío', equipo_ids: ['e1'], contacto_ids: ['c1'] })
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})

test('una tarea nueva hereda la ubicación de la actividad y apunta a ella', async () => {
  crear.mockResolvedValueOnce({})
  render(<ActividadPanel accion={accion} />)
  fireEvent.click(screen.getByText('+ Tarea'))
  fireEvent.change(screen.getByLabelText('Tarea *'), { target: { value: 'Enviar propuesta' } })
  fireEvent.click(screen.getByText('Crear tarea'))
  await waitFor(() =>
    expect(crear).toHaveBeenCalledWith({
      cliente_id: 'cli', objetivo_id: 'o', pilar_id: 'p', area: 'ap', origen_id: 'a1',
      tema: 'Enviar propuesta', responsable_id: null, fecha_ejecucion: null,
    }),
  )
})
