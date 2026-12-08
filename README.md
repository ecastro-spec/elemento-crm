# Plataforma Elemento

CRM de Elemento con el módulo de **Monitoreo de gestión** (Cliente → Objetivos → Pilares → Acciones).
Las especificaciones están en [docs/Funcionalidades_Tecnicas_Plataforma_Elemento.md](docs/Funcionalidades_Tecnicas_Plataforma_Elemento.md).

| Carpeta | Contenido |
|---|---|
| `web/` | App React + TypeScript (Vite, TanStack Query/Table, Recharts, Tailwind) |
| `supabase/migrations/` | Esquema Postgres, RLS, triggers de auditoría/versión, RPC de KPIs e importación |
| `supabase/seed.sql` | Datos de demostración (5 clientes, 50 acciones) |
| `scripts/` | Pruebas de las migraciones sobre PGlite (Postgres en WASM, sin Docker) |
| `crm-deploy/`, `elemento-crm_4.html` | CRM anterior (v47) y maqueta. Siguen en uso hasta el cutover (Fase 1b) |

## Puesta en marcha

1. **Crear un proyecto Supabase de desarrollo** en supabase.com y enlazarlo:
   ```sh
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push            # aplica supabase/migrations
   ```
   Para cargar los datos de demostración, ejecuta `supabase/seed.sql` en el SQL Editor (solo en dev).

2. **Configurar Auth** en el panel de Supabase:
   - *Authentication → URL Configuration*: Site URL `http://localhost:5173` y, como Redirect URL, `http://localhost:5173/restablecer`.
   - *Providers*: Email activado. Google y Azure (Microsoft) son opcionales.
   - Solo se aceptan correos `@elemento.la`. La regla vive en `public.dominios_permitidos()` y se valida en la base de datos.
   - **El primer usuario que se registra queda como administrador activo.** Los siguientes quedan pendientes hasta que un administrador los aprueba en *Usuarios y equipo*.

3. **Levantar la app**:
   ```sh
   cd web
   cp .env.example .env.local      # completar URL y anon key (Project Settings → API)
   npm install
   npm run dev
   ```

## Comandos

```sh
cd web && npm run typecheck && npm run lint && npm test && npm run build
cd scripts && npm install && npm run test:db   # RLS, triggers, KPIs e importación
```

## Seguridad (resumen)

- Los permisos se aplican en Postgres con **RLS**, no solo en la interfaz:
  - `admin`: todo.
  - `consultor`: crea y edita clientes y monitoreo.
  - `lectura`: solo consulta.
  - Usuarios pendientes o suspendidos: no ven nada.
- El borrado es lógico (`deleted_at`) y solo lo puede hacer un admin.
- Cada cambio queda en `audit_log` con el valor anterior y el nuevo, por campo.
- Edición concurrente: cada fila tiene una columna `version`. Si alguien guarda sobre una versión vieja, la base devuelve HTTP 409 (`PT409`) y la UI ofrece ver los cambios del otro o sobrescribirlos.
- La anon key es pública por diseño. **Nunca** pongas la service_role key en `web/`.
