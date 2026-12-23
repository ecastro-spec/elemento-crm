import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { useBorradores } from '../features/monitoreo/api'
import { Avatar } from './ui'

interface Item {
  a: string
  icono: string
  texto: string
  fin?: boolean
  soloEditor?: boolean
}

const GRUPOS: { titulo: string; items: Item[]; soloAdmin?: boolean; soloEditor?: boolean }[] = [
  {
    titulo: 'Principal',
    items: [
      { a: '/', icono: '◈', texto: 'Dashboard', fin: true },
      { a: '/clientes', icono: '◻', texto: 'Clientes' },
    ],
  },
  {
    titulo: 'Monitoreo',
    items: [
      { a: '/acciones', icono: '◧', texto: 'Acciones' },
      { a: '/borradores', icono: '✓', texto: 'Por aprobar', soloEditor: true },
      { a: '/reportes', icono: '▤', texto: 'Reportes' },
    ],
  },
  {
    titulo: 'Datos',
    soloEditor: true,
    items: [{ a: '/importar', icono: '⇪', texto: 'Importar Excel' }],
  },
  {
    titulo: 'Configuración',
    soloAdmin: true,
    items: [
      { a: '/admin/usuarios', icono: '◎', texto: 'Usuarios y equipo' },
      { a: '/admin/catalogos', icono: '⊙', texto: 'Catálogos' },
    ],
  },
]

const ROL: Record<string, string> = { admin: 'Administrador', consultor: 'Consultor', lectura: 'Solo lectura' }

export function Layout() {
  const { perfil, esAdmin, puedeEditar, salir } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const porAprobar = useBorradores(puedeEditar).data?.length

  const sidebar = (
    <nav className="flex flex-col h-full" aria-label="Navegación principal">
      <div className="px-[22px] pt-[22px] pb-4 border-b border-white/[.07]">
        <img src="/logo-elemento.png" alt="Elemento" className="max-w-[150px]" style={{ filter: 'brightness(0) invert(1)', opacity: 0.92 }} />
        <div className="font-mono text-[9px] tracking-[2px] uppercase text-white/35 mt-2">Corporate &amp; Public Affairs</div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {GRUPOS.filter((g) => (!g.soloAdmin || esAdmin) && (!g.soloEditor || puedeEditar)).map((g) => (
          <div key={g.titulo} className="px-4 pt-5 pb-1">
            <div className="font-mono text-[9px] tracking-[2px] uppercase text-white/30 px-2 mb-1.5">{g.titulo}</div>
            {g.items.filter((it) => !it.soloEditor || puedeEditar).map((it) => (
              <NavLink
                key={it.a}
                to={it.a}
                end={it.fin}
                onClick={() => setAbierto(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-[9px] rounded-lg text-sm transition-colors ${
                    isActive ? 'bg-[rgba(17,109,255,.18)] text-[#3d86ff]' : 'text-white/60 hover:bg-white/[.07] hover:text-white/90'
                  }`
                }
              >
                <span className="w-[18px] text-center text-[15px]" aria-hidden>{it.icono}</span>
                {it.texto}
                {it.a === '/borradores' && !!porAprobar && (
                  <span className="ml-auto text-xs px-2 rounded-full bg-[#116dff] text-white">{porAprobar}</span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
      <div className="p-4 border-t border-white/[.07]">
        <div className="flex items-center gap-2.5 px-3 py-2.5">
          <Avatar nombre={perfil?.nombre} tam={32} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-white/85 truncate">{perfil?.nombre}</div>
            <div className="text-[11px] text-white/40">{ROL[perfil?.rol ?? ''] ?? ''}</div>
          </div>
          <button className="text-white/40 hover:text-white text-xs" onClick={() => salir()} title="Cerrar sesión">
            Salir
          </button>
        </div>
      </div>
    </nav>
  )

  return (
    <div className="flex h-dvh overflow-hidden print:block print:h-auto print:overflow-visible">
      {/* Escritorio */}
      <aside className="hidden lg:block print:hidden w-60 shrink-0" style={{ background: 'var(--sidebar)' }}>
        {sidebar}
      </aside>

      {/* Móvil: cajón */}
      {abierto && (
        <div className="lg:hidden print:hidden fixed inset-0 z-40 flex">
          <aside className="w-64 h-full" style={{ background: 'var(--sidebar)', animation: 'fadeIn .2s' }}>{sidebar}</aside>
          <button className="flex-1 bg-black/40" aria-label="Cerrar menú" onClick={() => setAbierto(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 print:block">
        <header className="lg:hidden print:hidden flex items-center gap-3 h-14 px-4 border-b border-line bg-surface">
          <button className="text-xl" aria-label="Abrir menú" onClick={() => setAbierto(true)}>☰</button>
          <img src="/logo-elemento.png" alt="Elemento" className="h-5" />
        </header>
        <main className="flex-1 overflow-y-auto p-4 sm:p-7 print:overflow-visible print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
