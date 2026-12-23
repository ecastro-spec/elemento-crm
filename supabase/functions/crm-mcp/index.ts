// Conector de Claude: recibe el borrador de una reunión y lo deja pendiente
// de aprobación en el CRM. Corre con el token del usuario, bajo RLS.
import 'jsr:@supabase/functions-js@2/edge-runtime.d.ts'
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.6.0'
import { pipeline } from 'npm:@supabase/middleware@1.0.0'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@^4.3.6'

const texto = (max: number) => z.string().trim().min(1).max(max)
const fecha = z.iso.date()
const lista = <T extends z.ZodType>(item: T) => z.array(item).max(100).default([])

const borrador = z.object({
  titulo: texto(300).describe('Título de la reunión'),
  fecha: fecha.describe('Fecha en que ocurrió la reunión, AAAA-MM-DD'),
  cliente: texto(300).describe('Nombre de la empresa cliente'),
  resumen: texto(20000).describe('Qué se hizo y qué se conversó, en español'),
  participantes_elemento: lista(texto(200)).describe('Asistentes del equipo de Elemento'),
  participantes_cliente: lista(texto(200)).describe('Asistentes del cliente'),
  acuerdos: lista(texto(2000)).describe('Decisiones acordadas entre las partes'),
  compromisos_cliente: lista(
    z.object({ descripcion: texto(2000), responsable: texto(200).optional(), fecha_limite: fecha.optional() }),
  ).describe('Lo que el cliente se comprometió a hacer'),
  tareas_elemento: lista(
    z.object({ descripcion: texto(2000), responsable: texto(200).optional(), fecha_limite: fecha.optional() }),
  ).describe('Lo que debe hacer el equipo de Elemento'),
})

Deno.serve(
  pipeline(
    [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
    (req, { supabase }) =>
      createMcpHandler(() => {
        const server = new McpServer({ name: 'elemento-crm', version: '0.1.0' })
        server.registerTool(
          'enviar_borrador_reunion',
          {
            title: 'Enviar borrador de reunión al CRM',
            description:
              'Envía al CRM de Elemento el borrador de una reunión ya realizada. No crea acciones ni acuerdos: ' +
              'queda pendiente hasta que la persona que lideró la reunión lo apruebe en el CRM. ' +
              'Incluye solo lo que se dijo en la reunión; omite responsables y fechas que no se mencionaron.',
            inputSchema: borrador,
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
          },
          async ({ titulo, fecha, cliente, ...contenido }) => {
            const { error } = await supabase.from('reunion_borradores').insert({ titulo, fecha, cliente, contenido })
            if (error) {
              console.error('reunion_borradores', error.code, error.message)
              const motivo =
                error.code === '42501'
                  ? 'tu usuario del CRM no está activo o es de solo lectura.'
                  : 'ocurrió un error en el CRM. Inténtalo de nuevo.'
              return { isError: true, content: [{ type: 'text', text: `No se guardó el borrador: ${motivo}` }] }
            }
            return { content: [{ type: 'text', text: 'Borrador guardado. Queda pendiente de aprobación en el CRM.' }] }
          },
        )
        return server
      }).fetch(req),
  ),
)
