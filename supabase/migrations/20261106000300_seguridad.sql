-- ════════════════════════════════════════════════════════════════════
-- Seguridad: RLS, triggers de control/auditoría/versión y Realtime.
--
-- Roles:  admin      → todo (incluye catálogos, usuarios, borrado lógico)
--         consultor  → lee todo, crea y edita clientes y monitoreo
--         lectura    → solo lectura
-- Usuarios pendientes o suspendidos no ven nada.
-- Todas las tablas de negocio cuelgan de cliente_id para poder añadir
-- más adelante un rol "cliente" filtrando por cliente.
-- ════════════════════════════════════════════════════════════════════

-- ── Tablas de negocio (patrón común) ────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['equipo', 'clientes', 'contactos', 'cliente_servicios',
                           'objetivos', 'pilares', 'acciones', 'reuniones'] loop
    execute format('alter table public.%I enable row level security', t);

    execute format($p$create policy ver on public.%I for select to authenticated
                      using (public.es_activo() and (deleted_at is null or public.es_admin()))$p$, t);
    execute format($p$create policy crear on public.%I for insert to authenticated
                      with check (public.puede_editar())$p$, t);
    execute format($p$create policy editar on public.%I for update to authenticated
                      using (public.puede_editar()) with check (public.puede_editar())$p$, t);
    -- Sin política de DELETE: el borrado es lógico (deleted_at, solo admin).

    execute format('create trigger campos before insert or update on public.%I
                      for each row execute function public.tg_campos_control()', t);
    execute format('create trigger auditoria after insert or update or delete on public.%I
                      for each row execute function public.tg_audit()', t);
  end loop;

  foreach t in array array['clientes', 'objetivos', 'pilares', 'acciones'] loop
    execute format('create trigger version before update on public.%I
                      for each row execute function public.tg_version()', t);
  end loop;
end $$;

-- ── Catálogos: todos leen, solo admin escribe ───────────────────────
alter table public.catalogos enable row level security;
create policy ver on public.catalogos for select to authenticated using (public.es_activo());
create policy crear on public.catalogos for insert to authenticated with check (public.es_admin());
create policy editar on public.catalogos for update to authenticated
  using (public.es_admin()) with check (public.es_admin());
create trigger campos before insert or update on public.catalogos
  for each row execute function public.tg_campos_control();
create trigger auditoria after insert or update or delete on public.catalogos
  for each row execute function public.tg_audit();

-- ── Perfiles ────────────────────────────────────────────────────────
-- Cada usuario ve su propio perfil (aunque esté pendiente) y los
-- usuarios activos ven a todos. El trigger de control impide que un
-- no-admin cambie rol, estado, área o permisos.
alter table public.profiles enable row level security;
create policy ver on public.profiles for select to authenticated
  using (id = auth.uid() or public.es_activo());
create policy editar on public.profiles for update to authenticated
  using (id = auth.uid() or public.es_admin())
  with check (id = auth.uid() or public.es_admin());

-- ── Auditoría: lectura para usuarios activos; escritura solo vía trigger
alter table public.audit_log enable row level security;
create policy ver on public.audit_log for select to authenticated using (public.es_activo());

-- ── Privilegios ─────────────────────────────────────────────────────
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated, service_role;
-- El trigger de auth.users corre como supabase_auth_admin.
grant execute on function public.tg_nuevo_usuario() to supabase_auth_admin;

-- ── Realtime (edición compartida) ───────────────────────────────────
alter publication supabase_realtime
  add table public.clientes, public.objetivos, public.pilares, public.acciones;
