import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useCatalogos, useClientes, useEquipo, useRealtime } from '../../hooks/datos'
import { useKpis } from '../monitoreo/api'
import { useGuardar } from './api'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../../components/Toast'
import { Avatar, Barra, Campo, Cargando, Encabezado, ErrorCaja, Modal, Punto, Vacio } from '../../components/ui'
import { FILTROS_VACIOS } from '../../lib/filtros'
import { esConflictoVersion } from '../../lib/errores'
import { fecha, porcentaje } from '../../lib/format'
import type { Cliente } from '../../lib/tipos'

export function ClientesPage() {
  const clientes = useClientes()
  const kpis = useKpis(FILTROS_VACIOS)
  const cat = useCatalogos()
  const equipo = useEquipo().data ?? []
  const { puedeEditar } = useAuth()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [nuevo, setNuevo] = useState(false)
  useRealtime(['clientes'], [['clientes']])

  const porCliente = useMemo(() => new Map((kpis.data?.por_cliente ?? []).map((c) => [c.clave, c])), [kpis.data])
  const lista = (clientes.data ?? []).filter((c) => c.nombre.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <div className="vista">
      <Encabezado
        titulo="Clientes"
        sub="Portafolio activo"
        acciones={
          <>
            <input className="input w-56" type="search" placeholder="Buscar cliente…" aria-label="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} />
            {puedeEditar && (
              <button className="btn btn-primary" onClick={() => setNuevo(true)}>
                + Cliente
              </button>
            )}
          </>
        }
      />
      <section className="card">
        {clientes.error ? (
          <div className="p-4"><ErrorCaja error={clientes.error} reintentar={() => clientes.refetch()} /></div>
        ) : clientes.isLoading ? (
          <Cargando />
        ) : lista.length === 0 ? (
          <Vacio>{q ? 'Ningún cliente coincide con la búsqueda.' : 'Aún no hay clientes. Crea uno o importa el Excel.'}</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Sector</th>
                  <th>Gestor</th>
                  <th>Estado</th>
                  <th className="text-right">Acciones</th>
                  <th>Avance</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => {
                  const k = porCliente.get(c.id)
                  const avance = k && k.total ? (100 * k.completadas) / k.total : 0
                  const est = cat.buscar('estado_cliente', c.estado)
                  return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => navigate(`/clientes/${c.id}`)}>
                      <td>
                        <a href={`/clientes/${c.id}`} onClick={(e) => e.preventDefault()} className="flex items-center gap-3">
                          <Avatar nombre={c.nombre} tam={32} />
                          <span>
                            <span className="font-medium block">{c.nombre}</span>
                            {c.desde && <span className="text-xs text-faint">desde {fecha(c.desde)}</span>}
                          </span>
                        </a>
                      </td>
                      <td className="text-dim">{cat.etiqueta('sector', c.sector)}</td>
                      <td className="text-dim">{equipo.find((m) => m.id === c.gestor_id)?.nombre ?? '—'}</td>
                      <td>
                        <span className="inline-flex items-center gap-2">
                          <Punto color={est?.color} />
                          {est?.etiqueta ?? c.estado}
                        </span>
                      </td>
                      <td className="text-right tabular-nums">{k?.total ?? 0}</td>
                      <td className="w-40">
                        <div className="flex items-center gap-2">
                          <Barra valor={avance} color="green" />
                          <span className="text-xs text-faint tabular-nums w-10">{porcentaje(Math.round(avance))}</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ClienteForm abierto={nuevo} cliente={null} onCerrar={() => setNuevo(false)} onCreado={(id) => navigate(`/clientes/${id}`)} />
    </div>
  )
}

const esquema = z.object({
  nombre: z.string().trim().min(1, 'Escribe el nombre'),
  sector: z.string(),
  estado: z.string().min(1),
  gestor_id: z.string(),
  area: z.string(),
  desde: z.string(),
  notas: z.string(),
})
type Valores = z.infer<typeof esquema>

const aValores = (c: Cliente | null): Valores => ({
  nombre: c?.nombre ?? '',
  sector: c?.sector ?? '',
  estado: c?.estado ?? 'activo',
  gestor_id: c?.gestor_id ?? '',
  area: c?.area ?? '',
  desde: c?.desde ?? '',
  notas: c?.notas ?? '',
})

export function ClienteForm({
  abierto,
  cliente,
  onCerrar,
  onCreado,
}: {
  abierto: boolean
  cliente: Cliente | null
  onCerrar: () => void
  onCreado?: (id: string) => void
}) {
  const cat = useCatalogos()
  const equipo = useEquipo().data ?? []
  const guardar = useGuardar('clientes', [['clientes'], ['cliente', cliente?.id]])
  const { avisar, avisarError } = useToast()
  const { register, handleSubmit, reset, formState } = useForm<Valores>({ resolver: zodResolver(esquema), defaultValues: aValores(cliente) })

  useEffect(() => {
    if (abierto) reset(aValores(cliente))
  }, [abierto, cliente, reset])

  async function enviar(v: Valores) {
    const datos = {
      nombre: v.nombre.trim(),
      sector: v.sector || null,
      estado: v.estado,
      gestor_id: v.gestor_id || null,
      area: v.area || null,
      desde: v.desde || null,
      notas: v.notas.trim() || null,
    }
    try {
      const r = (await guardar.mutateAsync({ id: cliente?.id, version: cliente?.version, datos })) as Cliente
      avisar(cliente ? 'Cliente actualizado' : 'Cliente creado')
      onCerrar()
      if (!cliente) onCreado?.(r.id)
    } catch (e) {
      avisarError(esConflictoVersion(e) ? new Error('Otra persona modificó este cliente. Cierra y vuelve a abrir para ver los cambios.') : e)
    }
  }

  return (
    <Modal
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={cliente ? 'Editar cliente' : 'Nuevo cliente'}
      pie={
        <>
          <button className="btn btn-outline" onClick={onCerrar}>Cancelar</button>
          <button className="btn btn-primary" type="submit" form="form-cliente" disabled={guardar.isPending}>
            Guardar
          </button>
        </>
      }
    >
      <form id="form-cliente" onSubmit={handleSubmit(enviar)} className="grid sm:grid-cols-2 gap-4">
        <Campo etiqueta="Nombre *" error={formState.errors.nombre?.message} className="sm:col-span-2">
          <input className="input" {...register('nombre')} autoFocus />
        </Campo>
        <Campo etiqueta="Sector">
          <select className="input" {...register('sector')}>
            <option value="">—</option>
            {cat.porTipo('sector').map((s) => (
              <option key={s.codigo} value={s.codigo}>{s.etiqueta}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Estado">
          <select className="input" {...register('estado')}>
            {cat.porTipo('estado_cliente').map((s) => (
              <option key={s.codigo} value={s.codigo}>{s.etiqueta}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Gestor">
          <select className="input" {...register('gestor_id')}>
            <option value="">—</option>
            {equipo.map((m) => (
              <option key={m.id} value={m.id}>{m.nombre}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Área principal">
          <select className="input" {...register('area')}>
            <option value="">Ambas</option>
            {cat.porTipo('area').map((s) => (
              <option key={s.codigo} value={s.codigo}>{s.etiqueta}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Cliente desde">
          <input className="input" type="date" {...register('desde')} />
        </Campo>
        <Campo etiqueta="Notas" className="sm:col-span-2">
          <textarea className="input min-h-20" {...register('notas')} />
        </Campo>
      </form>
    </Modal>
  )
}
