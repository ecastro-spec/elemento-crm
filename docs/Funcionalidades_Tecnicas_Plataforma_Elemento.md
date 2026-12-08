# Funcionalidades técnicas: plataforma de monitoreo de gestión (Elemento)

Documento base para construir el plan de desarrollo. Cubre frontend, backend, seguridad, integraciones, infraestructura y fases.

---

## 1. Frontend

### 1.1 Autenticación y acceso
- Login (correo/contraseña, SSO Google/Microsoft) y recuperación de contraseña.
- Vistas según rol (admin, consultor, solo lectura/cliente).
- Sesión persistente y cierre automático por inactividad.

### 1.2 Dashboard y analítica
- KPIs globales y por cliente: acciones totales, completadas, % de avance, reuniones planificadas vs. realizadas.
- Gráficos por mes, cliente, área/frente y responsable.
- Filtros combinables (cliente, mes, área, estado, responsable, rango de fechas, texto libre) con URL compartible.
- Vista de calendario/línea de tiempo y vista kanban por estado.

### 1.3 Gestión de acciones
- Tabla con orden, paginación, edición en línea y acciones masivas.
- Formulario de acción: cliente, área, tema, actores, responsable, fecha de ejecución, estado, notas, adjuntos.
- Marcar reunión realizada (fecha, asistentes, minuta, acuerdos).
- Comentarios e historial de cambios por acción.
- Notificaciones en la app (asignación, vencimientos, cambios de estado).

### 1.4 Administración
- CRUD de clientes, objetivos generales, pilares/áreas, usuarios y roles.
- Catálogos editables (estados, áreas, tipos de actividad, equipo).
- Importar/exportar (Excel, CSV, JSON).

### 1.5 Informes
- Generador mensual/anual/por cliente con KPIs, resumen y detalle.
- Exportación a PDF, Word y Excel con plantilla de marca.
- Plantillas guardadas y programación de envío.

### 1.6 Calidad de producto
- Diseño responsive/móvil (tabs y tablas táctiles), idioma español.
- Estados de carga/error, accesibilidad (WCAG AA), soporte offline básico (PWA, opcional).

---

## 2. Backend

### 2.1 API y lógica de negocio
- API REST o GraphQL con validación de esquemas y versionado.
- Servicios: clientes, objetivos/pilares, acciones, reuniones, usuarios, informes, notificaciones.
- Cálculo de KPIs en servidor (agregaciones por cliente/área/mes/año) con caché.
- Clasificación de reuniones mediante campo explícito (no detección por palabras clave).
- Reglas de negocio: transiciones de estado válidas, fechas obligatorias, recurrencias.
- Búsqueda y filtrado del lado servidor, con paginación.

### 2.2 Modelo de datos (base relacional, p. ej. PostgreSQL)
- Entidades: Organización, Cliente, Objetivo, Pilar/Área, Acción, Reunión, Asistente/Stakeholder, Usuario, Rol, Comentario, Adjunto, Informe, Notificación, Log de auditoría.
- Relaciones: Cliente → Objetivos → Pilares → Acciones; Acción ↔ Responsable; Acción → Reuniones.
- Historial de cambios (quién, cuándo, valor anterior/nuevo).
- Borrado lógico y migraciones versionadas.

### 2.3 Tiempo real y colaboración
- Edición simultánea con sincronización (WebSockets o suscripciones).
- Control de conflictos (versionado optimista).

### 2.4 Jobs y automatizaciones
- Recordatorios de fechas de ejecución y acciones vencidas.
- Resumen semanal/mensual por correo.
- Generación programada de informes mensual/anual.
- Respaldos automáticos.

### 2.5 Archivos
- Almacenamiento de adjuntos y minutas (S3 o equivalente), con límites de tamaño y escaneo.

---

## 3. Seguridad y cumplimiento
- Autenticación JWT/sesiones seguras, MFA opcional, permisos por rol y por cliente.
- Cifrado en tránsito (HTTPS) y en reposo; gestión de secretos.
- Auditoría de accesos y cambios; limitación de tasa y protección contra ataques comunes.
- Política de privacidad y datos (información sensible de clientes y stakeholders), retención y exportación/eliminación.

---

## 4. Integraciones
- **Trello** (pendiente de revisar): importar tableros, tarjetas, fechas y responsables; sincronización unidireccional o bidireccional.
- Correo (notificaciones e informes) y calendario (Google/Outlook) para reuniones.
- Importación inicial desde el Excel actual (4 clientes, 87 acciones).
- Opcionales: Slack/Teams, Drive/OneDrive, webhooks y API pública.

---

## 5. Infraestructura y DevOps
- Hosting (frontend estático/CDN y backend en contenedores), dominio y SSL.
- Entornos desarrollo/staging/producción, CI/CD con pruebas automáticas.
- Logs, monitoreo, alertas y respaldos con restauración probada.
- Pruebas: unitarias, integración, extremo a extremo, carga básica.

---

## 6. Propuesta de fases

| Fase | Alcance |
|---|---|
| 1. MVP | Login y roles, CRUD de clientes/acciones, tabla y filtros, KPIs, edición compartida, importación del Excel |
| 2. Gestión | Reuniones con minutas, comentarios, historial, notificaciones y recordatorios |
| 3. Informes | Generador mensual/anual con PDF/Word/Excel y envío programado |
| 4. Integraciones | Trello, calendario, correo, Slack/Teams |
| 5. Escala | Auditoría avanzada, API pública, PWA, métricas de uso |

---

## 7. Decisiones previas al plan
- [ ] ¿Los clientes verán el dashboard (portal externo) o es solo uso interno?
- [ ] ¿Cuántos usuarios y con qué roles?
- [ ] ¿Trello será fuente de datos, destino, o se reemplaza?
- [ ] ¿Alojamiento preferido (nube, proveedor, restricciones de datos por país)?
- [ ] ¿Presupuesto y plazo objetivo para el MVP?
