import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { mensajeError } from '../lib/errores'

type Tipo = 'ok' | 'error'
interface Aviso {
  id: number
  tipo: Tipo
  texto: string
}

const Ctx = createContext<{ avisar: (texto: string, tipo?: Tipo) => void; avisarError: (e: unknown) => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([])

  const avisar = useCallback((texto: string, tipo: Tipo = 'ok') => {
    const id = Date.now() + Math.random()
    setAvisos((a) => [...a, { id, tipo, texto }])
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === 'error' ? 7000 : 3500)
  }, [])
  const avisarError = useCallback((e: unknown) => avisar(mensajeError(e), 'error'), [avisar])

  return (
    <Ctx.Provider value={{ avisar, avisarError }}>
      {children}
      <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 items-end" aria-live="polite">
        {avisos.map((a) => (
          <div
            key={a.id}
            role={a.tipo === 'error' ? 'alert' : 'status'}
            className="card px-4 py-3 text-sm max-w-sm shadow-lg"
            style={{
              animation: 'slideUp .2s ease',
              borderLeft: `3px solid ${a.tipo === 'error' ? 'var(--red)' : 'var(--green)'}`,
            }}
          >
            {a.texto}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useToast debe usarse dentro de <ToastProvider>')
  return c
}
