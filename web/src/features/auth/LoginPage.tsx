import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase, configuracionFaltante } from '../../lib/supabase'
import { mensajeError } from '../../lib/errores'
import { useAuth } from './AuthProvider'

type Modo = 'ingresar' | 'registrarse' | 'recuperar'
const DOMINIO = 'elemento.la'

export function LoginPage() {
  const { session, motivoSalida } = useAuth()
  const [modo, setModo] = useState<Modo>('ingresar')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(motivoSalida)
  const [enviando, setEnviando] = useState(false)

  if (session) return <Navigate to="/" replace />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setAviso(null)
    const correo = email.trim().toLowerCase()
    if (modo !== 'ingresar' && !correo.endsWith('@' + DOMINIO)) {
      setError(`Solo se permiten correos @${DOMINIO}.`)
      return
    }
    setEnviando(true)
    try {
      if (modo === 'ingresar') {
        const { error } = await supabase.auth.signInWithPassword({ email: correo, password })
        if (error) throw error
      } else if (modo === 'registrarse') {
        if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.')
        const { error } = await supabase.auth.signUp({
          email: correo,
          password,
          options: { data: { full_name: nombre.trim() }, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        setAviso('Cuenta creada. Revisa tu correo para confirmarla; luego un administrador debe aprobar tu acceso.')
        setModo('ingresar')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(correo, {
          redirectTo: `${window.location.origin}/restablecer`,
        })
        if (error) throw error
        setAviso('Si el correo existe, recibirás un enlace para restablecer la contraseña.')
        setModo('ingresar')
      }
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  async function oauth(provider: 'google' | 'azure') {
    setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
        scopes: provider === 'azure' ? 'email' : undefined,
        queryParams: provider === 'google' ? { hd: DOMINIO, prompt: 'select_account' } : undefined,
      },
    })
    if (error) setError(mensajeError(error))
  }

  const titulos: Record<Modo, string> = {
    ingresar: 'Ingresar',
    registrarse: 'Crear cuenta',
    recuperar: 'Recuperar contraseña',
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--sidebar)' }}>
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <img src="/logo-elemento.png" alt="Elemento" className="w-40" style={{ filter: 'brightness(0) invert(1)', opacity: 0.92 }} />
          <div className="label-mono mt-2" style={{ color: 'rgba(255,255,255,.35)' }}>
            Corporate &amp; Public Affairs
          </div>
        </div>

        <div className="card p-6" style={{ animation: 'slideUp .3s ease' }}>
          <h1 className="text-xl font-semibold mb-4">{titulos[modo]}</h1>

          {configuracionFaltante && (
            <p className="tag tag-red mb-4 whitespace-normal">
              Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en web/.env.local
            </p>
          )}
          {aviso && <p className="text-sm mb-4 p-3 rounded-lg" style={{ background: 'var(--gold-dim)', color: 'var(--blue)' }}>{aviso}</p>}
          {error && <p role="alert" className="text-sm mb-4 p-3 rounded-lg" style={{ background: 'var(--red-dim)', color: 'var(--red)' }}>{error}</p>}

          <form onSubmit={enviar} className="flex flex-col gap-3">
            {modo === 'registrarse' && (
              <label className="flex flex-col gap-1">
                <span className="label-mono">Nombre completo</span>
                <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} required autoComplete="name" />
              </label>
            )}
            <label className="flex flex-col gap-1">
              <span className="label-mono">Correo</span>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder={`nombre@${DOMINIO}`}
              />
            </label>
            {modo !== 'recuperar' && (
              <label className="flex flex-col gap-1">
                <span className="label-mono">Contraseña</span>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={modo === 'registrarse' ? 8 : undefined}
                  autoComplete={modo === 'registrarse' ? 'new-password' : 'current-password'}
                />
              </label>
            )}
            <button className="btn btn-primary mt-2" disabled={enviando || configuracionFaltante}>
              {enviando ? 'Enviando…' : titulos[modo]}
            </button>
          </form>

          {modo === 'ingresar' && (
            <>
              <div className="flex items-center gap-3 my-4">
                <hr className="flex-1 border-line" />
                <span className="label-mono">o</span>
                <hr className="flex-1 border-line" />
              </div>
              <div className="flex flex-col gap-2">
                <button type="button" className="btn btn-outline" onClick={() => oauth('google')} disabled={configuracionFaltante}>
                  Continuar con Google
                </button>
                <button type="button" className="btn btn-outline" onClick={() => oauth('azure')} disabled={configuracionFaltante}>
                  Continuar con Microsoft
                </button>
              </div>
            </>
          )}

          <div className="flex justify-between mt-5 text-sm">
            {modo === 'ingresar' ? (
              <>
                <button type="button" className="text-accent hover:underline" onClick={() => setModo('registrarse')}>
                  Crear cuenta
                </button>
                <button type="button" className="text-dim hover:underline" onClick={() => setModo('recuperar')}>
                  ¿Olvidaste tu contraseña?
                </button>
              </>
            ) : (
              <button type="button" className="text-accent hover:underline" onClick={() => setModo('ingresar')}>
                ← Volver a ingresar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
