# CLAUDE.md — SaaS de páginas web + IA para PyMEs

Este archivo es el manual permanente del proyecto para Claude Code. Debe leerse antes de cualquier modificación importante. Si algo en el código contradice este archivo, gana este archivo — y si el archivo quedó desactualizado, hay que actualizarlo, no ignorarlo.

---

## 1. Descripción del proyecto

SaaS multi-tenant orientado a PyMEs (principalmente argentinas). No es "hacer páginas web": es una plataforma que le da a cada empresa una página web profesional + panel de administración + CRM + gestión de productos/servicios + reservas + presupuestos + comunicación automática (email, eventualmente WhatsApp) + chat con IA capaz de responder sobre productos/servicios usando datos reales de la empresa.

Objetivo del producto: que una empresa pase de "tener una web" a "gestionar y automatizar parte de su negocio" desde la plataforma.

**Estado actual: MVP en construcción.** No implementar funcionalidades de fases avanzadas (RAG, tool calling, aprobaciones, WhatsApp, automatizaciones, analytics) hasta que el MVP esté validado. Ver sección 15 (Alcance del MVP).

---

## 2. Stack tecnológico

- **Frontend/Backend:** Next.js + React + TypeScript + Tailwind CSS
- **Base de datos:** PostgreSQL + Prisma (pgvector se suma recién en la fase de RAG)
- **Auth:** Supabase Auth (o Auth.js — decidir y no mezclar ambos)
- **Storage:** Supabase Storage
- **IA:** Anthropic API (Claude), siempre a través de una capa central (ver sección 9)
- **Emails:** Resend
- **Hosting:** Vercel (app) + Cloudflare (DNS/seguridad)
- **Entorno local:** Docker (Postgres), VS Code, Claude Code
- **Testing:** Vitest (unit/integration), Playwright (e2e)
- **Versionado:** Git / GitHub

---

## 3. Arquitectura general

Monolito modular. **No crear microservicios ni introducir Kubernetes/Kafka/arquitecturas distribuidas** en esta etapa — la escalabilidad viene de una buena separación interna, no de tecnología extra.

```
Frontend
  ↓
API / Server Actions
  ↓
Services
  ↓
Repositories / Prisma
  ↓
PostgreSQL
```

Camino de la IA (cuando corresponda implementarla, ver sección 15):

```
Frontend → Backend → AI Service → LLM → Tools / RAG → Backend → Database
```

### Estructura de carpetas de referencia

```
app/
  (public)/
  dashboard/
  admin/
  api/
  login/
components/
lib/
  ai/
  auth/
  db/
  email/
  storage/
  permissions/
services/
  ai/
  bookings/
  customers/
  products/
  quotes/
prisma/
  schema.prisma
public/
tests/
docker/
docs/
CLAUDE.md
.env
.env.example
docker-compose.yml
package.json
README.md
```

No crear carpetas fuera de esta estructura sin justificarlo. No mezclar lógica de negocio dentro de componentes de UI: eso va en `services/`.

---

## 4. Multi-tenancy (crítico)

Esta es la pieza de seguridad más importante del proyecto.

- Toda entidad relevante (User, Customer, Product, Service, Booking, Quote, Document, Conversation, etc.) pertenece a una `Company` vía `company_id`.
- **Toda query a la base de datos que toque estas entidades debe filtrar por `company_id`.** No confiar en que "cada developer se va a acordar de ponerlo a mano": armar un helper/wrapper central de Prisma o un middleware que lo fuerce.
- Una empresa **nunca** puede ver, modificar ni recibir en una respuesta de IA datos de otra empresa. Esto incluye documentos, conversaciones y embeddings cuando se implemente RAG.
- Cualquier feature nueva que toque datos por-empresa debe incluir, desde el diseño, cómo se garantiza el aislamiento — no se agrega "después".

---

## 5. Autenticación y permisos

Roles definidos: `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `SELLER`, `TECHNICIAN`, `CUSTOMER`.

Distinción importante:

- **User**: persona que usa el panel administrativo.
- **Customer**: cliente de la empresa (puede eventualmente tener una cuenta de usuario asociada).

Reglas:

- Nunca confiar solamente en el frontend para permisos — toda acción sensible se valida en el backend.
- Cada acción sensible debe pasar por un chequeo de rol antes de ejecutarse (helper/middleware central, no checks sueltos repetidos).
- Las rutas del panel están protegidas por rol.

---

## 6. Reglas de la IA

- La IA **nunca** se conecta directamente a PostgreSQL. Siempre pasa por herramientas (tools) controladas por el backend: `getProduct()`, `searchProducts()`, `getPrice()`, `getStock()`, `getCustomer()`, `checkAvailability()`, `createBooking()`, `cancelBooking()`, `rescheduleBooking()`, `createQuote()`, etc.
- Cada tool valida autenticación, `company_id`, permisos y parámetros antes de tocar la base.
- La IA **nunca debe inventar** precio, stock, disponibilidad ni ningún dato — todo dato dinámico se consulta en tiempo real. Si no tiene información suficiente, debe reconocerlo o pedir intervención humana, nunca completar con una suposición.
- Toda llamada a la API de Anthropic pasa por una capa central en `lib/ai/` (client, prompts, router, tools, rag, embeddings). No hacer llamadas a Anthropic desde múltiples componentes sueltos.

---

## 7. Human in the loop

Acciones sensibles (cancelar reserva, reprogramar, modificar precios, eliminar productos, dar descuentos, devoluciones) **no se ejecutan directo por la IA**: generan una propuesta que un administrador aprueba o rechaza.

```
IA → Propone acción → Approval → Administrador → Approve/Reject → Backend → Database
```

El admin debe poder ver: qué quiso hacer la IA, por qué, con qué datos, qué cliente está involucrado. Toda aprobación/rechazo queda en `AuditLog`.

_(Esto se implementa recién en la fase correspondiente del roadmap — no antes.)_

---

## 8. RAG (cuando se implemente)

Solo para conocimiento no estructurado (manuales, catálogos en PDF, fichas técnicas, FAQs). Los datos que cambian seguido (precio, stock, disponibilidad, horarios) **siempre** se consultan a la base de datos vía tools, nunca vía RAG.

```
Documento → extracción de texto → chunks → embeddings → pgvector → búsqueda semántica → contexto → LLM → respuesta
```

Los documentos y embeddings están separados por `company_id` igual que el resto de los datos.

---

## 9. Base de datos

Modelos iniciales: `Company`, `User`, `Customer`, `Product`, `Service`, `Booking`, `Quote`, `Document`, `Conversation`, `Message`, `Approval`, `AuditLog`.

Modelos futuros (no crear todavía): `Subscription`, `Payment`, `Notification`, `Automation`, `Employee`, `Availability`, `Category`, `KnowledgeBase`, `Integration`.

Estados de `Booking`: `PENDING`, `CONFIRMED`, `CANCELLED`, `RESCHEDULED`, `COMPLETED`, `NO_SHOW`.

Migraciones siempre vía Prisma, nunca cambios manuales al schema en producción.

---

## 10. Seguridad (prioridad máxima)

- Validar inputs, autenticación, autorización y `company_id` en cada operación.
- Nunca exponer API keys ni hardcodear secretos — todo vía variables de entorno (`.env`, nunca commiteado; `.env.example` sí va en el repo).
- Proteger endpoints, aplicar rate limiting donde corresponda.
- Registrar acciones críticas (`AuditLog`).
- No acceder a la base de datos directamente desde el frontend.

---

## 11. Testing

Prioridad de cobertura: autenticación, permisos, multi-tenancy (los tests más críticos), luego productos, reservas, presupuestos, IA/tool calling, aprobaciones.

Incluir al menos un test end-to-end del flujo principal: cliente → login → reserva → email → admin aprueba → reserva confirmada.

---

## 12. Git

- Commits pequeños y descriptivos: `feat: add authentication`, `feat: add products module`, `fix: prevent cross tenant access`, etc.
- Ramas por feature: `feature/auth`, `feature/products`, `feature/bookings`, `feature/ai`, `feature/rag`.

---

## 13. Documentación

Mantener actualizado `docs/`: `architecture.md`, `database.md`, `authentication.md`, `ai.md`, `rag.md`, `permissions.md`, `multi-tenancy.md`, `bookings.md`, `roadmap.md`.

---

## 14. Cómo trabajar conmigo (Claude Code) en este proyecto

Flujo obligatorio para cualquier cambio no trivial:

1. Analizar el pedido y releer este archivo.
2. Revisar arquitectura y schema actuales.
3. Identificar archivos afectados.
4. Proponer un plan **antes de escribir código**.
5. Recién ahí implementar.
6. Crear o actualizar tests.
7. Explicar los cambios importantes.

**No hacer nunca:**

- Inventar funcionalidades que no se pidieron.
- Romper funcionalidades existentes sin avisar.
- Reescribir código innecesariamente.
- Exponer secretos.
- Acceder a la DB directo desde el frontend.
- Ignorar `company_id` o permisos en cualquier query nueva.
- Implementar features de fases posteriores a la actual del roadmap (ver sección 15) sin que se pida explícitamente.

---

## 15. Alcance del MVP (no salirse de esto todavía)

**Entra en el MVP:**

- 2-3 templates de landing editables (sin page builder libre).
- Panel admin: clientes, productos, servicios.
- Reservas (con emails automáticos vía Resend).
- Chat con IA **simple, sin RAG y sin tool calling**: el system prompt incluye directamente la info de productos/servicios de la empresa (funciona bien para catálogos chicos y es rápido de validar).

**No entra todavía (fases posteriores del roadmap):**

- RAG, tool calling, aprobaciones/human in the loop, WhatsApp, automatizaciones, analytics, pagos/planes.

Si en algún momento parece que conviene adelantar algo de esto, avisar y discutirlo — no implementarlo directamente.

---

## 16. Prioridades generales

1. Seguridad y multi-tenancy por encima de velocidad.
2. Validar con clientes piloto antes de construir features avanzadas.
3. Monolito modular simple por sobre arquitectura sofisticada prematura.
4. Cada feature: diseñada → implementada → testeada → documentada → integrada.
