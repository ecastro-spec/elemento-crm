import { useMemo, useState, type DragEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from '@tanstack/react-table'
import { FiltrosBar, useFiltrosURL } from './FiltrosBar'
import { AccionForm } from './AccionForm'
import { exportarAcciones, useAcciones, useAccionesTodas, useMutacionesAcciones, type CampoOrden, type FormatoExport, type Orden } from './api'
import { useCatalogos, useEquipo, useRealtime } from '../../hooks/datos'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../../components/Toast'
import { Avatar, Cargando, Encabezado, ErrorCaja, Tag, Vacio, cssColor } from '../../components/ui'
import { esConflictoVersion } from '../../lib/errores'
import { fecha, hoyISO } from '../../lib/format'
import type { AccionDetalle } from '../../lib/tipos'

const POR_PAGINA = 25

export function AccionesPage() {
  const [params, setParams] = useSearchParams()
  const [filtros] = useFiltrosURL()
  const { puedeEditar } = useAuth()
  const cat = useCatalogos()
  const { avisar, avisarError } = useToast()
  const vista = params.get('vista') === 'kanban' ? 'kanban' : 'tabla'
  const [editando, setEditando] = useState<AccionDetalle | null>(null)
  const [creando, setCreando] = useState(false)
  const [exportando, setExportando] = useState(false)
  useRealtime(['acciones'], [['acciones']])

  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params)
    if (v === null) p.delete(k)
    else p.set(k, v)
    setParams(p, { replace: true })
  }

  async function exportar(formato: FormatoExport) {
    setExportando(true)
    try {
      await exportarAcciones(filtros, formato, cat.todos)
      avisar('Exportación lista')
    } catch (e) {
      avisarError(e)
    } finally {
      setExportando(false)
    }
  }

  return (
    <div className="vista">
      <Encabezado
        titulo="Acciones"
        sub="Seguimiento de acciones y reuniones por cliente"
        acciones={
          <>
            <div className="inline-flex rounded-lg border border-line2 overflow-hidden" role="group" aria-label="Vista">
              {(['tabla', 'kanban'] as const).map((v) => (
                <button
                  key={v}
                  className={`px-3 py-1.5 text-sm ${vista === v ? 'bg-accent-dim text-accent font-medium' : 'text-dim hover:bg-surface2'}`}
                  aria-pressed={vista === v}
                  onClick={() => setParam('vista', v === 'tabla' ? null : v)}
                >
                  {v === 'tabla' ? 'Tabla' : 'Kanban'}
                </button>
              ))}
            </div>
            <details className="relative">
              <summary className="btn btn-outline list-none" aria-disabled={exportando}>
                {exportando ? 'Exportando…' : 'Exportar ▾'}
              </summary>
              <div className="absolute right-0 mt-1 card p-1 z-20 flex flex-col min-w-36">
                {(['xlsx', 'csv', 'json'] as const).map((f) => (
                  <button key={f} className="text-left px-3 py-2 text-sm rounded hover:bg-surface2" onClick={() => exportar(f)}>
                    {f === 'xlsx' ? 'Excel (.xlsx)' : f.toUpperCase()}
                  </button>
                ))}
              </div>
            </details>
            {puedeEditar && (
              <button className="btn btn-primary" onClick={() => setCreando(true)}>
                + Nueva acción
              </button>
            )}
          </>
        }
      />
      <FiltrosBar />

      {vista === 'tabla' ? <Tabla onAbrir={setEditando} /> : <Kanban onAbrir={setEditando} />}

      <AccionForm
        abierta={creando || !!editando}
        accion={editando}
        iniciales={filtros.clientes.length === 1 ? { cliente_id: filtros.clientes[0] } : undefined}
        onCerrar={() => {
          setCreando(false)
          setEditando(null)
        }}
      />
    </div>
  )
}

// ── Tabla ─────────────────────────────────────────────────────────────
function Tabla({ onAbrir }: { onAbrir: (a: AccionDetalle) => void }) {
  const [params, setParams] = useSearchParams()
  const [filtros] = useFiltrosURL()
  const { puedeEditar, esAdmin } = useAuth()
  const cat = useCatalogos()
  const equipo = useEquipo().data ?? []
  const { actualizar, masivo } = useMutacionesAcciones()
  const { avisar, avisarError } = useToast()
  const [seleccion, setSeleccion] = useState<RowSelectionState>({})

  const pagina = Math.max(0, Number(params.get('pagina') ?? 1) - 1)
  const [campoOrden, dir] = (params.get('orden') ?? 'fecha_ejecucion.asc').split('.')
  const orden: Orden = { campo: campoOrden as CampoOrden, desc: dir === 'desc' }
  const q = useAcciones(filtros, orden, pagina, POR_PAGINA)
  const filas = q.data?.filas ?? []
  const total = q.data?.total ?? 0
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))

  const setParam = (cambios: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) p.delete(k)
      else p.set(k, v)
    }
    setParams(p, { replace: true })
    setSeleccion({})
  }
  const ordenar = (campo: CampoOrden) =>
    setParam({ orden: `${campo}.${orden.campo === campo && !orden.desc ? 'desc' : 'asc'}`, pagina: null })

  function editarEnLinea(a: AccionDetalle, cambios: Parameters<typeof actualizar.mutate>[0]['cambios']) {
    actualizar.mutate(
      { id: a.id, version: a.version, cambios },
      {
        onError: (e) =>
          esConflictoVersion(e) ? avisar('Otra persona acaba de modificar esta acción; se recargó la tabla.', 'error') : avisarError(e),
      },
    )
  }

  const columnas = useMemo<ColumnDef<AccionDetalle>[]>(
    () => [
      ...(puedeEditar
        ? [
            {
              id: 'sel',
              header: ({ table }) => (
                <input
                  type="checkbox"
                  aria-label="Seleccionar todas"
                  checked={table.getIsAllRowsSelected()}
                  onChange={table.getToggleAllRowsSelectedHandler()}
                />
              ),
              cell: ({ row }) => (
                <input type="checkbox" aria-label="Seleccionar" checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
              ),
            } satisfies ColumnDef<AccionDetalle>,
          ]
        : []),
      {
        id: 'tema',
        header: 'Acción',
        meta: { orden: 'tema' },
        cell: ({ row: { original: a } }) => (
          <button className="text-left group max-w-[420px]" onClick={() => onAbrir(a)}>
            <div className="group-hover:text-accent font-medium leading-snug">{a.tema}</div>
            <div className="text-xs text-faint">
              {a.cliente?.nombre}
              {a.pilar && ` · ${a.pilar.nombre}`}
              {a.actores && ` · ${a.actores}`}
            </div>
          </button>
        ),
      },
      {
        id: 'responsable',
        header: 'Responsable',
        cell: ({ row: { original: a } }) =>
          puedeEditar ? (
            <select
              className="input input-sm w-40"
              aria-label="Responsable"
              value={a.responsable_id ?? ''}
              onChange={(e) => editarEnLinea(a, { responsable_id: e.target.value || null })}
            >
              <option value="">—</option>
              {equipo.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </select>
          ) : (
            <span className="inline-flex items-center gap-2">
              {a.responsable && <Avatar nombre={a.responsable.nombre} tam={22} />}
              {a.responsable?.nombre ?? '—'}
            </span>
          ),
      },
      {
        id: 'fecha_ejecucion',
        header: 'Fecha',
        meta: { orden: 'fecha_ejecucion' },
        cell: ({ row: { original: a } }) => {
          const vencida = a.fecha_ejecucion && a.fecha_ejecucion < hoyISO() &&
            !cat.buscar('estado_accion', a.estado)?.meta.completa && !cat.buscar('estado_accion', a.estado)?.meta.cancelada
          return puedeEditar ? (
            <input
              type="date"
              className="input input-sm w-36"
              aria-label="Fecha de ejecución"
              style={vencida ? { color: 'var(--red)', borderColor: 'var(--red)' } : undefined}
              defaultValue={a.fecha_ejecucion ?? ''}
              key={a.fecha_ejecucion ?? ''}
              onBlur={(e) => e.target.value !== (a.fecha_ejecucion ?? '') && editarEnLinea(a, { fecha_ejecucion: e.target.value || null })}
            />
          ) : (
            <span style={vencida ? { color: 'var(--red)' } : undefined}>{fecha(a.fecha_ejecucion)}</span>
          )
        },
      },
      {
        id: 'estado',
        header: 'Estado',
        meta: { orden: 'estado' },
        cell: ({ row: { original: a } }) => {
          const def = cat.buscar('estado_accion', a.estado)
          return puedeEditar ? (
            <select
              className="input input-sm w-32"
              aria-label="Estado"
              value={a.estado}
              style={{ color: cssColor(def?.color) }}
              onChange={(e) => editarEnLinea(a, { estado: e.target.value })}
            >
              {cat.estadosSiguientes(a.estado).map((e) => (
                <option key={e.codigo} value={e.codigo}>{e.etiqueta}</option>
              ))}
            </select>
          ) : (
            <Tag color={def?.color}>{def?.etiqueta ?? a.estado}</Tag>
          )
        },
      },
      {
        id: 'tipo_actividad',
        header: 'Tipo',
        meta: { orden: 'tipo_actividad' },
        cell: ({ row: { original: a } }) => {
          const def = cat.buscar('tipo_actividad', a.tipo_actividad)
          return (
            <span className="inline-flex flex-col gap-1 items-start">
              <Tag color={def?.color}>{def?.etiqueta ?? a.tipo_actividad}</Tag>
              {a.tipo_actividad === 'reunion' && a.realizada_en && <span className="text-[11px] text-ok">✓ {fecha(a.realizada_en)}</span>}
            </span>
          )
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [puedeEditar, equipo, cat.todos, onAbrir],
  )

  const tabla = useReactTable({
    data: filas,
    columns: columnas,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (a) => a.id,
    manualPagination: true,
    manualSorting: true,
    state: { rowSelection: seleccion },
    onRowSelectionChange: setSeleccion,
    enableRowSelection: puedeEditar,
  })

  const ids = Object.keys(seleccion).filter((k) => seleccion[k])
  async function aplicarMasivo(cambios: Parameters<typeof masivo.mutateAsync>[0]['cambios'], texto: string) {
    try {
      await masivo.mutateAsync({ ids, cambios })
      avisar(`${texto}: ${ids.length} acciones`)
      setSeleccion({})
    } catch (e) {
      avisarError(e)
    }
  }

  if (q.error) return <ErrorCaja error={q.error} reintentar={() => q.refetch()} />

  return (
    <section className="card">
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-line" style={{ background: 'var(--gold-dim)' }}>
          <strong className="text-sm">{ids.length} seleccionadas</strong>
          <select className="input input-sm w-auto" value="" aria-label="Cambiar estado" onChange={(e) => e.target.value && aplicarMasivo({ estado: e.target.value }, 'Estado actualizado')}>
            <option value="">Cambiar estado…</option>
            {cat.porTipo('estado_accion').map((e) => (
              <option key={e.codigo} value={e.codigo}>{e.etiqueta}</option>
            ))}
          </select>
          <select className="input input-sm w-auto" value="" aria-label="Asignar responsable" onChange={(e) => e.target.value && aplicarMasivo({ responsable_id: e.target.value === '_ninguno' ? null : e.target.value }, 'Responsable asignado')}>
            <option value="">Asignar responsable…</option>
            {equipo.map((m) => (
              <option key={m.id} value={m.id}>{m.nombre}</option>
            ))}
            <option value="_ninguno">Sin responsable</option>
          </select>
          {esAdmin && (
            <button
              className="btn btn-sm btn-danger"
              onClick={() => confirm(`¿Eliminar ${ids.length} acciones?`) && aplicarMasivo({ deleted_at: new Date().toISOString() }, 'Eliminadas')}
            >
              Eliminar
            </button>
          )}
          <button className="btn btn-sm btn-outline ml-auto" onClick={() => setSeleccion({})}>
            Cancelar
          </button>
        </div>
      )}

      {q.isLoading ? (
        <Cargando />
      ) : filas.length === 0 ? (
        <Vacio>No hay acciones con estos filtros.</Vacio>
      ) : (
        <div className={`overflow-x-auto ${q.isFetching ? 'opacity-70' : ''}`}>
          <table className="tabla">
            <thead>
              {tabla.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const campo = (h.column.columnDef.meta as { orden?: CampoOrden } | undefined)?.orden
                    const activo = campo && orden.campo === campo
                    return (
                      <th key={h.id} aria-sort={activo ? (orden.desc ? 'descending' : 'ascending') : undefined}>
                        {campo ? (
                          <button className="uppercase tracking-[1.5px] hover:text-ink" onClick={() => ordenar(campo)}>
                            {flexRender(h.column.columnDef.header, h.getContext())} {activo ? (orden.desc ? '↓' : '↑') : ''}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {tabla.getRowModel().rows.map((r) => (
                <tr key={r.id}>
                  {r.getVisibleCells().map((c) => (
                    <td key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-line text-sm text-dim">
        <span>
          {total === 0 ? '0 acciones' : `${pagina * POR_PAGINA + 1}–${Math.min(total, (pagina + 1) * POR_PAGINA)} de ${total}`}
        </span>
        <span className="flex items-center gap-2">
          <button className="btn btn-sm btn-outline" disabled={pagina === 0} onClick={() => setParam({ pagina: String(pagina) })}>
            ← Anterior
          </button>
          <span className="tabular-nums">
            {pagina + 1} / {paginas}
          </span>
          <button className="btn btn-sm btn-outline" disabled={pagina + 1 >= paginas} onClick={() => setParam({ pagina: String(pagina + 2) })}>
            Siguiente →
          </button>
        </span>
      </footer>
    </section>
  )
}

// ── Kanban ────────────────────────────────────────────────────────────
function Kanban({ onAbrir }: { onAbrir: (a: AccionDetalle) => void }) {
  const [filtros] = useFiltrosURL()
  const { puedeEditar } = useAuth()
  const cat = useCatalogos()
  const q = useAccionesTodas({ ...filtros, estados: [] })
  const { actualizar } = useMutacionesAcciones()
  const { avisar, avisarError } = useToast()
  const [sobre, setSobre] = useState<string | null>(null)

  const columnas = cat
    .porTipo('estado_accion')
    .filter((e) => !filtros.estados.length || filtros.estados.includes(e.codigo))

  function soltar(e: DragEvent, estado: string) {
    e.preventDefault()
    setSobre(null)
    const a = q.data?.find((x) => x.id === e.dataTransfer.getData('text/plain'))
    if (!a || a.estado === estado) return
    if (!cat.estadosSiguientes(a.estado).some((s) => s.codigo === estado)) {
      avisar(`No se puede pasar de "${cat.etiqueta('estado_accion', a.estado)}" a "${cat.etiqueta('estado_accion', estado)}".`, 'error')
      return
    }
    actualizar.mutate(
      { id: a.id, version: a.version, cambios: { estado } },
      { onError: (err) => (esConflictoVersion(err) ? avisar('La acción cambió mientras la movías; se recargó.', 'error') : avisarError(err)) },
    )
  }

  if (q.error) return <ErrorCaja error={q.error} reintentar={() => q.refetch()} />
  if (q.isLoading) return <Cargando />

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 snap-x">
      {columnas.map((col) => {
        const items = (q.data ?? []).filter((a) => a.estado === col.codigo)
        return (
          <section
            key={col.codigo}
            className="w-72 shrink-0 snap-start rounded-xl p-2 transition-colors"
            style={{ background: sobre === col.codigo ? 'var(--gold-dim)' : 'var(--surface2)' }}
            onDragOver={(e) => {
              if (!puedeEditar) return
              e.preventDefault()
              setSobre(col.codigo)
            }}
            onDragLeave={() => setSobre(null)}
            onDrop={(e) => soltar(e, col.codigo)}
            aria-label={col.etiqueta}
          >
            <header className="flex items-center gap-2 px-2 py-2">
              <span className="w-2 h-2 rounded-full" style={{ background: cssColor(col.color) }} />
              <h2 className="font-semibold text-sm">{col.etiqueta}</h2>
              <span className="label-mono ml-auto">{items.length}</span>
            </header>
            <div className="flex flex-col gap-2 min-h-24">
              {items.map((a) => (
                <article
                  key={a.id}
                  draggable={puedeEditar}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
                  onClick={() => onAbrir(a)}
                  className="card p-3 cursor-pointer hover:-translate-y-0.5 transition-transform"
                  style={{ borderLeft: `3px solid ${cssColor(cat.buscar('tipo_actividad', a.tipo_actividad)?.color)}` }}
                >
                  <div className="text-sm font-medium leading-snug mb-1">{a.tema}</div>
                  <div className="text-xs text-faint mb-2">{a.cliente?.nombre}{a.pilar && ` · ${a.pilar.nombre}`}</div>
                  <div className="flex items-center gap-2 text-xs text-dim">
                    <Tag color={cat.buscar('tipo_actividad', a.tipo_actividad)?.color}>{cat.etiqueta('tipo_actividad', a.tipo_actividad)}</Tag>
                    <span className="ml-auto">{fecha(a.fecha_ejecucion)}</span>
                    {a.responsable && <Avatar nombre={a.responsable.nombre} tam={20} />}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
