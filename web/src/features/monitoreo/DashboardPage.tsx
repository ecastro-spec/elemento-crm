import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FiltrosBar, useFiltrosURL } from './FiltrosBar'
import { useAccionesTodas, useKpis } from './api'
import { useCatalogos, useRealtime } from '../../hooks/datos'
import { filtrosAURL, FILTROS_VACIOS } from '../../lib/filtros'
import { fecha, hoyISO, mes, porcentaje } from '../../lib/format'
import { Barra, Card, Cargando, Encabezado, ErrorCaja, KpiCard, Tag, Vacio, cssColor } from '../../components/ui'
import { GraficoBarras, type Punto } from '../../components/Graficos'
import type { Agregado } from '../../lib/tipos'

const aPuntos = (xs: Agregado[]): Punto[] =>
  xs.map((x) => ({ etiqueta: x.etiqueta, clave: x.clave ?? '', completadas: x.completadas, pendientes: x.total - x.completadas }))

export function DashboardPage() {
  const [filtros, setFiltros] = useFiltrosURL()
  const kpis = useKpis(filtros)
  const { etiqueta, buscar } = useCatalogos()
  const navigate = useNavigate()
  useRealtime(['acciones', 'clientes', 'objetivos', 'pilares'], [['acciones']])

  // Próximas 14 días (independiente del filtro de fechas, respeta el resto).
  const [[hoy, en14]] = useState(() => [hoyISO(), hoyISO(14)])
  const proximas = useAccionesTodas({ ...filtros, mes: '', desde: hoy, hasta: en14, estados: ['pendiente', 'en_curso'] })

  const irAcciones = (extra: Partial<typeof filtros>) =>
    navigate(`/acciones?${filtrosAURL({ ...filtros, ...extra })}`)

  if (kpis.error) return <ErrorCaja error={kpis.error} reintentar={() => kpis.refetch()} />
  const k = kpis.data

  return (
    <div className="vista">
      <Encabezado titulo="Dashboard" sub="Monitoreo de gestión por cliente" />
      <FiltrosBar />

      {!k ? (
        <Cargando />
      ) : (
        <div className={kpis.isFetching ? 'opacity-70 transition-opacity' : 'transition-opacity'}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiCard etiqueta="Acciones" valor={k.total} sub={`${k.canceladas} canceladas`} color="gold" />
            <KpiCard
              etiqueta="Avance"
              valor={porcentaje(k.avance)}
              sub={
                <>
                  {k.completadas} completadas
                  <div className="mt-2"><Barra valor={k.avance} color="green" /></div>
                </>
              }
              color="green"
            />
            <KpiCard
              etiqueta="Reuniones"
              valor={
                <>
                  {k.reuniones_realizadas}
                  <span className="text-xl font-normal text-faint"> / {k.reuniones_planificadas}</span>
                </>
              }
              sub="realizadas / planificadas"
              color="blue"
            />
            <button className="text-left" onClick={() => irAcciones({ vencidas: true })} title="Ver acciones vencidas">
              <KpiCard etiqueta="Vencidas" valor={k.vencidas} sub="fecha pasada y sin completar →" color={k.vencidas ? 'red' : 'amber'} />
            </button>
          </div>

          {k.por_estado.length > 0 && (
            <div className="card p-4 mb-6">
              <div className="label-mono mb-2">Distribución por estado</div>
              <div className="flex h-3 rounded overflow-hidden gap-[2px]" aria-hidden>
                {k.por_estado.map((e) => (
                  <span key={e.clave} style={{ flex: e.total, background: cssColor(e.color) }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-sm">
                {k.por_estado.map((e) => (
                  <button key={e.clave} className="inline-flex items-center gap-2 hover:underline" onClick={() => irAcciones({ estados: [e.clave] })}>
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: cssColor(e.color) }} />
                    {e.etiqueta}
                    <span className="text-faint tabular-nums">{e.total}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-5 mb-5">
            <GraficoBarras
              titulo="Acciones por mes"
              series={['completadas', 'pendientes']}
              datos={k.por_mes.map((m) => ({
                etiqueta: mes(m.clave),
                clave: m.clave,
                completadas: m.completadas,
                pendientes: m.total - m.completadas,
              }))}
              onSeleccionar={(p) => setFiltros({ ...filtros, mes: String(p.clave) })}
            />
            <GraficoBarras
              titulo="Reuniones por mes"
              series={['realizadas', 'planificadas']}
              apilado={false}
              datos={k.por_mes
                .filter((m) => m.reuniones_planificadas > 0)
                .map((m) => ({ etiqueta: mes(m.clave), clave: m.clave, realizadas: m.reuniones_realizadas, planificadas: m.reuniones_planificadas }))}
              vacio="No hay reuniones en el período."
            />
            <GraficoBarras
              titulo="Por cliente"
              horizontal
              series={['completadas', 'pendientes']}
              datos={aPuntos(k.por_cliente)}
              onSeleccionar={(p) => setFiltros({ ...filtros, clientes: [String(p.clave)] })}
            />
            <GraficoBarras
              titulo="Por área / frente"
              horizontal
              series={['completadas', 'pendientes']}
              datos={aPuntos(k.por_area)}
              onSeleccionar={(p) => setFiltros({ ...filtros, area: String(p.clave) })}
            />
            <GraficoBarras
              titulo="Por responsable"
              horizontal
              series={['completadas', 'pendientes']}
              datos={aPuntos(k.por_responsable)}
              onSeleccionar={(p) => p.clave && setFiltros({ ...filtros, responsable: String(p.clave) })}
            />

            <Card
              titulo="Próximos 14 días"
              sinPadding
              acciones={
                <Link className="label-mono text-accent" to={`/acciones?${filtrosAURL({ ...FILTROS_VACIOS, desde: hoy, hasta: en14 })}`}>
                  Ver todo →
                </Link>
              }
            >
              {proximas.isLoading ? (
                <Cargando />
              ) : !proximas.data?.length ? (
                <Vacio>Nada programado en los próximos 14 días.</Vacio>
              ) : (
                <ul>
                  {proximas.data.slice(0, 8).map((a) => {
                    const [, m, d] = (a.fecha_ejecucion ?? '').split('-')
                    return (
                      <li key={a.id} className="flex items-center gap-3 px-5 py-3 border-b border-line last:border-0">
                        <div className="w-10 h-11 rounded-lg bg-surface2 flex flex-col items-center justify-center shrink-0">
                          <span className="text-lg font-semibold leading-none text-accent-light">{Number(d)}</span>
                          <span className="label-mono text-[8.5px]">{fecha(a.fecha_ejecucion).split(' ')[1] ?? m}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm truncate">{a.tema}</div>
                          <div className="text-xs text-faint truncate">
                            {a.cliente?.nombre} · {a.responsable?.nombre ?? 'Sin responsable'}
                          </div>
                        </div>
                        <Tag color={buscar('tipo_actividad', a.tipo_actividad)?.color}>{etiqueta('tipo_actividad', a.tipo_actividad)}</Tag>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
