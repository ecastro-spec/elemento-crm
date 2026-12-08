import { describe, expect, it } from 'vitest'
import { FILTROS_VACIOS, cuantosFiltros, filtrosAURL, filtrosDesdeURL, filtrosRPC } from './filtros'

describe('filtros ↔ URL', () => {
  it('ida y vuelta conserva los valores', () => {
    const f = {
      ...FILTROS_VACIOS,
      clientes: ['a', 'b'],
      estados: ['pendiente'],
      area: 'ap',
      mes: '2026-10',
      q: 'regulador',
      vencidas: true,
    }
    const p = filtrosAURL(f)
    expect(p.get('cliente')).toBe('a,b')
    expect(filtrosDesdeURL(p)).toEqual(f)
  })

  it('conserva parámetros ajenos a los filtros y borra los vacíos', () => {
    const base = new URLSearchParams('vista=kanban&pagina=3&area=com')
    const p = filtrosAURL({ ...FILTROS_VACIOS, q: '  ' }, base)
    expect(p.get('vista')).toBe('kanban')
    expect(p.get('pagina')).toBe('3')
    expect(p.has('area')).toBe(false)
    expect(p.has('q')).toBe(false)
  })

  it('el JSON de la RPC omite vacíos', () => {
    expect(filtrosRPC(FILTROS_VACIOS)).toEqual({})
    expect(filtrosRPC({ ...FILTROS_VACIOS, responsable: 'x', vencidas: true })).toEqual({
      responsable: 'x',
      vencidas: true,
    })
    expect(cuantosFiltros({ ...FILTROS_VACIOS, clientes: ['a'], q: 'b' })).toBe(2)
  })
})
