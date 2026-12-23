import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { ok } from '../../lib/errores'
import { filtrosRPC, type Filtros } from '../../lib/filtros'
import type { Accion, AccionDetalle, ActividadDetalle, Acuerdo, AuditEntry, Borrador, Catalogo, Kpis } from '../../lib/tipos'
import { fechaReal, participantes, type ActividadRealizada, type Persona } from '../../lib/actividad'
import type { FilaImport } from '../../lib/importExcel'

export const SELECT_DETALLE =
  '*, cliente:clientes(id,nombre), pilar:pilares(id,nombre), objetivo:objetivos(id,titulo), responsable:equipo(id,nombre,iniciales)'

export type CampoOrden = 'fecha_ejecucion' | 'tema' | 'estado' | 'tipo_actividad' | 'updated_at'
export interface Orden {
  campo: CampoOrden
  desc: boolean
}

const CLAVE = 'acciones'

/** Lista paginada y ordenada en servidor, con los mismos filtros que los KPIs. */
export function useAcciones(filtros: Filtros, orden: Orden, pagina: number, porPagina: number) {
  return useQuery({
    queryKey: [CLAVE, 'lista', filtrosRPC(filtros), orden, pagina, porPagina],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const desde = pagina * porPagina
      const res = await supabase
        .rpc('acciones_filtradas', { filtros: filtrosRPC(filtros) }, { count: 'exact' })
        .select(SELECT_DETALLE)
        .order(orden.campo, { ascending: !orden.desc, nullsFirst: false })
        .order('id')
        .range(desde, desde + porPagina - 1)
      return { filas: ok(res) as unknown as AccionDetalle[], total: res.count ?? 0 }
    },
  })
}

/** Todas las acciones filtradas (kanban, perfil de cliente, exportación). */
export async function traerTodas(filtros: Filtros, limite = 5000): Promise<AccionDetalle[]> {
  const res = await supabase
    .rpc('acciones_filtradas', { filtros: filtrosRPC(filtros) })
    .select(SELECT_DETALLE)
    .order('fecha_ejecucion', { ascending: true, nullsFirst: false })
    .limit(limite)
  return ok(res) as unknown as AccionDetalle[]
}

export function useAccionesTodas(filtros: Filtros, habilitado = true) {
  return useQuery({
    queryKey: [CLAVE, 'todas', filtrosRPC(filtros)],
    enabled: habilitado,
    queryFn: () => traerTodas(filtros),
  })
}

export function useKpis(filtros: Filtros) {
  return useQuery({
    queryKey: [CLAVE, 'kpis', filtrosRPC(filtros)],
    placeholderData: keepPreviousData,
    queryFn: async () => ok(await supabase.rpc('kpis_monitoreo', { filtros: filtrosRPC(filtros) })) as Kpis,
  })
}

export type CambiosAccion = Partial<
  Pick<
    Accion,
    | 'cliente_id' | 'objetivo_id' | 'pilar_id' | 'area' | 'tema' | 'actores' | 'responsable_id'
    | 'fecha_ejecucion' | 'estado' | 'tipo_actividad' | 'realizada_en' | 'notas' | 'origen_id' | 'deleted_at'
  >
>

export function useMutacionesAcciones() {
  const qc = useQueryClient()
  const invalidar = () => qc.invalidateQueries({ queryKey: [CLAVE] })

  const crear = useMutation({
    mutationFn: async (datos: CambiosAccion & { cliente_id: string; tema: string }) =>
      ok(await supabase.from('acciones').insert(datos).select(SELECT_DETALLE).single()) as unknown as AccionDetalle,
    onSuccess: invalidar,
  })

  /** Actualiza con bloqueo optimista: envía la versión leída. */
  const actualizar = useMutation({
    mutationFn: async ({ id, version, cambios }: { id: string; version: number; cambios: CambiosAccion }) =>
      ok(
        await supabase.from('acciones').update({ ...cambios, version }).eq('id', id).select(SELECT_DETALLE).single(),
      ) as unknown as AccionDetalle,
    onSettled: invalidar,
  })

  /** Cambios masivos (sin control de versión: el usuario actúa explícitamente sobre la selección). */
  const masivo = useMutation({
    mutationFn: async ({ ids, cambios }: { ids: string[]; cambios: CambiosAccion }) =>
      ok(await supabase.from('acciones').update(cambios).in('id', ids).select('id')),
    onSettled: invalidar,
  })

  const importar = useMutation({
    mutationFn: async (filas: FilaImport[]) =>
      ok(await supabase.rpc('importar_acciones', { filas })) as Record<
        'clientes' | 'objetivos' | 'pilares' | 'equipo' | 'acciones',
        number
      >,
    onSuccess: () => qc.invalidateQueries(),
  })

  return { crear, actualizar, masivo, importar }
}

/** Qué se hizo, participantes y acuerdos de una acción. */
export function useActividad(accionId: string) {
  return useQuery({
    queryKey: ['actividad', accionId],
    queryFn: async () => {
      const [detalle, acuerdos] = await Promise.all([
        supabase.from('actividad_detalle').select('*').eq('accion_id', accionId).maybeSingle(),
        supabase.from('acuerdos').select('*').eq('accion_id', accionId).is('deleted_at', null).order('created_at'),
      ])
      return { detalle: ok(detalle) as ActividadDetalle | null, acuerdos: ok(acuerdos) as Acuerdo[] }
    },
  })
}

const SELECT_REALIZADA = `${SELECT_DETALLE}, detalle:actividad_detalle(*), acuerdos(*), tareas:acciones!origen_id(*)` as const

/** Actividades completadas de un cliente con su detalle, de la más reciente a la más antigua. */
export function useRealizadas(clienteId: string, estados: string[], limite: number) {
  return useQuery({
    queryKey: [CLAVE, 'realizadas', clienteId, estados, limite],
    enabled: estados.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // shortcut: la API devuelve hasta 1000 filas por consulta; paginar con range si un cliente las supera.
      const res = await supabase
        .from('acciones')
        .select(SELECT_REALIZADA, { count: 'exact' })
        .eq('cliente_id', clienteId)
        .in('estado', estados)
        .is('deleted_at', null)
        .is('acuerdos.deleted_at', null)
        .is('tareas.deleted_at', null)
        .order('realizada_en', { ascending: false, nullsFirst: false })
        .order('fecha_ejecucion', { ascending: false, nullsFirst: false })
        .order('id')
        .order('created_at', { referencedTable: 'acuerdos' })
        .order('created_at', { referencedTable: 'tareas' })
        .limit(limite)
      return { filas: ok(res) as unknown as ActividadRealizada[], total: res.count ?? 0 }
    },
  })
}

/** La API entrega hasta 1000 filas por consulta: pide páginas hasta traerlas todas. */
async function porPaginas<T>(pagina: (desde: number, hasta: number) => PromiseLike<unknown>): Promise<T[]> {
  const todas: T[] = []
  for (;;) {
    const filas = ok((await pagina(todas.length, todas.length + 999)) as Parameters<typeof ok>[0]) as T[]
    todas.push(...filas)
    if (filas.length < 1000) return todas
  }
}

/**
 * Lo realizado en un período, según la fecha real (o la planificada si falta).
 * El filtro de responsable incluye a quien participó, igual que el conteo por persona.
 */
export function useReporte({ clientes, area, responsable, tipo, desde, hasta }: Filtros, estados: string[]) {
  return useQuery({
    queryKey: [CLAVE, 'realizadas', 'reporte', clientes, area, tipo, desde, hasta, estados],
    enabled: estados.length > 0 && !!(desde || hasta),
    queryFn: async () => {
      const rango = (campo: string) => [desde && `${campo}.gte.${desde}`, hasta && `${campo}.lte.${hasta}`].filter(Boolean).join(',')
      const [filas, contactos] = await Promise.all([
        porPaginas<ActividadRealizada>((de, a) => {
          let q = supabase
            .from('acciones')
            .select(SELECT_REALIZADA)
            .in('estado', estados)
            .is('deleted_at', null)
            .is('acuerdos.deleted_at', null)
            .is('tareas.deleted_at', null)
            .or(`and(${rango('realizada_en')}),and(realizada_en.is.null,${rango('fecha_ejecucion')})`)
          if (clientes.length) q = q.in('cliente_id', clientes)
          if (tipo) q = q.eq('tipo_actividad', tipo)
          if (area) q = area === '_sin' ? q.is('area', null) : q.eq('area', area)
          return q.order('id').range(de, a)
        }),
        porPaginas<Persona>((de, a) => {
          let q = supabase.from('contactos').select('id, nombre').is('deleted_at', null)
          if (clientes.length) q = q.in('cliente_id', clientes)
          return q.order('id').range(de, a)
        }),
      ])
      filas.sort((a, b) => (fechaReal(b) ?? '').localeCompare(fechaReal(a) ?? ''))
      return { filas, contactos }
    },
    select: ({ filas, contactos }) => ({
      filas: responsable ? filas.filter((a) => participantes(a).includes(responsable)) : filas,
      contactos,
    }),
  })
}

/** Tareas que salieron de una actividad. */
export function useTareas(accionId: string) {
  return useQuery({
    queryKey: [CLAVE, 'tareas', accionId],
    queryFn: async () =>
      ok(
        await supabase.from('acciones').select(SELECT_DETALLE).eq('origen_id', accionId).is('deleted_at', null).order('created_at'),
      ) as unknown as AccionDetalle[],
  })
}

/** Borradores pendientes que esta persona puede aprobar (los suyos; un admin, todos). */
export function useBorradores(habilitado = true) {
  return useQuery({
    queryKey: ['borradores'],
    enabled: habilitado,
    queryFn: async () =>
      ok(
        await supabase
          .from('reunion_borradores')
          .select('id, titulo, fecha, cliente, contenido, created_at, created_by')
          .eq('estado', 'pendiente')
          .order('created_at', { ascending: false }),
      ) as Borrador[],
  })
}

/** Reuniones planificadas del cliente, sin realizar ni detallar todavía. */
export function useReunionesPlanificadas(clienteId: string, estados: string[]) {
  return useQuery({
    queryKey: [CLAVE, 'planificadas', clienteId, estados],
    enabled: !!clienteId && estados.length > 0,
    queryFn: async () => {
      const filas = ok(
        await supabase
          .from('acciones')
          .select('id, tema, fecha_ejecucion, detalle:actividad_detalle(id)')
          .eq('cliente_id', clienteId)
          .eq('tipo_actividad', 'reunion')
          .in('estado', estados)
          .is('deleted_at', null)
          .order('fecha_ejecucion', { ascending: false, nullsFirst: false }),
      ) as unknown as { id: string; tema: string; fecha_ejecucion: string | null; detalle: { id: string } | null }[]
      return filas.filter((a) => !a.detalle)
    },
  })
}

export function useResolverBorrador() {
  const qc = useQueryClient()
  // No se espera a la recarga: el borrador sale de la lista y la pantalla debe navegar antes.
  const onSettled = () => {
    for (const clave of ['borradores', CLAVE, 'actividad']) void qc.invalidateQueries({ queryKey: [clave] })
  }
  const aprobar = useMutation({
    mutationFn: async ({ id, datos }: { id: string; datos: Record<string, unknown> }) =>
      ok(await supabase.rpc('aprobar_borrador', { p_id: id, datos })) as string,
    onSettled,
  })
  const descartar = useMutation({
    mutationFn: async (id: string) =>
      ok(await supabase.from('reunion_borradores').update({ estado: 'descartado' }).eq('id', id).select('id').single()),
    onSettled,
  })
  return { aprobar, descartar }
}

export function useHistorial(tabla: string, id: string | undefined) {
  return useQuery({
    queryKey: ['historial', tabla, id],
    enabled: !!id,
    queryFn: async () =>
      ok(
        await supabase
          .from('audit_log')
          .select('id, tabla, registro_id, operacion, cambios, usuario_id, creado_en')
          .eq('tabla', tabla)
          .eq('registro_id', id!)
          .order('creado_en', { ascending: false })
          .limit(50),
      ) as AuditEntry[],
  })
}

// ── Exportación ─────────────────────────────────────────────────────
export type FormatoExport = 'xlsx' | 'csv' | 'json'

export async function exportarAcciones(filtros: Filtros, formato: FormatoExport, catalogos: Catalogo[]) {
  const filas = await traerTodas(filtros, 20000)
  const et = (tipo: string, codigo: string | null) =>
    catalogos.find((c) => c.tipo === tipo && c.codigo === codigo)?.etiqueta ?? codigo ?? ''
  const planas = filas.map((a) => ({
    Cliente: a.cliente?.nombre ?? '',
    Objetivo: a.objetivo?.titulo ?? '',
    Pilar: a.pilar?.nombre ?? '',
    Área: et('area', a.area),
    Tema: a.tema,
    Actores: a.actores ?? '',
    Responsable: a.responsable?.nombre ?? '',
    'Fecha de ejecución': a.fecha_ejecucion ?? '',
    Estado: et('estado_accion', a.estado),
    'Tipo de actividad': et('tipo_actividad', a.tipo_actividad),
    'Fecha realizada': a.realizada_en ?? '',
    Notas: a.notas ?? '',
  }))
  const nombre = `acciones-elemento-${new Date().toISOString().slice(0, 10)}`

  if (formato === 'json') {
    descargar(new Blob([JSON.stringify(planas, null, 2)], { type: 'application/json' }), `${nombre}.json`)
    return
  }
  const XLSX = await import('xlsx') // carga diferida: SheetJS pesa ~400 kB
  const ws = XLSX.utils.json_to_sheet(planas)
  if (formato === 'csv') {
    descargar(new Blob(['﻿' + XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' }), `${nombre}.csv`)
    return
  }
  ws['!cols'] = Object.keys(planas[0] ?? { a: 1 }).map((k) => ({ wch: k === 'Tema' || k === 'Notas' ? 50 : 18 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Acciones')
  XLSX.writeFile(wb, `${nombre}.xlsx`)
}

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
