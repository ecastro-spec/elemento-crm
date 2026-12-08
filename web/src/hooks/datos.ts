// Hooks de datos compartidos (catálogos, equipo, clientes, realtime).
import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { ok } from '../lib/errores'
import type { Catalogo, Cliente, Miembro, TipoCatalogo } from '../lib/tipos'

export function useCatalogos() {
  const q = useQuery({
    queryKey: ['catalogos'],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      ok(await supabase.from('catalogos').select('*').is('deleted_at', null).order('tipo').order('orden')) as Catalogo[],
  })

  const api = useMemo(() => {
    const todos = q.data ?? []
    const porTipo = (tipo: TipoCatalogo, incluirInactivos = false) =>
      todos.filter((c) => c.tipo === tipo && (incluirInactivos || c.activo))
    const buscar = (tipo: TipoCatalogo, codigo: string | null | undefined) =>
      codigo ? todos.find((c) => c.tipo === tipo && c.codigo === codigo) : undefined
    return {
      todos,
      porTipo,
      buscar,
      etiqueta: (tipo: TipoCatalogo, codigo: string | null | undefined) =>
        buscar(tipo, codigo)?.etiqueta ?? codigo ?? '—',
      /** Estados a los que se puede pasar desde `actual` (incluye el actual). */
      estadosSiguientes: (actual: string) => {
        const estados = porTipo('estado_accion')
        const sig = buscar('estado_accion', actual)?.meta.siguientes
        return sig ? estados.filter((e) => e.codigo === actual || sig.includes(e.codigo)) : estados
      },
    }
  }, [q.data])

  return { ...api, cargando: q.isLoading, error: q.error }
}

export function useEquipo() {
  return useQuery({
    queryKey: ['equipo'],
    staleTime: 60_000,
    queryFn: async () =>
      ok(await supabase.from('equipo').select('*').is('deleted_at', null).order('nombre')) as Miembro[],
  })
}

export function useClientes() {
  return useQuery({
    queryKey: ['clientes'],
    queryFn: async () =>
      ok(await supabase.from('clientes').select('*').is('deleted_at', null).order('nombre')) as Cliente[],
  })
}

/**
 * Edición compartida: escucha cambios en las tablas indicadas e invalida
 * las consultas relacionadas para que todos vean los datos al día.
 */
export function useRealtime(tablas: string[], claves: string[][]) {
  const qc = useQueryClient()
  const tablasKey = tablas.join(',')
  const clavesKey = JSON.stringify(claves)
  useEffect(() => {
    const canal = supabase.channel(`rt:${tablasKey}:${Math.random().toString(36).slice(2)}`)
    for (const tabla of tablasKey.split(',')) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, () => {
        for (const k of JSON.parse(clavesKey) as string[][]) void qc.invalidateQueries({ queryKey: k })
      })
    }
    canal.subscribe()
    return () => {
      void supabase.removeChannel(canal)
    }
  }, [qc, tablasKey, clavesKey])
}
