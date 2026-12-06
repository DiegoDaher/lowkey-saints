# Módulo Usuarios del panel

Invitaciones, estados (Pendiente, Activo, Desactivado) y acciones por cuenta del equipo (ADM-02 y ADM-06). Las reglas, las invitaciones y los correos viven en `supabase/functions/_shared/admin-users/`.

```text
src/modules/admin-users/
├── domain/user-status.ts     # tipos del listado, etiqueta, tono, icono y ayuda por estado, filtros, fechas
├── ui/InviteUserForm.tsx     # formulario «Invitar usuario» (correo con contador y rol)
├── ui/UserCard.tsx           # tarjeta con solo las acciones que permite su estado
├── ui/UserStatusBadge.tsx    # badge de estado (texto e icono, nunca solo color)
└── ui/UserStatusFilter.tsx   # chips Todos · Pendientes · Activos · Desactivados con conteos
```

`src/components/admin/UsersWorkspace.tsx` orquesta la carga, la paginación y los mensajes.

Documentación completa: **[Usuarios y perfil](../../../docs/modulos/admin/usuarios-y-perfil.md)**.
