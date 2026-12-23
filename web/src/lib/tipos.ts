// Tipos de las tablas de Supabase (espejo de supabase/migrations).
// Cuando haya un proyecto enlazado se pueden generar con:
//   npx supabase gen types typescript --linked > src/lib/database.types.ts

export type Rol = 'admin' | 'consultor' | 'lectura'
export type EstadoUsuario = 'pendiente' | 'activo' | 'suspendido'
export type ColorTag = 'gold' | 'green' | 'blue' | 'red' | 'amber' | 'gray'

interface Control {
  created_at: string
  created_by: string | null
  updated_at: string
  updated_by: string | null
  deleted_at: string | null
}

export interface Perfil {
  id: string
  email: string
  nombre: string
  rol: Rol
  estado: EstadoUsuario
  area: string | null
  comercial: boolean
  port: boolean
  created_at: string
}

export type TipoCatalogo =
  | 'sector'
  | 'estado_cliente'
  | 'area'
  | 'servicio'
  | 'estado_accion'
  | 'tipo_actividad'
  | 'tipo_contacto'

export interface Catalogo extends Control {
  id: string
  tipo: TipoCatalogo
  codigo: string
  etiqueta: string
  color: ColorTag | null
  orden: number
  activo: boolean
  meta: {
    completa?: boolean
    cancelada?: boolean
    requiere_fecha?: boolean
    siguientes?: string[]
    [k: string]: unknown
  }
}

export interface Miembro extends Control {
  id: string
  nombre: string
  iniciales: string | null
  email: string | null
  cargo: string | null
  profile_id: string | null
  activo: boolean
}

export interface Cliente extends Control {
  id: string
  nombre: string
  sector: string | null
  estado: string
  gestor_id: string | null
  area: string | null
  desde: string | null
  color: string | null
  notas: string | null
  version: number
}

export interface Contacto extends Control {
  id: string
  cliente_id: string
  nombre: string
  cargo: string | null
  email: string | null
  telefono: string | null
  tipo: string | null
  servicio: string | null
  es_receptor: boolean
}

export interface ClienteServicio extends Control {
  id: string
  cliente_id: string
  servicio: string
  activo: boolean
  temas: string[]
}

export interface Objetivo extends Control {
  id: string
  cliente_id: string
  titulo: string
  descripcion: string | null
  orden: number
  version: number
}

export interface Pilar extends Control {
  id: string
  objetivo_id: string
  cliente_id: string
  nombre: string
  area: string | null
  orden: number
  version: number
}

export interface Accion extends Control {
  id: string
  cliente_id: string
  objetivo_id: string | null
  pilar_id: string | null
  area: string | null
  tema: string
  actores: string | null
  responsable_id: string | null
  fecha_ejecucion: string | null
  estado: string
  tipo_actividad: string
  realizada_en: string | null
  notas: string | null
  /** Actividad de la que salió esta tarea. */
  origen_id: string | null
  version: number
}

/** Acción con relaciones embebidas para tablas y kanban. */
export interface AccionDetalle extends Accion {
  cliente: { id: string; nombre: string } | null
  pilar: { id: string; nombre: string } | null
  objetivo: { id: string; titulo: string } | null
  responsable: { id: string; nombre: string; iniciales: string | null } | null
}

/** Qué se hizo y con quién (1:1 con la acción). */
export interface ActividadDetalle extends Control {
  id: string
  accion_id: string
  resumen: string | null
  equipo_ids: string[]
  contacto_ids: string[]
  version: number
}

export interface Acuerdo extends Control {
  id: string
  accion_id: string
  tipo: 'acuerdo' | 'compromiso_cliente'
  descripcion: string
  contacto_id: string | null
  fecha_limite: string | null
  estado: 'abierto' | 'cumplido' | 'cancelado'
  version: number
}

/** Reunión enviada por Claude, a la espera de aprobación. */
export interface Borrador {
  id: string
  titulo: string
  fecha: string
  cliente: string
  contenido: unknown
  created_at: string
  created_by: string
}

export interface AuditEntry {
  id: number
  tabla: string
  registro_id: string | null
  operacion: 'insert' | 'update' | 'delete'
  cambios: Record<string, [unknown, unknown]> | null
  usuario_id: string | null
  creado_en: string
}

export interface Agregado {
  clave: string | null
  etiqueta: string
  total: number
  completadas: number
}

export interface Kpis {
  total: number
  completadas: number
  canceladas: number
  vencidas: number
  avance: number
  reuniones_planificadas: number
  reuniones_realizadas: number
  por_mes: {
    clave: string
    total: number
    completadas: number
    reuniones_planificadas: number
    reuniones_realizadas: number
  }[]
  por_cliente: Agregado[]
  por_area: Agregado[]
  por_responsable: Agregado[]
  por_estado: { clave: string; etiqueta: string; color: ColorTag | null; total: number }[]
}
