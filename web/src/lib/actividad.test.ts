import { expect, test } from 'vitest'
import { resumirReporte, type ActividadRealizada } from './actividad'

const fila = (x: object) => ({ tipo_actividad: 'gestion', cliente_id: 'c1', responsable_id: null, origen_id: null, detalle: null, acuerdos: [], tareas: [], ...x }) as unknown as ActividadRealizada

test('separa tareas de actividades, excluye cancelados y cuenta a cada participante', () => {
  const r = resumirReporte(
    [
      fila({
        tipo_actividad: 'reunion', responsable_id: 'ana', detalle: { equipo_ids: ['juan', 'eva'], contacto_ids: [] },
        acuerdos: [
          { tipo: 'acuerdo', estado: 'cumplido' }, { tipo: 'acuerdo', estado: 'abierto' }, { tipo: 'acuerdo', estado: 'cancelado' },
          { tipo: 'compromiso_cliente', estado: 'abierto' },
        ],
        tareas: [{ estado: 'completada' }, { estado: 'pendiente' }, { estado: 'cancelada' }],
      }),
      fila({ responsable_id: 'juan', origen_id: 'x' }),
      fila({ cliente_id: 'c2' }),
    ],
    ['completada'],
    ['cancelada'],
  )
  expect(r).toMatchObject({
    actividades: 2, tareasHechas: 1, reuniones: 1,
    acuerdos: { total: 2, cumplidos: 1 }, compromisos: { total: 1, cumplidos: 0 }, generadas: { total: 2, cumplidas: 1 },
  })
  expect(r.porTipo).toEqual([{ clave: 'gestion', actividades: 1, tareas: 1 }, { clave: 'reunion', actividades: 1, tareas: 0 }])
  expect(r.porPersona).toEqual([
    { clave: 'juan', actividades: 1, tareas: 1 }, { clave: 'eva', actividades: 1, tareas: 0 }, { clave: '', actividades: 1, tareas: 0 },
  ])
})
