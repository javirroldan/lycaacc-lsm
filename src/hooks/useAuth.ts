import { useCallback, useEffect, useState } from "react"
import {
  supabase,
  fetchRol,
  usuarioAEmail,
  validarCodigo,
  emailDeCuenta,
  passwordDeCuenta,
  type Rol,
} from "../lib/supabase"
import type { User } from "@supabase/supabase-js"

export function useAuth() {
  const [usuario, setUsuario] = useState<User | null>(null)
  const [rol, setRol] = useState<Rol>(null)
  const [loading, setLoading] = useState(true)

  const cargarRol = useCallback((userId: string) => {
    fetchRol(userId).then(setRol)
  }, [])

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user ?? null
      setUsuario(user)
      if (user?.id) cargarRol(user.id)
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null
      setUsuario(user)
      setRol(null)
      if (user?.id) cargarRol(user.id)
      setLoading(false)
    })
    return () => {
      sub.subscription.unsubscribe()
    }
  }, [cargarRol])

  const signIn = useCallback(async (usuarioNombre: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: usuarioAEmail(usuarioNombre),
      password,
    })
    if (data?.user) {
      setUsuario(data.user)
      cargarRol(data.user.id)
    }
    return error?.message ?? null
  }, [cargarRol])

  const iniciarPorCodigo = useCallback(
    async (codigo: string): Promise<string | null> => {
      const tipo = await validarCodigo(codigo)
      if (!tipo) return "Código inválido. Probá de nuevo."
      const email = emailDeCuenta(tipo)
      const password = passwordDeCuenta(tipo)
      if (!password) {
        return `Código correcto, pero falta VITE_${tipo.toUpperCase()}_PASSWORD en tu .env.`
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (data?.user) {
        setUsuario(data.user)
        cargarRol(data.user.id)
      }
      return error?.message ?? null
    },
    [cargarRol],
  )

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  return { usuario, rol, loading, signIn, iniciarPorCodigo, signOut }
}

export type UseAuth = ReturnType<typeof useAuth>
