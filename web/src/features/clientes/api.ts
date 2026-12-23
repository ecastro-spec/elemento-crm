import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { ok } from '../../lib/errores'
import type { Cliente, ClienteServicio, Contacto, Objetivo, Pilar } from '../../lib/tipos'

export type ObjetivoConPilares = Objetivo & { pilares: Pilar[] }

/** Objetivos del cliente con sus pilares (sin eliminados), ordenados. */
export function useEstructura(clienteId: string | undefined) {
  return useQuery({
    queryKey: ['estructura', clienteId],
    enabled: !!clienteId,
    queryFn: async () => {
      const data = ok(
        await supabase
          .from('objetivos')
          .select('*, pilares(*)')
          .eq('cliente_id', clienteId!)
          .is('deleted_at', null)
          .is('pilares.deleted_at', null)
          .order('orden')
          .order('created_at'),
      ) as ObjetivoConPilares[]
      for (const o of data) o.pilares.sort((a, b) => a.orden - b.orden || a.created_at.localeCompare(b.created_at))
      return data
    },
  })
}

export function useCliente(id: string | undefined) {
  return useQuery({
    queryKey: ['cliente', id],
    enabled: !!id,
    queryFn: async () => ok(await supabase.from('clientes').select('*').eq('id', id!).single()) as Cliente,
  })
}

export function useContactos(clienteId: string | undefined) {
  return useQuery({
    queryKey: ['contactos', clienteId],
    enabled: !!clienteId,
    queryFn: async () =>
      ok(
        await supabase.from('contactos').select('*').eq('cliente_id', clienteId!).is('deleted_at', null).order('nombre'),
      ) as Contacto[],
  })
}

export function useServicios(clienteId: string | undefined) {
  return useQuery({
    queryKey: ['servicios', clienteId],
    enabled: !!clienteId,
    queryFn: async () =>
      ok(await supabase.from('cliente_servicios').select('*').eq('cliente_id', clienteId!).is('deleted_at', null)) as ClienteServicio[],
  })
}

type Tabla = 'clientes' | 'objetivos' | 'pilares' | 'contactos' | 'cliente_servicios' | 'actividad_detalle' | 'acuerdos'

/**
 * Guardar genérico (insert si no hay id; update si lo hay).
 * Si se pasa version se aplica bloqueo optimista.
 */
export function useGuardar(tabla: Tabla, invalidar: unknown[][]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, version, datos }: { id?: string; version?: number; datos: Record<string, unknown> }) => {
      if (!id) return ok(await supabase.from(tabla).insert(datos).select().single())
      const cambios = version === undefined ? datos : { ...datos, version }
      return ok(await supabase.from(tabla).update(cambios).eq('id', id).select().single())
    },
    onSettled: () => Promise.all(invalidar.map((k) => qc.invalidateQueries({ queryKey: k }))),
  })
}

/** Borrado lógico (solo admin; la base de datos lo valida). */
export function useEliminar(tabla: Tabla | 'acciones', invalidar: unknown[][]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      ok(await supabase.from(tabla).update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single()),
    onSettled: () => Promise.all(invalidar.map((k) => qc.invalidateQueries({ queryKey: k }))),
  })
}
