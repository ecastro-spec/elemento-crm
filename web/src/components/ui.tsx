import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { ColorTag } from '../lib/tipos'
import { colorDe, iniciales } from '../lib/format'
import { mensajeError } from '../lib/errores'

export function Cargando({ pantallaCompleta, texto = 'Cargando…' }: { pantallaCompleta?: boolean; texto?: string }) {
  return (
    <div
      role="status"
      className={`flex items-center justify-center gap-3 text-faint text-sm ${pantallaCompleta ? 'min-h-screen' : 'py-12'}`}
    >
      <span
        className="inline-block w-4 h-4 rounded-full border-2 animate-spin"
        style={{ borderColor: 'var(--surface3)', borderTopColor: 'var(--gold)' }}
      />
      {texto}
    </div>
  )
}

export function ErrorCaja({ error, reintentar }: { error: unknown; reintentar?: () => void }) {
  return (
    <div role="alert" className="p-4 rounded-lg text-sm flex items-center justify-between gap-4" style={{ background: 'var(--red-dim)', color: 'var(--red)' }}>
      <span>{mensajeError(error)}</span>
      {reintentar && (
        <button className="btn btn-sm btn-outline" onClick={reintentar}>
          Reintentar
        </button>
      )}
    </div>
  )
}

export function Vacio({ children }: { children: ReactNode }) {
  return <div className="py-12 text-center text-faint text-sm">{children}</div>
}

export function Tag({ color, children }: { color?: ColorTag | null; children: ReactNode }) {
  return <span className={`tag tag-${color ?? 'gray'}`}>{children}</span>
}

const VAR_COLOR: Record<ColorTag, string> = {
  gold: 'var(--gold)',
  green: 'var(--green)',
  blue: 'var(--blue)',
  red: 'var(--red)',
  amber: 'var(--amber)',
  gray: 'var(--gray)',
}
export const cssColor = (c: ColorTag | null | undefined) => VAR_COLOR[c ?? 'gray']

export function Punto({ color }: { color?: ColorTag | null }) {
  return <span className="inline-block w-[7px] h-[7px] rounded-full shrink-0" style={{ background: cssColor(color) }} />
}

export function KpiCard({
  etiqueta,
  valor,
  sub,
  color = 'gold',
}: {
  etiqueta: string
  valor: ReactNode
  sub?: ReactNode
  color?: ColorTag
}) {
  return (
    <div className="kpi-card" style={{ ['--kpi-color' as string]: cssColor(color) }}>
      <div className="label-mono mb-3">{etiqueta}</div>
      <div className="kpi-value mb-2">{valor}</div>
      {sub && <div className="text-[11.5px] text-faint">{sub}</div>}
    </div>
  )
}

export function Avatar({ nombre, tam = 28 }: { nombre: string | null | undefined; tam?: number }) {
  return (
    <span
      title={nombre ?? undefined}
      className="inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0"
      style={{ width: tam, height: tam, fontSize: tam * 0.38, background: colorDe(nombre ?? '?') }}
    >
      {iniciales(nombre)}
    </span>
  )
}

export function Barra({ valor, color = 'gold' }: { valor: number; color?: ColorTag }) {
  return (
    <div className="barra w-full" role="progressbar" aria-valuenow={valor} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.min(100, Math.max(0, valor))}%`, background: cssColor(color) }} />
    </div>
  )
}

export function Card({
  titulo,
  acciones,
  children,
  className = '',
  sinPadding,
}: {
  titulo?: ReactNode
  acciones?: ReactNode
  children: ReactNode
  className?: string
  sinPadding?: boolean
}) {
  return (
    <section className={`card ${className}`}>
      {(titulo || acciones) && (
        <header className="card-header">
          {titulo && <h2 className="card-title">{titulo}</h2>}
          {acciones && <div className="flex items-center gap-2 flex-wrap">{acciones}</div>}
        </header>
      )}
      <div className={sinPadding ? '' : 'p-5'}>{children}</div>
    </section>
  )
}

export function Modal({
  abierto,
  titulo,
  onCerrar,
  children,
  pie,
  ancho = 520,
}: {
  abierto: boolean
  titulo: ReactNode
  onCerrar: () => void
  children: ReactNode
  pie?: ReactNode
  ancho?: number
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const idTitulo = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    if (!abierto && d.open) d.close()
  }, [abierto])

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        e.preventDefault()
        onCerrar()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onCerrar()
      }}
      className="m-auto p-0 rounded-2xl border border-line bg-surface text-ink backdrop:bg-black/40 backdrop:backdrop-blur-sm w-[calc(100%-32px)]"
      style={{ maxWidth: ancho, animation: abierto ? 'slideUp .25s ease' : undefined }}
    >
      {abierto && (
        <div className="flex flex-col max-h-[85vh]">
          <header className="flex items-center justify-between px-6 py-4 border-b border-line">
            <h2 id={idTitulo} className="text-lg font-semibold">
              {titulo}
            </h2>
            <button className="text-faint hover:text-ink text-xl leading-none" onClick={onCerrar} aria-label="Cerrar">
              ×
            </button>
          </header>
          <div className="px-6 py-5 overflow-y-auto">{children}</div>
          {pie && <footer className="flex justify-end gap-2 px-6 py-4 border-t border-line">{pie}</footer>}
        </div>
      )}
    </dialog>
  )
}

export function Campo({
  etiqueta,
  error,
  children,
  className = '',
}: {
  etiqueta: string
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="label-mono">{etiqueta}</span>
      {children}
      {error && <span className="text-xs" style={{ color: 'var(--red)' }}>{error}</span>}
    </label>
  )
}

export function Encabezado({ titulo, sub, acciones }: { titulo: ReactNode; sub?: ReactNode; acciones?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="text-[26px] font-bold leading-tight">{titulo}</h1>
        {sub && <p className="text-faint italic font-light">{sub}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  )
}
