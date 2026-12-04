# Guion E2E — US7: Multi-usuario mínimo

> Conducido con Playwright (MCP) contra `pnpm dev` (org ya creada).

1. **Registro cerrado (FR-060)**: POST público a sign-up con otra cuenta.
   ✅ 403 con mensaje claro (la UI lo muestra en /register).
2. **Escape**: `ALLOW_SIGNUP=true` reabre el registro (unit test
   registration.test.ts; requiere reinicio con la variable).
3. **Cuenta de equipo (FR-061)**: el owner crea una cuenta desde
   Configuración → Equipo (email + contraseña temporal mostrada una vez).
   ✅ El rol se elige al crear: **Administrador** (`admin`) o **Agente**
   (`member`); el default es Agente.
   ✅ El nuevo miembro puede iniciar sesión y ve la bandeja de la organización.
   ✅ Un miembro (no owner) NO puede crear cuentas (403).
4. **Roles**: el owner cambia el rol de un miembro desde la lista.
   ✅ Administrador y Agente quedan etiquetados con su nombre.
   ✅ El propietario no se puede degradar desde esa lista (403).
5. **Permisos del Agente**: en Configuración → Equipo el owner enciende
   permisos puntuales (eliminar conversaciones, etiquetas, respuestas rápidas,
   notas ajenas y etapas del embudo).
   ✅ Apagados por defecto: un Agente recibe 403 al intentar la acción.
   ✅ Encendidos: el Agente puede hacerla sin dejar de ser Agente.
   ✅ Dueño y Administrador pueden siempre, aunque los permisos estén apagados.
   ✅ Un Administrador o Agente NO puede guardar los permisos (403).
6. **Rate limit (FR-062)**: >10 logins fallidos desde la misma IP en 10 min.
   ✅ 429 "Demasiados intentos".
