import { useCallback, useEffect, useRef, useState } from "react"
import { supabase } from "../lib/supabase"
import { calcularDias } from "../lib/dates"
import { ordenarPorCriticidadLoco, semaforoLoco } from "../lib/datesLocomotoras"
import type { CamposEditablesLocomotora, Locomotora, LocomotoraDB } from "../lib/typesLocomotoras"
import {
  ordenarServicios,
  type ServicioLocomotora,
  type ServicioLocomotoraDB,
  type SituacionLocomotora,
  type TipoServicioLocomotora,
} from "../lib/typesServicios"
import { addOp, getOps, removeOp } from "../lib/offline"



// Deriva ultima, estado y servicio de la locomotora a partir del historial
// de lavados. La Situación y el Servicio de la card son los del registro más reciente.
function derivarLocomotora(l: Locomotora, historial: ServicioLocomotora[]): Locomotora {
  const ordenada = ordenarServicios(historial)
  const ultima = ordenada[0]?.fecha ?? l.ultima
  const estado = ordenada[0]?.situacion ?? l.estado
  const servicio = ordenada[0]?.servicio ?? l.servicio
  const dias = calcularDias(ultima)
  return { ...l, historial: ordenada, ultima, estado, servicio, dias, sem: semaforoLoco(dias) }
}

function aLocomotora(db: LocomotoraDB, historial: ServicioLocomotora[]): Locomotora {
  return derivarLocomotora({ ...db, dias: null, sem: "sin", historial }, historial)
}

export function useLocomotoras() {
  const [locomotoras, setLocomotoras] = useState<Locomotora[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendientes, setPendientes] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const locomotorasRef = useRef<Locomotora[]>([])

  locomotorasRef.current = locomotoras

  const refreshPendientes = useCallback(async () => {
    const [a, b] = await Promise.all([getOps("locomotoras"), getOps("serviciosLocomotoras")])
    setPendientes(a.length + b.length)
  }, [])

  const syncPending = useCallback(async () => {
    const ops = await getOps("serviciosLocomotoras")
    for (const op of ops) {
      if (op.tipo === "insert") {
        const { data, error: err } = await supabase
          .from("servicios_locomotoras")
          .upsert(op.campos as any)
          .select()
          .single()
        if (err) continue
        const real = data as ServicioLocomotoraDB
        setLocomotoras((prev) =>
          prev.map((l) =>
            l.id !== real.locomotora_id
              ? l
              : derivarLocomotora(
                  l,
                  l.historial.map((s) => (s.id === op.registroId ? (real as ServicioLocomotora) : s)),
                ),
          ),
        )
        await removeOp(op.id)
      } else if (op.tipo === "delete") {
        const { error: err } = await supabase
          .from("servicios_locomotoras")
          .delete()
          .eq("id", op.registroId)
        if (err) continue
        await removeOp(op.id)
      } else {
        const { error: err } = await supabase
          .from("servicios_locomotoras")
          .update(op.campos as any)
          .eq("id", op.registroId)
        if (err) continue
        await removeOp(op.id)
      }
    }

    const opsRow = await getOps("locomotoras")
    if (opsRow.length === 0) {
      await refreshPendientes()
      return
    }
    for (const op of opsRow) {
      const { error } = await supabase
        .from("locomotoras")
        .update(op.campos as any)
        .eq("id", op.registroId)
      if (error) continue
      await removeOp(op.id)
    }
    await refreshPendientes()
  }, [refreshPendientes])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    let res = await supabase.from("locomotoras").select("*").eq("archivada", false).order("ultima")
    // Compatibilidad: si la migración de archivado aún no se aplicó, reintentar sin filtro
    if (res.error) {
      res = await supabase.from("locomotoras").select("*").order("ultima")
    }
    const [{ data, error: err }, serviciosRes] = await Promise.all([
      Promise.resolve(res),
      supabase.from("servicios_locomotoras").select("*").order("fecha"),
    ])
    if (err) {
      setError(err.message)
    } else if (data) {
      const porLocomotora = new Map<number, ServicioLocomotora[]>()
      for (const s of (serviciosRes.data as ServicioLocomotoraDB[]) ?? []) {
        const lista = porLocomotora.get(s.locomotora_id) ?? []
        lista.push(s as ServicioLocomotora)
        porLocomotora.set(s.locomotora_id, lista)
      }
      const filas = (data as LocomotoraDB[]).filter((l) => !l.archivada)
      setLocomotoras(
        ordenarPorCriticidadLoco(filas.map((l) => aLocomotora(l, porLocomotora.get(l.id) ?? []))),
      )
    }
    setLoading(false)
  }, [])

  const aplicarCambio = useCallback(
    async (locomotoraId: number, campos: Partial<CamposEditablesLocomotora>) => {
      setLocomotoras((prev) =>
        ordenarPorCriticidadLoco(
          prev.map((l) => {
            if (l.id !== locomotoraId) return l
            const mezcla = { ...l, ...campos }
            const dias = calcularDias(mezcla.ultima)
            return { ...mezcla, dias, sem: semaforoLoco(dias) }
          }),
        ),
      )
      await addOp("locomotoras", locomotoraId, campos)
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending],
  )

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
      .channel("locomotoras-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "locomotoras" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const viejo = payload.old as Partial<LocomotoraDB>
          if (!viejo?.id) return
          setLocomotoras((prev) => prev.filter((l) => l.id !== viejo.id))
          return
        }
        const nuevo = payload.new as LocomotoraDB
        if (!nuevo?.id) return
        if (nuevo.archivada) {
          setLocomotoras((prev) => prev.filter((l) => l.id !== nuevo.id))
          return
        }
        setLocomotoras((prev) => {
          const existe = prev.some((l) => l.id === nuevo.id)
          if (existe) {
            return ordenarPorCriticidadLoco(prev.map((l) => (l.id === nuevo.id ? aLocomotora(nuevo, l.historial) : l)))
          }
          return ordenarPorCriticidadLoco([...prev, aLocomotora(nuevo, [])])
        })
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "servicios_locomotoras" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const viejo = payload.old as Partial<ServicioLocomotoraDB>
          if (!viejo?.id) return
          setLocomotoras((prev) =>
            ordenarPorCriticidadLoco(
              prev.map((l) => (l.id !== viejo.locomotora_id ? l : derivarLocomotora(l, l.historial.filter((x) => x.id !== viejo.id)))),
            ),
          )
          return
        }
        const sreg = payload.new as ServicioLocomotoraDB
        if (!sreg?.id) return
        setLocomotoras((prev) =>
          ordenarPorCriticidadLoco(
            prev.map((l) => {
              if (l.id !== sreg.locomotora_id) return l
              const existe = l.historial.some((x) => x.id === sreg.id)
              const hist = existe
                ? l.historial.map((x) => (x.id === sreg.id ? (sreg as ServicioLocomotora) : x))
                : ordenarServicios([...l.historial, sreg as ServicioLocomotora])
              return derivarLocomotora(l, hist)
            }),
          ),
        )
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") console.error("Error al suscribirse a realtime de locomotoras")
      })

    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
      void supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const mutarServicio = useCallback(
    (locomotoraId: number, nuevaHistorial: ServicioLocomotora[]) => {
      const ordenada = ordenarServicios(nuevaHistorial)
      const anterior = locomotorasRef.current.find((x) => x.id === locomotoraId)

      setLocomotoras((prev) =>
        ordenarPorCriticidadLoco(prev.map((l) => (l.id !== locomotoraId ? l : derivarLocomotora(l, ordenada)))),
      )

      if (!anterior) return
      const ultima = ordenada[0]?.fecha ?? null
      const estado = ordenada[0]?.situacion ?? anterior.estado
      const servicio = ordenada[0]?.servicio ?? anterior.servicio
      const campos: Partial<CamposEditablesLocomotora> = {}
      if (ultima !== anterior.ultima) campos.ultima = ultima
      if (estado !== anterior.estado) campos.estado = estado
      if (servicio !== anterior.servicio) campos.servicio = servicio
      if (Object.keys(campos).length > 0) void aplicarCambio(locomotoraId, campos)
    },
    [aplicarCambio],
  )

  const agregarServicio = useCallback(
    async (
      locomotoraId: number,
      fecha: string,
      situacion: SituacionLocomotora,
      servicio: TipoServicioLocomotora,
      dotacion_personal: number | null,
    ) => {
      const base = locomotorasRef.current.find((x) => x.id === locomotoraId)
      if (!base) return
      if (base.historial.some((s) => s.fecha === fecha)) return
      const tempId = -Date.now()
      const temp: ServicioLocomotora = {
        id: tempId,
        locomotora_id: locomotoraId,
        fecha,
        situacion,
        servicio,
        dotacion_personal,
        created_at: new Date().toISOString(),
      }
      mutarServicio(locomotoraId, [...base.historial, temp])
      await addOp(
        "serviciosLocomotoras",
        tempId,
        { locomotora_id: locomotoraId, fecha, situacion, servicio, dotacion_personal },
        "insert",
      )
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending, mutarServicio],
  )

  const aplicarCambioServicio = useCallback(
    async (
      servicioId: number,
      locomotoraId: number,
      fecha: string,
      situacion: SituacionLocomotora,
      servicio: TipoServicioLocomotora,
      dotacion_personal: number | null,
    ) => {
      const base = locomotorasRef.current.find((x) => x.id === locomotoraId)
      if (!base) return
      if (base.historial.some((s) => s.id !== servicioId && s.fecha === fecha)) return
      mutarServicio(
        locomotoraId,
        base.historial.map((s) => (s.id === servicioId ? { ...s, fecha, situacion, servicio, dotacion_personal } : s)),
      )
      await addOp("serviciosLocomotoras", servicioId, { fecha, situacion, servicio, dotacion_personal })
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending, mutarServicio],
  )

  const eliminarServicio = useCallback(
    async (servicioId: number, locomotoraId: number) => {
      const base = locomotorasRef.current.find((x) => x.id === locomotoraId)
      if (!base) return
      mutarServicio(
        locomotoraId,
        base.historial.filter((s) => s.id !== servicioId),
      )
      await addOp("serviciosLocomotoras", servicioId, {}, "delete")
      await refreshPendientes()
      if (navigator.onLine) syncPending()
    },
    [refreshPendientes, syncPending, mutarServicio],
  )

  return {
    locomotoras,
    loading,
    error,
    online,
    pendientes,
    aplicarCambio,
    agregarServicio,
    aplicarCambioServicio,
    eliminarServicio,
    syncPending,
    load,
    refreshPendientes,
  }
}