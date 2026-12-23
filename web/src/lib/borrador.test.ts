import { expect, test } from 'vitest'
import { emparejar, emparejarTodos, leerContenido } from './borrador'

const p = [
  { id: '1', nombre: 'Jorge Pérez' },
  { id: '2', nombre: 'Ana Ruiz' },
  { id: '3', nombre: 'Ana Mora' },
  { id: '4', nombre: 'Ana' },
]

test('empareja nombres sin adivinar cuando hay más de una opción', () => {
  expect(emparejar('jorge', p)).toBe('1')
  expect(emparejar('JORGE PEREZ', p)).toBe('1')
  expect(emparejar('Ing. Jorge Pérez', p)).toBe('1')
  expect(emparejar('Ana', p)).toBe('4') // el nombre exacto gana
  expect(emparejar('Ana', p.slice(0, 3))).toBe('')
  expect(emparejar('Jo', p)).toBe('') // no por fragmentos
  expect(emparejar('', p)).toBe('')
  expect(emparejarTodos(['Jorge', 'Jorge Pérez', 'Luis'], p)).toEqual(['1'])
})

test('un contenido incompleto o mal formado no rompe la pantalla', () => {
  const vacio = { resumen: '', participantes_elemento: [], participantes_cliente: [], acuerdos: [], compromisos_cliente: [], tareas_elemento: [] }
  for (const c of [null, [], 'x', { resumen: 3, acuerdos: 'x', tareas_elemento: [{}] }]) expect(leerContenido(c)).toEqual(vacio)
  expect(leerContenido({ tareas_elemento: [{ descripcion: 'Informe' }] }).tareas_elemento).toEqual([{ descripcion: 'Informe', responsable: '', fecha_limite: '' }])
})
