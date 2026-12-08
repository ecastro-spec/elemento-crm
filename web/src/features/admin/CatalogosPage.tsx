import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { ok } from '../../lib/errores'
import { useCatalogos } from '../../hooks/datos'
import { useToast } from '../../components/Toast'
import { Campo, Card, Encabezado, Modal, Tag } from '../../components/ui'
import type { Catalogo, ColorTag, TipoCatalogo } from '../../lib/tipos'

const TIPOS: [TipoCatalogo, string, string][] = [
  ['estado_accion', 'Estados de acción', 'Incluye las transiciones permitidas y qué estados cuentan como completados.'],
  ['tipo_actividad', 'Tipos de actividad', 'El tipo "reunion" alimenta los KPIs de reuniones planificadas vs. realizadas.'],
  ['area', 'Áreas / frentes', 'Se usan en pilares y acciones para filtrar y agrupar.'],
  ['estado_cliente', 'Estados de cliente', ''],
  ['sector', 'Sectores', ''],
  ['servicio', 'Servicios', 'Catálogo de servicios contratables por cliente.'],
  ['tipo_contacto', 'Tipos de contacto', ''],
]
const COLORES: ColorTag[] = ['gold', 'green', 'blue', 'red', 'amber', 'gray']
const PROTEGIDOS: Partial<Record<TipoCatalogo, string[]>> = {
  tipo_actividad: ['reunion', 'gestion'],
  estado_accion: ['pendiente'],
}

export function CatalogosPage() {
  const cat = useCatalogos()
  const qc = useQueryClient()
  const { avisar, avisarError } = useToast()
  const [tipo, setTipo] = useState<TipoCatalogo>('estado_accion')
  const [editando, setEditando] = useState<Partial<Catalogo> | null>(null)

  const guardar = useMutation({
    mutationFn: async (c: Partial<Catalogo>) => {
      const { id, ...datos } = c
      return ok(id ? await supabase.from('catalogos').update(datos).eq('id', id).select().single() : await supabase.from('catalogos').insert(datos).select().single())
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['catalogos'] })
      avisar('Catálogo actualizado')
      setEditando(null)
    },
    onError: avisarError,
  })

  const items = cat.porTipo(tipo, true)
  const def = TIPOS.find(([t]) => t === tipo)!

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const etiqueta = String(fd.get('etiqueta') ?? '').trim()
    const codigo =
      editando?.codigo ??
      etiqueta.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    const meta = { ...(editando?.meta ?? {}) }
    if (tipo === 'estado_accion') {
      for (const k of ['completa', 'cancelada', 'requiere_fecha'] as const) meta[k] = fd.get(k) === 'on'
      const sig = fd.getAll('siguientes').map(String)
      if (fd.get('libre') === 'on') delete meta.siguientes
      else meta.siguientes = sig
    }
    guardar.mutate({
      id: editando?.id,
      tipo,
      codigo,
      etiqueta,
      color: (String(fd.get('color') ?? '') || null) as ColorTag | null,
      orden: Number(fd.get('orden') ?? 0),
      meta,
    })
  }

  return (
    <div className="vista">
      <Encabezado titulo="Catálogos" sub="Listas editables usadas en toda la plataforma" />
      <div className="flex flex-wrap gap-2 mb-5">
        {TIPOS.map(([t, et]) => (
          <button key={t} className="chip" aria-pressed={tipo === t} onClick={() => setTipo(t)}>{et}</button>
        ))}
      </div>

      <Card titulo={def[1]} sinPadding acciones={<button className="btn btn-sm btn-primary" onClick={() => setEditando({ orden: (items.at(-1)?.orden ?? 0) + 1, meta: {} })}>+ Agregar</button>}>
        {def[2] && <p className="text-sm text-dim px-5 pt-4">{def[2]}</p>}
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Etiqueta</th>
                <th>Código</th>
                {tipo === 'estado_accion' && <th>Reglas</th>}
                <th>Activo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} className={c.activo ? '' : 'opacity-50'}>
                  <td className="tabular-nums text-faint">{c.orden}</td>
                  <td><Tag color={c.color}>{c.etiqueta}</Tag></td>
                  <td className="label-mono normal-case tracking-normal">{c.codigo}</td>
                  {tipo === 'estado_accion' && (
                    <td className="text-xs text-dim">
                      {[c.meta.completa && 'cuenta como completada', c.meta.cancelada && 'cancelada', c.meta.requiere_fecha && 'requiere fecha']
                        .filter(Boolean)
                        .join(' · ')}
                      <div>→ {c.meta.siguientes ? c.meta.siguientes.map((s) => cat.etiqueta('estado_accion', s)).join(', ') || 'ninguno' : 'cualquiera'}</div>
                    </td>
                  )}
                  <td>
                    <input
                      type="checkbox"
                      aria-label="Activo"
                      checked={c.activo}
                      disabled={PROTEGIDOS[tipo]?.includes(c.codigo)}
                      onChange={(e) => guardar.mutate({ id: c.id, activo: e.target.checked })}
                    />
                  </td>
                  <td><button className="btn btn-sm btn-outline" onClick={() => setEditando(c)}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        abierto={!!editando}
        onCerrar={() => setEditando(null)}
        titulo={editando?.id ? `Editar: ${editando.etiqueta}` : 'Nuevo elemento'}
        pie={
          <>
            <button className="btn btn-outline" onClick={() => setEditando(null)}>Cancelar</button>
            <button className="btn btn-primary" type="submit" form="form-cat" disabled={guardar.isPending}>Guardar</button>
          </>
        }
      >
        {editando && (
          <form id="form-cat" key={editando.id ?? 'nuevo'} onSubmit={enviar} className="grid sm:grid-cols-2 gap-4">
            <Campo etiqueta="Etiqueta *" className="sm:col-span-2"><input className="input" name="etiqueta" required defaultValue={editando.etiqueta} autoFocus /></Campo>
            <Campo etiqueta="Color">
              <select className="input" name="color" defaultValue={editando.color ?? ''}>
                <option value="">—</option>
                {COLORES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Orden"><input className="input" type="number" name="orden" defaultValue={editando.orden ?? 0} /></Campo>
            {editando.id && <p className="text-xs text-faint sm:col-span-2">Código interno: {editando.codigo} (no se puede cambiar porque los datos lo referencian).</p>}
            {tipo === 'estado_accion' && (
              <fieldset className="sm:col-span-2 flex flex-col gap-2 text-sm">
                <legend className="label-mono mb-2">Reglas</legend>
                <label className="flex gap-2"><input type="checkbox" name="completa" defaultChecked={!!editando.meta?.completa} /> Cuenta como completada (KPIs de avance)</label>
                <label className="flex gap-2"><input type="checkbox" name="cancelada" defaultChecked={!!editando.meta?.cancelada} /> Es cancelada (se excluye del avance)</label>
                <label className="flex gap-2"><input type="checkbox" name="requiere_fecha" defaultChecked={!!editando.meta?.requiere_fecha} /> Requiere fecha de ejecución</label>
                <div className="label-mono mt-3">Puede pasar a</div>
                <label className="flex gap-2"><input type="checkbox" name="libre" defaultChecked={!editando.meta?.siguientes} /> Cualquier estado (sin restricción)</label>
                <div className="flex flex-wrap gap-3">
                  {cat.porTipo('estado_accion').filter((e) => e.codigo !== editando.codigo).map((e) => (
                    <label key={e.codigo} className="flex gap-1.5">
                      <input type="checkbox" name="siguientes" value={e.codigo} defaultChecked={editando.meta?.siguientes?.includes(e.codigo)} /> {e.etiqueta}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </form>
        )}
      </Modal>
    </div>
  )
}
