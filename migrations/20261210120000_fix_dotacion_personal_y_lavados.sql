-- Fix post-migración a Supabase:
-- 1) La migración 20260926120000_dotacion_personal.sql no quedó aplicada en el proyecto.
--    PostgREST devuelve PGRST204 ("Could not find the 'dotacion_personal' column")
--    y el front no guarda nada en Basurales/Zona crítica/Fachada ni en el historial
--    de servicios de Formaciones/Locomotoras.
-- 2) `lavados.formacion` conserva el check fijo 1..23, pero el universo de formaciones
--    es dinámico (ABM/renumeración): hay que quitarlo.

alter table if exists public.servicios_formaciones
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table if exists public.servicios_locomotoras
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table if exists public.basurales
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table if exists public.zona_critica
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table if exists public.fachada_entorno
  add column if not exists dotacion_personal smallint check (dotacion_personal between 1 and 99);

alter table if exists public.lavados
  drop constraint if exists lavados_formacion_check;

-- Refrescar el cache de esquema de PostgREST (Supabase suele hacerlo solo al aplicar DDL).
notify pgrst, 'reload schema';
