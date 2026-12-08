import { useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

// Paleta categórica validada (dataviz: azul/naranja, ΔE CVD 9.2, orden fijo).
// La identidad de cada serie es la misma en todos los gráficos.
export const SERIE = {
  completadas: { color: '#2a78d6', etiqueta: 'Completadas' },
  pendientes: { color: '#eb6834', etiqueta: 'Sin completar' },
  planificadas: { color: '#eb6834', etiqueta: 'Planificadas' },
  realizadas: { color: '#2a78d6', etiqueta: 'Realizadas' },
} as const

type ClaveSerie = keyof typeof SERIE

export interface Punto {
  etiqueta: string
  [serie: string]: string | number
}

const EJE = { fontSize: 11, fill: 'var(--text-faint)', fontFamily: 'DM Mono, monospace' }
const GRID = 'rgba(0,0,0,0.07)'

function Leyenda({ series }: { series: ClaveSerie[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-dim">
      {series.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIE[s].color }} />
          {SERIE[s].etiqueta}
        </span>
      ))}
    </div>
  )
}

function TooltipContenido({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: { dataKey?: string | number; value?: number; color?: string }[]
  label?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="card px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold mb-1">{label}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-dim">{SERIE[p.dataKey as ClaveSerie]?.etiqueta ?? p.dataKey}</span>
          <span className="ml-auto font-medium tabular-nums">{p.value}</span>
        </div>
      ))}
    </div>
  )
}

/**
 * Barras (apiladas o agrupadas) con leyenda, tooltip y vista de tabla.
 * horizontal = categorías en el eje Y (nombres largos: clientes, responsables).
 */
export function GraficoBarras({
  titulo,
  datos,
  series,
  apilado = true,
  horizontal = false,
  onSeleccionar,
  vacio = 'Sin datos para los filtros actuales.',
}: {
  titulo: ReactNode
  datos: Punto[]
  series: ClaveSerie[]
  apilado?: boolean
  horizontal?: boolean
  onSeleccionar?: (p: Punto) => void
  vacio?: string
}) {
  const [verTabla, setVerTabla] = useState(false)
  const alto = horizontal ? Math.max(160, datos.length * 34 + 40) : 260

  return (
    <section className="card">
      <header className="card-header">
        <h2 className="card-title text-base">{titulo}</h2>
        <button className="label-mono hover:text-accent" onClick={() => setVerTabla((v) => !v)} aria-pressed={verTabla}>
          {verTabla ? 'Ver gráfico' : 'Ver tabla'}
        </button>
      </header>
      <div className="p-4">
        {datos.length === 0 ? (
          <div className="py-10 text-center text-faint text-sm">{vacio}</div>
        ) : verTabla ? (
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th />
                  {series.map((s) => (
                    <th key={s} className="text-right">{SERIE[s].etiqueta}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {datos.map((d) => (
                  <tr key={d.etiqueta}>
                    <td>{d.etiqueta}</td>
                    {series.map((s) => (
                      <td key={s} className="text-right tabular-nums">{d[s]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {series.length > 1 && (
              <div className="mb-3">
                <Leyenda series={series} />
              </div>
            )}
            <div style={{ height: alto }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={datos}
                  layout={horizontal ? 'vertical' : 'horizontal'}
                  margin={{ top: 4, right: 12, bottom: 0, left: horizontal ? 8 : -16 }}
                  barCategoryGap="28%"
                  onClick={(e) => {
                    const i = Number(e?.activeTooltipIndex)
                    if (onSeleccionar && !isNaN(i) && datos[i]) onSeleccionar(datos[i])
                  }}
                  style={{ cursor: onSeleccionar ? 'pointer' : undefined }}
                >
                  <CartesianGrid stroke={GRID} vertical={horizontal} horizontal={!horizontal} />
                  {horizontal ? (
                    <>
                      <XAxis type="number" allowDecimals={false} tick={EJE} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="etiqueta" width={130} tick={{ ...EJE, fontFamily: 'Jost, sans-serif', fontSize: 12 }} axisLine={false} tickLine={false} />
                    </>
                  ) : (
                    <>
                      <XAxis dataKey="etiqueta" tick={EJE} axisLine={{ stroke: GRID }} tickLine={false} />
                      <YAxis allowDecimals={false} tick={EJE} axisLine={false} tickLine={false} />
                    </>
                  )}
                  <Tooltip content={<TooltipContenido />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                  {series.map((s, i) => {
                    const ultimo = i === series.length - 1
                    const radio: [number, number, number, number] = horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]
                    return (
                      <Bar
                        key={s}
                        dataKey={s}
                        stackId={apilado ? 'a' : undefined}
                        fill={SERIE[s].color}
                        stroke="var(--surface)"
                        strokeWidth={apilado ? 2 : 0}
                        maxBarSize={24}
                        radius={!apilado || ultimo ? radio : 0}
                        isAnimationActive={false}
                      />
                    )
                  })}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
