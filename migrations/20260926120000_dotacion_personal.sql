-- Agrega dotación de personal (1-99) a secciones operativas, excepto lavados.
alter table public.servicios_formaciones
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table public.servicios_locomotoras
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table public.basurales
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table public.zona_critica
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table public.fachada_entorno
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);
