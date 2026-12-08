import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CAMPOS_IMPORT, convertirFilas, leerLibro, sugerirMapeo, type Hoja, type Mapeo } from '../../lib/importExcel'
import { useCatalogos } from '../../hooks/datos'
import { useMutacionesAcciones } from './api'
import { useToast } from '../../components/Toast'
import { Card, Encabezado } from '../../components/ui'
import { mensajeError } from '../../lib/errores'

type Resultado = Record<'clientes' | 'objetivos' | 'pilares' | 'equipo' | 'acciones', number>

export function ImportarPage() {
  const cat = useCatalogos()
  const { importar } = useMutacionesAcciones()
  const { avisar } = useToast()
  const [archivo, setArchivo] = useState<string | null>(null)
  const [hojas, setHojas] = useState<Hoja[]>([])
  const [hojaIdx, setHojaIdx] = useState(0)
  const [mapeo, setMapeo] = useState<Mapeo>({})
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [soloErrores, setSoloErrores] = useState(false)

  const hoja = hojas[hojaIdx]
  const filas = useMemo(() => (hoja ? convertirFilas(hoja, mapeo, cat.todos) : []), [hoja, mapeo, cat.todos])
  const conError = filas.filter((f) => f.errores.length)
  const faltanRequeridos = CAMPOS_IMPORT.filter((c) => 'requerido' in c && c.requerido && mapeo[c.campo] === undefined)

  async function leer(file: File) {
    setError(null)
    setResultado(null)
    try {
      const libro = leerLibro(await file.arrayBuffer())
      const idx = Math.max(0, libro.findIndex((h) => h.encabezados.length > 0))
      setArchivo(file.name)
      setHojas(libro)
      setHojaIdx(idx)
      setMapeo(sugerirMapeo(libro[idx]?.encabezados ?? []))
    } catch (e) {
      setError(`No se pudo leer el archivo: ${mensajeError(e)}`)
    }
  }

  function cambiarHoja(i: number) {
    setHojaIdx(i)
    setMapeo(sugerirMapeo(hojas[i]?.encabezados ?? []))
  }

  async function confirmar() {
    setError(null)
    try {
      const r = await importar.mutateAsync(filas.map((f) => f.datos))
      setResultado(r)
      avisar(`Importadas ${r.acciones} acciones`)
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const reiniciar = () => {
    setArchivo(null)
    setHojas([])
    setMapeo({})
    setResultado(null)
    setError(null)
  }

  return (
    <div className="vista">
      <Encabezado titulo="Importar acciones" sub="Desde Excel o CSV: clientes, objetivos, pilares y acciones" />

      {error && (
        <div role="alert" className="p-4 rounded-lg text-sm mb-4" style={{ background: 'var(--red-dim)', color: 'var(--red)' }}>
          {error}
        </div>
      )}

      {resultado ? (
        <Card titulo="Importación completada">
          <ul className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-6">
            {Object.entries(resultado).map(([k, v]) => (
              <li key={k} className="kpi-card">
                <div className="label-mono mb-2">{k === 'equipo' ? 'responsables nuevos' : `${k} nuevos`.replace('acciones nuevos', 'acciones')}</div>
                <div className="kpi-value text-3xl">{v}</div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Link className="btn btn-primary" to="/acciones">Ver acciones</Link>
            <Link className="btn btn-outline" to="/">Ir al dashboard</Link>
            <button className="btn btn-outline" onClick={reiniciar}>Importar otro archivo</button>
          </div>
        </Card>
      ) : !hoja ? (
        <Card titulo="1. Elegir archivo">
          <label
            className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-line2 rounded-xl py-14 cursor-pointer hover:border-accent"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const f = e.dataTransfer.files[0]
              if (f) void leer(f)
            }}
          >
            <span className="text-3xl" aria-hidden>⇪</span>
            <span className="font-medium">Arrastra el archivo o haz clic para elegirlo</span>
            <span className="text-faint text-sm">.xlsx, .xls o .csv · la primera fila con 3+ columnas se toma como encabezado</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
          </label>
          <p className="text-sm text-dim mt-4">
            Los clientes, objetivos, pilares y responsables se buscan por nombre (sin distinguir mayúsculas) y se crean si no existen.
            La importación es atómica: si una fila falla, no se guarda nada.
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          <Card
            titulo={`2. Columnas · ${archivo}`}
            acciones={
              <>
                {hojas.length > 1 && (
                  <select className="input input-sm w-auto" value={hojaIdx} onChange={(e) => cambiarHoja(Number(e.target.value))} aria-label="Hoja">
                    {hojas.map((h, i) => (
                      <option key={h.nombre} value={i}>{h.nombre}</option>
                    ))}
                  </select>
                )}
                <button className="btn btn-sm btn-outline" onClick={reiniciar}>Cambiar archivo</button>
              </>
            }
          >
            <p className="text-sm text-dim mb-4">Revisa qué columna del Excel corresponde a cada campo. Se sugirieron según los encabezados.</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {CAMPOS_IMPORT.map((c) => (
                <label key={c.campo} className="flex flex-col gap-1">
                  <span className="label-mono">
                    {c.etiqueta}
                    {'requerido' in c && c.requerido ? ' *' : ''}
                  </span>
                  <select
                    className="input"
                    value={mapeo[c.campo] ?? ''}
                    onChange={(e) => setMapeo({ ...mapeo, [c.campo]: e.target.value === '' ? undefined : Number(e.target.value) })}
                  >
                    <option value="">— No importar —</option>
                    {hoja.encabezados.map((h, i) => (
                      <option key={i} value={i}>{h || `Columna ${i + 1}`}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {mapeo.tipo_actividad === undefined && (
              <p className="text-sm mt-4 p-3 rounded-lg" style={{ background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                Sin columna de tipo de actividad, todas las acciones se importan como “Gestión”. Las reuniones se identifican solo por
                este campo explícito (no por palabras clave), así que conviene mapearlo.
              </p>
            )}
          </Card>

          <Card
            titulo={`3. Vista previa · ${filas.length} filas`}
            sinPadding
            acciones={
              conError.length > 0 && (
                <>
                  <span className="tag tag-red">{conError.length} con errores</span>
                  <button className="chip" aria-pressed={soloErrores} onClick={() => setSoloErrores(!soloErrores)}>
                    Solo errores
                  </button>
                </>
              )
            }
          >
            <div className="overflow-x-auto max-h-[460px]">
              <table className="tabla">
                <thead className="sticky top-0 bg-surface">
                  <tr>
                    <th>Fila</th>
                    {CAMPOS_IMPORT.filter((c) => mapeo[c.campo] !== undefined).map((c) => (
                      <th key={c.campo}>{c.etiqueta}</th>
                    ))}
                    <th>Problemas</th>
                  </tr>
                </thead>
                <tbody>
                  {(soloErrores ? conError : filas).slice(0, 300).map((f) => (
                    <tr key={f.numero} style={f.errores.length ? { background: 'var(--red-dim)' } : undefined}>
                      <td className="label-mono">{f.numero}</td>
                      {CAMPOS_IMPORT.filter((c) => mapeo[c.campo] !== undefined).map((c) => (
                        <td key={c.campo} className="max-w-64 truncate" title={f.datos[c.campo]}>
                          {['estado', 'tipo_actividad', 'area'].includes(c.campo) && f.datos[c.campo]
                            ? cat.etiqueta(c.campo === 'estado' ? 'estado_accion' : (c.campo as 'tipo_actividad' | 'area'), f.datos[c.campo])
                            : (f.datos[c.campo] ?? '')}
                        </td>
                      ))}
                      <td className="text-xs" style={{ color: 'var(--red)' }}>{f.errores.join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-wrap items-center gap-3 px-5 py-4 border-t border-line">
              <span className="text-sm text-dim flex-1">
                {faltanRequeridos.length > 0
                  ? `Falta mapear: ${faltanRequeridos.map((c) => c.etiqueta).join(', ')}`
                  : conError.length > 0
                    ? 'Corrige el Excel o el mapeo: hay filas con errores.'
                    : `Listo para importar ${filas.length} acciones.`}
              </span>
              <button
                className="btn btn-primary"
                disabled={faltanRequeridos.length > 0 || conError.length > 0 || filas.length === 0 || importar.isPending}
                onClick={confirmar}
              >
                {importar.isPending ? 'Importando…' : `Importar ${filas.length} acciones`}
              </button>
            </footer>
          </Card>
        </div>
      )}
    </div>
  )
}
