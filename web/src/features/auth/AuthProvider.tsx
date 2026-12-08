import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { ok } from '../../lib/errores'
import type { Perfil } from '../../lib/tipos'

interface AuthCtx {
  session: Session | null
  perfil: Perfil | null
  cargando: boolean
  esAdmin: boolean
  puedeEditar: boolean
  /** Motivo del último cierre de sesión automático (para mostrarlo en el login). */
  motivoSalida: string | null
  salir: (motivo?: string) => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

const MINUTOS_INACTIVIDAD = Number(import.meta.env.VITE_INACTIVIDAD_MINUTOS ?? 30) || 30
const CLAVE_ACTIVIDAD = 'elemento:ultima-actividad'

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [iniciando, setIniciando] = useState(true)
  const [motivoSalida, setMotivoSalida] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setIniciando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSession(s)
      if (!s) qc.clear()
    })
    return () => data.subscription.unsubscribe()
  }, [qc])

  const userId = session?.user.id
  const perfilQ = useQuery({
    queryKey: ['perfil', userId],
    enabled: !!userId,
    queryFn: async () =>
      ok(await supabase.from('profiles').select('*').eq('id', userId!).maybeSingle()) as Perfil | null,
  })

  const salir = useCallback(async (motivo?: string) => {
    setMotivoSalida(motivo ?? null)
    await supabase.auth.signOut()
  }, [])

  // ── Cierre automático por inactividad (compartido entre pestañas) ──
  useEffect(() => {
    if (!session) return
    const marcar = () => {
      try {
        localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now()))
      } catch {
        /* almacenamiento no disponible */
      }
    }
    marcar()
    const eventos = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const
    let ultimo = 0
    const alActuar = () => {
      const ahora = Date.now()
      if (ahora - ultimo > 15_000) {
        ultimo = ahora
        marcar()
      }
    }
    eventos.forEach((e) => window.addEventListener(e, alActuar, { passive: true }))
    const intervalo = window.setInterval(() => {
      let ultima = Date.now()
      try {
        ultima = Number(localStorage.getItem(CLAVE_ACTIVIDAD)) || Date.now()
      } catch {
        /* ignorar */
      }
      if (Date.now() - ultima > MINUTOS_INACTIVIDAD * 60_000) {
        void salir(`Tu sesión se cerró tras ${MINUTOS_INACTIVIDAD} minutos de inactividad.`)
      }
    }, 30_000)
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, alActuar))
      window.clearInterval(intervalo)
    }
  }, [session, salir])

  const perfil = perfilQ.data ?? null
  const valor = useMemo<AuthCtx>(
    () => ({
      session,
      perfil,
      cargando: iniciando || (!!userId && perfilQ.isLoading),
      esAdmin: perfil?.estado === 'activo' && perfil.rol === 'admin',
      puedeEditar: perfil?.estado === 'activo' && (perfil.rol === 'admin' || perfil.rol === 'consultor'),
      motivoSalida,
      salir,
    }),
    [session, perfil, iniciando, userId, perfilQ.isLoading, motivoSalida, salir],
  )

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return c
}
