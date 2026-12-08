import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FILTROS_VACIOS, cuantosFiltros, filtrosAURL, filtrosDesdeURL, type Filtros } from '../../lib/filtros'
import { useCatalogos, useClientes, useEquipo } from '../../hooks/datos'

/** Filtros sincronizados con la URL (compartible con un enlace). */
export function useFiltrosURL(): [Filtros, (f: Filtros) => void] {
  const [params, setParams] = useSearchParams()
  const filtros = useMemo(() => filtrosDesdeURL(params), [params])
  const setFiltros = (f: Filtros) => {
    const p = filtrosAURL(f, params)
    p.delete('pagina')
    setParams(p, { replace: true })
  }
  return [filtros, setFiltros]
}

export function FiltrosBar({ ocultar = [] }: { ocultar?: (keyof Filtros)[] }) {
  const [filtros, setFiltros] = useFiltrosURL()
  const { porTipo } = useCatalogos()
  const clientes = useClientes().data ?? []
  const equipo = useEquipo().data ?? []
  const [q, setQ] = useState(filtros.q)
  const [copiado, setCopiado] = useState(false)

  // Búsqueda con espera para no consultar en cada tecla.
  useEffect(() => setQ(filtros.q), [filtros.q])
  useEffect(() => {
    if (q === filtros.q) return
    const t = setTimeout(() => setFiltros({ ...filtros, q }), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros({ ...filtros, [k]: v })
  const n = cuantosFiltros(filtros)
  const ver = (k: keyof Filtros) => !ocultar.includes(k)

  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      /* portapapeles no disponible */
    }
  }

  return (
    <div className="card p-3 mb-6 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 items-center">
        {ver('q') && (
          <input
            className="input sm:max-w-64"
            type="search"
            placeholder="Buscar tema, actores, notas…"
            aria-label="Buscar"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        )}
        {ver('clientes') && (
          <select
            className="input w-auto"
            aria-label="Cliente"
            value={filtros.clientes[0] ?? ''}
            onChange={(e) => set('clientes', e.target.value ? [e.target.value] : [])}
          >
            <option value="">Todos los clientes</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>{c.nombre}</option>
            ))}
          </select>
        )}
        {ver('area') && (
          <select className="input w-auto" aria-label="Área" value={filtros.area} onChange={(e) => set('area', e.target.value)}>
            <option value="">Todas las áreas</option>
            {porTipo('area').map((a) => (
              <option key={a.codigo} value={a.codigo}>{a.etiqueta}</option>
            ))}
            <option value="_sin">Sin área</option>
          </select>
        )}
        {ver('responsable') && (
          <select className="input w-auto" aria-label="Responsable" value={filtros.responsable} onChange={(e) => set('responsable', e.target.value)}>
            <option value="">Todo el equipo</option>
            {equipo.map((m) => (
              <option key={m.id} value={m.id}>{m.nombre}</option>
            ))}
          </select>
        )}
        {ver('tipo') && (
          <select className="input w-auto" aria-label="Tipo de actividad" value={filtros.tipo} onChange={(e) => set('tipo', e.target.value)}>
            <option value="">Todo tipo</option>
            {porTipo('tipo_actividad').map((t) => (
              <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>
            ))}
          </select>
        )}
        {ver('mes') && (
          <input className="input w-auto" type="month" aria-label="Mes" value={filtros.mes} onChange={(e) => set('mes', e.target.value)} />
        )}
        {ver('desde') && (
          <span className="inline-flex items-center gap-1">
            <input className="input w-auto" type="date" aria-label="Desde" value={filtros.desde} onChange={(e) => set('desde', e.target.value)} />
            <span className="text-faint text-xs">a</span>
            <input className="input w-auto" type="date" aria-label="Hasta" value={filtros.hasta} onChange={(e) => set('hasta', e.target.value)} />
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {ver('estados') &&
          porTipo('estado_accion').map((e) => {
            const activo = filtros.estados.includes(e.codigo)
            return (
              <button
                key={e.codigo}
                className="chip"
                aria-pressed={activo}
                onClick={() => set('estados', activo ? filtros.estados.filter((x) => x !== e.codigo) : [...filtros.estados, e.codigo])}
              >
                {e.etiqueta}
              </button>
            )
          })}
        {ver('vencidas') && (
          <button className="chip" aria-pressed={filtros.vencidas} onClick={() => set('vencidas', !filtros.vencidas)}>
            Vencidas
          </button>
        )}
        <span className="ml-auto flex gap-2">
          {n > 0 && (
            <button className="btn btn-sm btn-outline" onClick={() => setFiltros({ ...FILTROS_VACIOS })}>
              Limpiar ({n})
            </button>
          )}
          <button className="btn btn-sm btn-outline" onClick={copiarEnlace} title="Copiar enlace con estos filtros">
            {copiado ? '✓ Copiado' : 'Copiar enlace'}
          </button>
        </span>
      </div>
    </div>
  )
}
