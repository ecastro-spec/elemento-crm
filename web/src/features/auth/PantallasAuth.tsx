import { useState, type FormEvent } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { mensajeError } from '../../lib/errores'
import { Cargando } from '../../components/ui'
import { useAuth } from './AuthProvider'

/** Protege las rutas internas: requiere sesión y perfil activo. */
export function RequiereSesion() {
  const { session, perfil, cargando } = useAuth()
  const { pathname, search } = useLocation()
  if (cargando) return <Cargando pantallaCompleta />
  if (!session) return <Navigate to="/login" replace state={{ volver: pathname + search }} />
  if (!perfil || perfil.estado !== 'activo') return <Pendiente />
  return <Outlet />
}

export function RequiereAdmin() {
  const { esAdmin } = useAuth()
  return esAdmin ? <Outlet /> : <Navigate to="/" replace />
}

function Pendiente() {
  const { perfil, salir } = useAuth()
  const suspendido = perfil?.estado === 'suspendido'
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="card p-8 max-w-md text-center">
        <h1 className="text-xl font-semibold mb-2">{suspendido ? 'Acceso suspendido' : 'Acceso pendiente de aprobación'}</h1>
        <p className="text-dim text-sm mb-6">
          {suspendido
            ? 'Tu cuenta fue suspendida. Contacta a un administrador de Elemento.'
            : 'Tu cuenta fue creada. Un administrador debe aprobarla y asignarte un rol antes de que puedas ingresar.'}
        </p>
        <p className="label-mono mb-6">{perfil?.email}</p>
        <button className="btn btn-outline" onClick={() => salir()}>
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}

/** Destino del enlace de recuperación: permite fijar una nueva contraseña. */
export function RestablecerPage() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    setEnviando(false)
    if (error) setError(mensajeError(error))
    else navigate('/', { replace: true })
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={enviar} className="card p-6 w-full max-w-sm flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Nueva contraseña</h1>
        {!session && <p className="text-sm text-dim">Abre esta página desde el enlace que recibiste por correo.</p>}
        {error && <p role="alert" className="text-sm" style={{ color: 'var(--red)' }}>{error}</p>}
        <input
          className="input"
          type="password"
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
        />
        <button className="btn btn-primary" disabled={!session || enviando}>
          Guardar contraseña
        </button>
      </form>
    </div>
  )
}
