import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { ok } from '../../lib/errores'
import { useAuth } from '../auth/AuthProvider'
import { useCatalogos, useEquipo } from '../../hooks/datos'
import { useToast } from '../../components/Toast'
import { Avatar, Campo, Card, Cargando, Encabezado, Modal, Tag, Vacio } from '../../components/ui'
import { fecha } from '../../lib/format'
import type { EstadoUsuario, Miembro, Perfil, Rol } from '../../lib/tipos'

const ROLES: [Rol, string, string][] = [
  ['admin', 'Administrador', 'Todo, incluidos usuarios, catálogos y eliminación'],
  ['consultor', 'Consultor', 'Crea y edita clientes, objetivos y acciones'],
  ['lectura', 'Solo lectura', 'Consulta dashboard, acciones y clientes'],
]
const COLOR_ESTADO: Record<EstadoUsuario, 'amber' | 'green' | 'red'> = { pendiente: 'amber', activo: 'green', suspendido: 'red' }

export function UsuariosPage() {
  const qc = useQueryClient()
  const { perfil: yo } = useAuth()
  const cat = useCatalogos()
  const { avisar, avisarError } = useToast()
  const perfiles = useQuery({
    queryKey: ['perfiles'],
    queryFn: async () => ok(await supabase.from('profiles').select('*').order('estado').order('nombre')) as Perfil[],
  })
  const actualizar = useMutation({
    mutationFn: async ({ id, cambios }: { id: string; cambios: Partial<Perfil> }) =>
      ok(await supabase.from('profiles').update(cambios).eq('id', id).select().single()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['perfiles'] })
      void qc.invalidateQueries({ queryKey: ['equipo'] })
      avisar('Usuario actualizado')
    },
    onError: avisarError,
  })
  const cambiar = (id: string, cambios: Partial<Perfil>) => actualizar.mutate({ id, cambios })

  const pendientes = (perfiles.data ?? []).filter((p) => p.estado === 'pendiente')

  return (
    <div className="vista">
      <Encabezado titulo="Usuarios y equipo" sub="Accesos, roles y responsables" />

      {pendientes.length > 0 && (
        <Card titulo={`Solicitudes pendientes (${pendientes.length})`} className="mb-5" sinPadding>
          <ul>
            {pendientes.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-line last:border-0">
                <Avatar nombre={p.nombre} />
                <div className="flex-1 min-w-48">
                  <div className="font-medium">{p.nombre}</div>
                  <div className="text-xs text-faint">{p.email} · solicitó el {fecha(p.created_at)}</div>
                </div>
                {ROLES.map(([rol, etiqueta]) => (
                  <button key={rol} className="btn btn-sm btn-outline" onClick={() => cambiar(p.id, { estado: 'activo', rol })}>
                    Aprobar como {etiqueta.toLowerCase()}
                  </button>
                ))}
                <button className="btn btn-sm btn-danger" onClick={() => cambiar(p.id, { estado: 'suspendido' })}>Rechazar</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card titulo="Usuarios" sinPadding className="mb-5">
        {perfiles.isLoading ? (
          <Cargando />
        ) : (
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Rol</th>
                  <th>Área</th>
                  <th>Módulos</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {(perfiles.data ?? []).filter((p) => p.estado !== 'pendiente').map((p) => {
                  const soyYo = p.id === yo?.id
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar nombre={p.nombre} />
                          <div>
                            <div className="font-medium">{p.nombre}{soyYo && <span className="text-faint font-normal"> (tú)</span>}</div>
                            <div className="text-xs text-faint">{p.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <select className="input input-sm w-36" value={p.rol} aria-label="Rol" onChange={(e) => cambiar(p.id, { rol: e.target.value as Rol })}>
                          {ROLES.map(([r, et, desc]) => <option key={r} value={r} title={desc}>{et}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="input input-sm w-36" value={p.area ?? ''} aria-label="Área" onChange={(e) => cambiar(p.id, { area: e.target.value || null })}>
                          <option value="">Todas</option>
                          {cat.porTipo('area').map((a) => <option key={a.codigo} value={a.codigo}>{a.etiqueta}</option>)}
                        </select>
                      </td>
                      <td className="text-sm">
                        <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.comercial} onChange={(e) => cambiar(p.id, { comercial: e.target.checked })} /> Comercial</label>
                        <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.port} onChange={(e) => cambiar(p.id, { port: e.target.checked })} /> Port</label>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <Tag color={COLOR_ESTADO[p.estado]}>{p.estado}</Tag>
                          {!soyYo && (
                            <button
                              className="btn btn-sm btn-outline"
                              onClick={() => cambiar(p.id, { estado: p.estado === 'activo' ? 'suspendido' : 'activo' })}
                            >
                              {p.estado === 'activo' ? 'Suspender' : 'Reactivar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-faint px-5 py-3 border-t border-line">
          Los usuarios se registran con su correo @elemento.la (o Google/Microsoft) y quedan pendientes hasta que un administrador los aprueba.
          Los permisos se validan en la base de datos (RLS), no solo en la interfaz.
        </p>
      </Card>

      <Equipo />
    </div>
  )
}

function Equipo() {
  const qc = useQueryClient()
  const equipo = useEquipo()
  const { avisar, avisarError } = useToast()
  const [editando, setEditando] = useState<Partial<Miembro> | null>(null)
  const guardar = useMutation({
    mutationFn: async (m: Partial<Miembro>) => {
      const { id, ...datos } = m
      return ok(id ? await supabase.from('equipo').update(datos).eq('id', id).select().single() : await supabase.from('equipo').insert(datos).select().single())
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['equipo'] })
      avisar('Equipo actualizado')
      setEditando(null)
    },
    onError: avisarError,
  })

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const t = (k: string) => String(fd.get(k) ?? '').trim() || null
    guardar.mutate({ id: editando?.id, nombre: t('nombre')!, cargo: t('cargo'), email: t('email')?.toLowerCase() ?? null, iniciales: t('iniciales') })
  }

  return (
    <Card
      titulo="Equipo (responsables)"
      sinPadding
      acciones={<button className="btn btn-sm btn-primary" onClick={() => setEditando({})}>+ Miembro</button>}
    >
      {equipo.isLoading ? (
        <Cargando />
      ) : !equipo.data?.length ? (
        <Vacio>Sin miembros.</Vacio>
      ) : (
        <ul>
          {equipo.data.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-line last:border-0">
              <Avatar nombre={m.nombre} />
              <div className="flex-1 min-w-40">
                <div className="font-medium">{m.nombre}</div>
                <div className="text-xs text-faint">{[m.cargo, m.email].filter(Boolean).join(' · ') || '—'}</div>
              </div>
              {m.profile_id ? <Tag color="green">Con acceso</Tag> : <Tag>Sin acceso</Tag>}
              {!m.activo && <Tag color="red">Inactivo</Tag>}
              <button className="btn btn-sm btn-outline" onClick={() => setEditando(m)}>Editar</button>
              <button className="btn btn-sm btn-outline" onClick={() => guardar.mutate({ id: m.id, activo: !m.activo })}>
                {m.activo ? 'Desactivar' : 'Activar'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-faint px-5 py-3 border-t border-line">
        Un miembro puede ser responsable de acciones aunque no tenga acceso a la plataforma. Si luego se registra con el mismo correo, se vincula automáticamente.
      </p>
      <Modal
        abierto={!!editando}
        onCerrar={() => setEditando(null)}
        titulo={editando?.id ? 'Editar miembro' : 'Nuevo miembro'}
        pie={
          <>
            <button className="btn btn-outline" onClick={() => setEditando(null)}>Cancelar</button>
            <button className="btn btn-primary" type="submit" form="form-miembro" disabled={guardar.isPending}>Guardar</button>
          </>
        }
      >
        {editando && (
          <form id="form-miembro" key={editando.id ?? 'nuevo'} onSubmit={enviar} className="grid sm:grid-cols-2 gap-4">
            <Campo etiqueta="Nombre *" className="sm:col-span-2"><input className="input" name="nombre" required defaultValue={editando.nombre} autoFocus /></Campo>
            <Campo etiqueta="Cargo"><input className="input" name="cargo" defaultValue={editando.cargo ?? ''} /></Campo>
            <Campo etiqueta="Iniciales"><input className="input" name="iniciales" maxLength={3} defaultValue={editando.iniciales ?? ''} /></Campo>
            <Campo etiqueta="Correo" className="sm:col-span-2"><input className="input" type="email" name="email" defaultValue={editando.email ?? ''} /></Campo>
          </form>
        )}
      </Modal>
    </Card>
  )
}
