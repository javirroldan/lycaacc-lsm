import { useCallback, useEffect, useRef, useState } from "react"
import { supabase } from "../lib/supabase"
import type { CamposEditablesFachadaEntorno, FachadaEntorno, FachadaEntornoDB, NuevaFachadaEntorno } from "../lib/typesFachadaEntorno"
import { ordenarPorRecienteFachada } from "../lib/typesFachadaEntorno"
import { addOp, getOps, removeOp } from "../lib/offline"

const TABLA = "fachada_entorno"

export function useFachadaEntorno() {
  const [registros, setRegistros] = useState<FachadaEntorno[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendientes, setPendientes] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const ref = useRef<FachadaEntorno[]>([])
  ref.current = registros

  const refreshPendientes = useCallback(async () => {
    const ops = await getOps(TABLA)
    setPendientes(ops.length)
  }, [])

  const syncPending = useCallback(async () => {
    const ops = await getOps(TABLA)
    if (ops.length === 0) return
    for (const op of ops) {
      if (op.tipo === "insert") {
        const { data, error: err } = await supabase.from(TABLA).insert([op.campos]).select().single()
        if (err) continue
        const real = data as FachadaEntornoDB
        setRegistros((prev) =>
          ordenarPorRecienteFachada([real as FachadaEntorno, ...prev.filter((z) => z.id !== op.registroId && z.id !== real.id)]),
        )
        await removeOp(op.id)
      } else if (op.tipo === "delete") {
        const { error: err } = await supabase.from(TABLA).delete().eq("id", op.registroId)
        if (err) continue
        await removeOp(op.id)
      } else {
        const { error: err } = await supabase.from(TABLA).update(op.campos).eq("id", op.registroId)
        if (err) continue
        await removeOp(op.id)
      }
    }
    await refreshPendientes()
  }, [refreshPendientes])

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error: err } = await supabase.from(TABLA).select("*").order("created_at", { ascending: false })
    if (err) setError(err.message)
    else if (data) setRegistros(ordenarPorRecienteFachada(data as FachadaEntornoDB[]))
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    refreshPendientes()

    const onOnline = () => {
      setOnline(true)
      syncPending()
    }
    const onOffline = () => setOnline(false)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)

    const channel = supabase
      .channel("fachada-entorno-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "fachada_entorno" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const viejo = payload.old as Partial<FachadaEntornoDB>
          if (!viejo?.id) return
          setRegistros((prev) => prev.filter((z) => z.id !== viejo.id))
          return
        }
        const nuevo = payload.new as FachadaEntornoDB
        if (!nuevo?.id) return
        setRegistros((prev) => {
          const existe = prev.some((z) => z.id === nuevo.id)
          if (existe) return prev.map((z) => (z.id === nuevo.id ? (nuevo as FachadaEntorno) : z))
          return ordenarPorRecienteFachada([nuevo as FachadaEntorno, ...prev.filter((z) => z.id !== nuevo.id)])
        })
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") console.error("Error realtime fachada entorno")
      })

    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
      void supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const aplicarCambio = useCallback(
    async (id: number, campos: Partial<CamposEditablesFachadaEntorno>) => {
      setRegistros((prev) => prev.map((z) => (z.id === id ? ({ ...z, ...campos } as FachadaEntorno) : z)))
      await addOp(TABLA, id, campos, "update")
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending],
  )

  const agregar = useCallback(
    async (campos: NuevaFachadaEntorno) => {
      const tempId = -Date.now()
      const temp: FachadaEntorno = { ...campos, id: tempId, created_at: new Date().toISOString() }
      setRegistros((prev) => ordenarPorRecienteFachada([temp, ...prev]))
      await addOp(TABLA, tempId, campos, "insert")
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending],
  )

  const eliminar = useCallback(
    async (id: number) => {
      setRegistros((prev) => prev.filter((z) => z.id !== id))
      await addOp(TABLA, id, {}, "delete")
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending],
  )

  return { registros, loading, error, online, pendientes, aplicarCambio, agregar, eliminar, syncPending, load, refreshPendientes }
}

export type UseFachadaEntornoResult = ReturnType<typeof useFachadaEntorno>
