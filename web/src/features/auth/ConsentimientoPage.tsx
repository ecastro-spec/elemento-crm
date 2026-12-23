import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { ok } from '../../lib/errores'
import { Cargando, ErrorCaja } from '../../components/ui'

/** Supabase Auth envía aquí al usuario cuando una app (Claude) pide conectarse. */
export function ConsentimientoPage() {
  const id = useSearchParams()[0].get('authorization_id') ?? ''
  const pedido = useQuery({
    queryKey: ['oauth', id],
    enabled: !!id,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => ok(await supabase.auth.oauth.getAuthorizationDetails(id)),
  })
  const decidir = useMutation({
    mutationFn: async (permitir: boolean) =>
      ok(await supabase.auth.oauth[permitir ? 'approveAuthorization' : 'denyAuthorization'](id, { skipBrowserRedirect: true })),
    onSuccess: (r) => r && window.location.assign(r.redirect_url),
  })

  const datos = pedido.data
  // Sin authorization_id: el usuario ya había dado permiso antes.
  const yaPermitido = datos && !('authorization_id' in datos) ? datos.redirect_url : null
  useEffect(() => {
    if (yaPermitido) window.location.assign(yaPermitido)
  }, [yaPermitido])

  if (pedido.isLoading || yaPermitido) return <Cargando pantallaCompleta />

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="card p-6 w-full max-w-md flex flex-col gap-4">
        {!datos || !('authorization_id' in datos) ? (
          <ErrorCaja error={pedido.error ?? { message: 'El enlace de conexión no es válido. Vuelve a conectar desde Claude.' }} />
        ) : (
          <>
            <h1 className="text-xl font-semibold">¿Conectar {datos.client.name} con el CRM?</h1>
            <div className="text-sm">
              <p className="mb-2">
                Podrá <strong>enviar borradores de reuniones</strong> en nombre de {datos.user.email}. Nada se registra hasta que lo apruebes en el CRM.
              </p>
              <p className="text-dim">No podrá ver ni modificar clientes, acciones ni reportes.</p>
            </div>
            <p className="text-sm text-dim">
              Al permitir, volverás a <strong>{new URL(datos.redirect_uri).host}</strong>. Si no iniciaste esta conexión, pulsa Cancelar.
            </p>
            {decidir.error && <ErrorCaja error={decidir.error} />}
            <div className="flex justify-end gap-2">
              <button className="btn btn-outline" disabled={decidir.isPending || decidir.isSuccess} onClick={() => decidir.mutate(false)}>
                Cancelar
              </button>
              <button className="btn btn-primary" disabled={decidir.isPending || decidir.isSuccess} onClick={() => decidir.mutate(true)}>
                Permitir
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
