import { useEffect } from 'react'
import { FiltrosBar, useFiltrosURL } from './FiltrosBar'
import { DetalleActividad } from './DetalleActividad'
import { useReporte } from './api'
import { useCatalogos, useClientes, useEquipo } from '../../hooks/datos'
import { Barra, Card, Cargando, Encabezado, ErrorCaja, KpiCard, Tag, Vacio } from '../../components/ui'
import { fechaReal, fraseActividad, resumirReporte, type Conteo } from '../../lib/actividad'
import { fecha, hoyISO } from '../../lib/format'

export function ReportesPage() {
  const [filtros, setFiltros] = useFiltrosURL()
  const cat = useCatalogos()
  const equipo = useEquipo()
  const clientes = useClientes()
  const { desde, hasta } = filtros
  const sinPeriodo = !desde && !hasta

  // Un reporte siempre tiene período: por defecto, el mes en curso.
  useEffect(() => {
    if (sinPeriodo) setFiltros({ ...filtros, desde: `${hoyISO().slice(0, 8)}01`, hasta: hoyISO() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sinPeriodo])

  const estados = cat.porTipo('estado_accion', true)
  const completas = estados.filter((e) => e.meta.completa).map((e) => e.codigo)
  const canceladas = estados.filter((e) => e.meta.cancelada).map((e) => e.codigo)
  const q = useReporte(filtros, completas)

  const nombreCliente = (id: string) => clientes.data?.find((c) => c.id === id)?.nombre ?? 'Cliente no disponible'
  const nombrePersona = (id: string) => (id ? (equipo.data?.find((m) => m.id === id)?.nombre ?? 'Persona no disponible') : 'Sin responsable')
  const periodo = desde && hasta ? `${fecha(desde)} al ${fecha(hasta)}` : desde ? `Desde el ${fecha(desde)}` : `Hasta el ${fecha(hasta)}`
  const alcance = [
    filtros.clientes.length ? filtros.clientes.map(nombreCliente).join(', ') : 'Todos los clientes',
    filtros.area && (filtros.area === '_sin' ? 'Sin área' : cat.etiqueta('area', filtros.area)),
    filtros.responsable && nombrePersona(filtros.responsable),
    filtros.tipo && cat.etiqueta('tipo_actividad', filtros.tipo),
  ].filter(Boolean).join(' · ')

  function exportarPDF() {
    // El navegador usa el título de la página como nombre del archivo.
    const titulo = document.title
    window.addEventListener('afterprint', () => { document.title = titulo }, { once: true })
    document.title = `Reporte de actividades - ${alcance} - ${periodo}`
    window.print()
  }

  const error = q.error ?? cat.error ?? equipo.error ?? clientes.error
  const listo = q.data && equipo.data && clientes.data
  const r = q.data && resumirReporte(q.data.filas, completas, canceladas)
  const abiertos = q.data?.filas.flatMap((a) => a.acuerdos.filter((x) => x.estado === 'abierto').map((x) => ({ ...x, actividad: a }))) ?? []

  return (
    <div className="vista">
      <div className="print:hidden">
        <Encabezado
          titulo="Reportes"
          sub="Lo que se hizo, se acordó y quedó pendiente"
          acciones={<button className="btn btn-primary" onClick={exportarPDF} disabled={!listo || q.isFetching}>Exportar a PDF</button>}
        />
        <FiltrosBar ocultar={['q', 'mes', 'estados', 'vencidas']} />
      </div>
      <header className="hidden print:block mb-6">
        <img src="/logo-elemento.png" alt="Elemento" className="h-7 mb-4" />
        <h1 className="text-[26px] font-bold leading-tight">Reporte de actividades</h1>
        <p className="text-dim">{alcance}</p>
        <p className="text-dim">{periodo}</p>
      </header>

      {error ? (
        <ErrorCaja error={error} reintentar={() => [q, equipo, clientes].forEach((x) => void x.refetch())} />
      ) : !listo || !r ? (
        <Cargando />
      ) : q.data.filas.length === 0 ? (
        <Card><Vacio>No hay actividades completadas en este período.</Vacio></Card>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-4">
            <KpiCard etiqueta="Actividades" valor={r.actividades} sub={`Reuniones: ${r.reuniones} · Tareas derivadas, aparte: ${r.tareasHechas}`} color="gold" />
            <KpiCard etiqueta="Acuerdos" valor={r.acuerdos.total} sub={`${r.acuerdos.cumplidos} cumplidos`} color="green" />
            <KpiCard etiqueta="Compromisos cliente" valor={r.compromisos.total} sub={`${r.compromisos.cumplidos} cumplidos`} color="blue" />
            <KpiCard etiqueta="Tareas generadas" valor={r.generadas.total} sub={`${r.generadas.cumplidas} completadas`} color="amber" />
          </div>

          <div className="grid lg:grid-cols-2 print:grid-cols-2 gap-5 items-start">
            <Tabla titulo="Por tipo de actividad" filas={r.porTipo} nombre={(c) => cat.etiqueta('tipo_actividad', c)} />
            <Tabla titulo="Por persona" filas={r.porPersona} nombre={nombrePersona} nota="Una actividad cuenta para cada participante." />
            {r.porCliente.length > 1 && <Tabla titulo="Por cliente" filas={r.porCliente} nombre={nombreCliente} />}
          </div>

          {abiertos.length > 0 && (
            <Card titulo={`Acuerdos y compromisos abiertos (${abiertos.length})`} sinPadding>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="tabla">
                  <thead><tr><th>Descripción</th><th>Tipo</th><th>Cliente</th><th>Fecha límite</th></tr></thead>
                  <tbody>
                    {abiertos.map((x) => (
                      <tr key={x.id} className="break-inside-avoid">
                        <td className="whitespace-pre-line">{x.descripcion}</td>
                        <td>{x.tipo === 'acuerdo' ? 'Acuerdo' : 'Compromiso del cliente'}</td>
                        <td>{x.actividad.cliente?.nombre}</td>
                        <td className={x.fecha_limite && x.fecha_limite < hoyISO() ? 'text-bad' : ''}>{fecha(x.fecha_limite)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card titulo="Detalle de actividades" className="print:border-0">
            <ol className="flex flex-col gap-6">
              {q.data.filas.map((a) => (
                <li key={a.id} className="border-l-2 border-line pl-4 flex flex-col gap-3 break-inside-avoid">
                  <div>
                    <span className="label-mono mr-2">{fecha(fechaReal(a))}</span>
                    <span className="font-semibold mr-2">
                      {fraseActividad(a, equipo.data, q.data.contactos, cat.etiqueta('tipo_actividad', a.tipo_actividad))}
                    </span>
                    <Tag color={cat.buscar('tipo_actividad', a.tipo_actividad)?.color}>{cat.etiqueta('tipo_actividad', a.tipo_actividad)}</Tag>{' '}
                    {a.origen_id && <Tag>Tarea derivada</Tag>}
                    <span className="block text-sm text-dim">{[a.cliente?.nombre, a.tema].filter(Boolean).join(' · ')}</span>
                  </div>
                  <DetalleActividad actividad={a} equipo={equipo.data} contactos={q.data.contactos} />
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}
    </div>
  )
}

function Tabla({ titulo, filas, nombre, nota }: { titulo: string; filas: Conteo[]; nombre: (clave: string) => string; nota?: string }) {
  const max = Math.max(...filas.map((f) => f.actividades), 1)
  return (
    <Card titulo={titulo} sinPadding className="break-inside-avoid">
      <table className="tabla">
        <thead><tr><th>Nombre</th><th className="w-1/4" aria-hidden /><th>Actividades</th><th>Tareas</th></tr></thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave}>
              <td>{nombre(f.clave)}</td>
              <td aria-hidden><Barra valor={(100 * f.actividades) / max} /></td>
              <td className="tabular-nums">{f.actividades}</td>
              <td className="tabular-nums">{f.tareas}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {nota && <p className="text-xs text-faint px-3 py-2">{nota}</p>}
    </Card>
  )
}
