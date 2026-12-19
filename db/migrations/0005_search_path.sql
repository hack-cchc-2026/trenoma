-- MODUAR · search_path fijo en las funciones de app (aviso 0011 del revisor de Supabase).
-- Sin esto, quien cree objetos con el mismo nombre en otro esquema podría desviar la función.
-- Todas usan nombres con esquema (public.*, app.*), así que un search_path vacío no cambia nada.

alter function app.claims()             set search_path = '';
alter function app.empresa_actual()     set search_path = '';
alter function app.usuario_actual()     set search_path = '';
alter function app.rol_actual()         set search_path = '';
alter function app.nombre_actual()      set search_path = '';
alter function app.registro_inmutable() set search_path = '';
alter function app.hallazgo_reglas()    set search_path = '';
alter function app.quien_actual()       set search_path = '';
