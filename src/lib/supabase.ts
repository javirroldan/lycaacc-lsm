import { createClient } from "@supabase/supabase-js"

const url = import.meta.env.VITE_SUPABASE_URL ?? ""
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ""

export const supabaseConfigurado = url.startsWith("http") && anonKey.length > 20

export const supabase = createClient(
  supabaseConfigurado ? url : "http://127.0.0.1",
  supabaseConfigurado ? anonKey : "sin-configuracion",
)

export type Rol = "admin" | "editor" | "gerencia" | "editor_formaciones_locomotoras" | "editor_lavado" | "editor_basurales" | "editor_zona_critica" | "editor_fachada_entorno" | null

export const DOMINIO_ADMIN = "trenes.local"

export function usuarioAEmail(usuario: string): string {
  return usuario.includes("@") ? usuario : `${usuario}@${DOMINIO_ADMIN}`
}

export async function fetchRol(userId: string): Promise<Rol> {
  if (!supabaseConfigurado) return null
  try {
    const { data, error } = await supabase
      .from("roles")
      .select("rol")
      .eq("user_id", userId)
      .maybeSingle()
    if (error) throw error
    return ((data?.rol as Rol | undefined) ?? null) as Rol
  } catch (e) {
    console.error("Error al consultar rol desde Supabase:", e)
    return null
  }
}

// ---------- Login por código de acceso (6 dígitos) ----------
export type TipoAcceso = "admin" | "empleado" | "gerencia" | "formaciones_locomotoras" | "lavado" | "basurales" | "zona_critica" | "fachada_entorno" | null

/** Valida el código contra la nube: devuelve el tipo de cuenta o null. */
export async function validarCodigo(codigo: string): Promise<TipoAcceso> {
  if (!supabaseConfigurado) return null
  try {
    for (const tipo of ["admin", "gerencia", "empleado", "formaciones_locomotoras", "lavado", "basurales", "zona_critica", "fachada_entorno"] as const) {
      const { data, error } = await supabase.rpc("validar_codigo_acceso", {
        p_codigo: codigo,
        p_tipo: tipo,
      })
      if (error) throw error
      if (data === true) return tipo
    }
  } catch (e) {
    console.error("Error al validar código de acceso:", e)
  }
  return null
}

/** Email de la cuenta oculta correspondiente (definida en .env). */
export function emailDeCuenta(tipo: TipoAcceso): string {
  if (tipo === "empleado") return import.meta.env.VITE_EMPLEADO_EMAIL ?? "empleado@trenes.local"
  if (tipo === "gerencia") return import.meta.env.VITE_GERENCIA_EMAIL ?? "gerencia@trenes.local"
  if (tipo === "formaciones_locomotoras") return import.meta.env.VITE_FORMACIONES_LOCOMOTORAS_EMAIL ?? "formaciones_locomotoras@trenes.local"
  if (tipo === "lavado") return import.meta.env.VITE_LAVADO_EMAIL ?? "lavado@trenes.local"
  if (tipo === "basurales") return import.meta.env.VITE_BASURALES_EMAIL ?? "basurales@trenes.local"
  if (tipo === "zona_critica") return import.meta.env.VITE_ZONA_CRITICA_EMAIL ?? "zona_critica@trenes.local"
  if (tipo === "fachada_entorno") return import.meta.env.VITE_FACHADA_ENTORNO_EMAIL ?? "fachada_entorno@trenes.local"
  return import.meta.env.VITE_ADMIN_EMAIL ?? "admin@trenes.local"
}

/** Contraseña de la cuenta oculta (solo se usa tras validar el código). */
export function passwordDeCuenta(tipo: TipoAcceso): string {
  if (tipo === "empleado") return import.meta.env.VITE_EMPLEADO_PASSWORD ?? ""
  if (tipo === "gerencia") return import.meta.env.VITE_GERENCIA_PASSWORD ?? ""
  if (tipo === "formaciones_locomotoras") return import.meta.env.VITE_FORMACIONES_LOCOMOTORAS_PASSWORD ?? ""
  if (tipo === "lavado") return import.meta.env.VITE_LAVADO_PASSWORD ?? ""
  if (tipo === "basurales") return import.meta.env.VITE_BASURALES_PASSWORD ?? ""
  if (tipo === "zona_critica") return import.meta.env.VITE_ZONA_CRITICA_PASSWORD ?? ""
  if (tipo === "fachada_entorno") return import.meta.env.VITE_FACHADA_ENTORNO_PASSWORD ?? ""
  return import.meta.env.VITE_ADMIN_PASSWORD ?? ""
}
