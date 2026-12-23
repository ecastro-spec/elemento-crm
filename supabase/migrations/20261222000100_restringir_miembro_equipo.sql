-- Función interna: solo la llaman los triggers de perfiles (security definer).
-- Sin esto, cualquier sesión, incluso pendiente, podía invocarla por la API.
revoke execute on function public.asegurar_miembro_equipo(public.profiles) from public, anon, authenticated;
