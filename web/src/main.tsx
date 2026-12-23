import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Link, RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { AuthProvider } from './features/auth/AuthProvider'
import { LoginPage } from './features/auth/LoginPage'
import { RequiereAdmin, RequiereSesion, RestablecerPage } from './features/auth/PantallasAuth'
import { ToastProvider } from './components/Toast'
import { Layout } from './components/Layout'
import { DashboardPage } from './features/monitoreo/DashboardPage'
import { AccionesPage } from './features/monitoreo/AccionesPage'
import { ClientesPage } from './features/clientes/ClientesPage'
import { ClientePerfilPage } from './features/clientes/ClientePerfilPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
  },
})

function NoEncontrado() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-bold mb-2">Página no encontrada</h1>
      <Link className="text-accent" to="/">Volver al dashboard</Link>
    </div>
  )
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/restablecer', element: <RestablecerPage /> },
  {
    element: <RequiereSesion />,
    children: [
      { path: 'oauth/consent', lazy: () => import('./features/auth/ConsentimientoPage').then((m) => ({ Component: m.ConsentimientoPage })) },
      {
        element: <Layout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'acciones', element: <AccionesPage /> },
          // Carga diferida: estas vistas incluyen librerías pesadas o son de uso ocasional.
          { path: 'importar', lazy: () => import('./features/monitoreo/ImportarPage').then((m) => ({ Component: m.ImportarPage })) },
          { path: 'reportes', lazy: () => import('./features/monitoreo/ReportesPage').then((m) => ({ Component: m.ReportesPage })) },
          { path: 'borradores/:id?', lazy: () => import('./features/monitoreo/BorradoresPage').then((m) => ({ Component: m.BorradoresPage })) },
          { path: 'clientes', element: <ClientesPage /> },
          { path: 'clientes/:id', element: <ClientePerfilPage /> },
          {
            path: 'admin',
            element: <RequiereAdmin />,
            children: [
              { path: 'usuarios', lazy: () => import('./features/admin/UsuariosPage').then((m) => ({ Component: m.UsuariosPage })) },
              { path: 'catalogos', lazy: () => import('./features/admin/CatalogosPage').then((m) => ({ Component: m.CatalogosPage })) },
            ],
          },
          { path: '*', element: <NoEncontrado /> },
        ],
      },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
