// Traduce errores de Supabase/PostgREST a mensajes en español.

interface ErrorLike {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
}

export class ErrorApp extends Error {
  code?: string
  constructor(mensaje: string, code?: string) {
    super(mensaje)
    this.code = code
  }
}

export function esConflictoVersion(e: unknown): boolean {
  return (e as ErrorLike)?.code === 'PT409'
}

export function mensajeError(e: unknown): string {
  if (!e) return 'Error desconocido'
  const err = e as ErrorLike
  switch (err.code) {
    case 'PT409':
      return 'Otra persona modificó este registro mientras lo editabas. Recarga para ver los cambios.'
    case '42501':
      return err.message?.includes('row-level security')
        ? 'No tienes permisos para realizar esta acción.'
        : (err.message ?? 'No tienes permisos para realizar esta acción.')
    case '23505':
      return 'Ya existe un registro con ese nombre.'
    case '23503':
      return 'El registro está relacionado con otro que no existe o fue eliminado.'
    case 'PGRST116':
      return 'No se encontró el registro.'
  }
  if (err.message === 'Invalid login credentials') return 'Correo o contraseña incorrectos.'
  if (err.message === 'Email not confirmed') return 'Debes confirmar tu correo antes de ingresar.'
  if (err.message?.includes('Failed to fetch')) return 'No se pudo conectar con el servidor.'
  return err.message ?? String(e)
}

/** Lanza si la respuesta de Supabase trae error; si no, devuelve data. */
export function ok<T>(res: { data: T; error: ErrorLike | null }): T {
  if (res.error) throw new ErrorApp(mensajeError(res.error), res.error.code)
  return res.data
}
