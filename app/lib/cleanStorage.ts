
/**
 * Guarda de forma segura un valor en localStorage.
 * Si se produce un error de cuota (QuotaExceededError), purga cachés masivas no críticas
 * (como duplicados de gps_datos que ya residen en Supabase) y reintenta el guardado
 * para evitar bloqueos y garantizar que los datos del usuario nunca se pierdan ni fallen.
 */
export function safeSetItem(key: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err: any) {
    console.warn(`[safeSetItem] Error al guardar "${key}":`, err?.name || err?.message);
    if (err?.name === "QuotaExceededError" || err?.code === 22 || String(err).includes("quota")) {
      try {
        localStorage.removeItem("gps_datos_map_v1");
        localStorage.removeItem("gps_datos_cache");
        localStorage.removeItem("bbdd_general_rows_v1");
        localStorage.setItem(key, value);
        return true;
      } catch (retryErr) {
        console.error(`[safeSetItem] Cuota excedida incluso tras liberar caché:`, retryErr);
        return false;
      }
    }
    return false;
  }
}

/**
 * Limpieza automática de claves obsoletas en localStorage para fechas >= 2026-10-17.
 * Evita que datos locales antiguos de disponibilidad, comentarios o bloques de eventos
 * reaparezcan en el cliente tras haber sido purgados de Supabase.
 */
export function pruneStaleFutureLocalStorage(_cutoffDate = "2099-12-31") {
  if (typeof window === "undefined") return;
  try {
    // Limpieza única del partido cancelado del 29/11/2026 en cachés de localStorage
    const flagKey = "purged_cancelled_match_2026_11_29_v1";
    if (localStorage.getItem(flagKey)) return;

    ["planificacion_days_v5", "planificacion_days_v4", "planificacion_days_v3", "planificacion_days_v2", "planificacion_days_v1"].forEach((k) => {
      const raw = localStorage.getItem(k);
      if (!raw || !raw.includes("2026-11-29")) return;
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const cleaned = arr.map((d: any) =>
            d?.fecha === "2026-11-29"
              ? { ...d, rival: "", evento: "", evento_am: "", evento_pm: "", evento_1: "", md: "+1 MD", resultado: "", resultado_partido: "" }
              : d
          );
          localStorage.setItem(k, JSON.stringify(cleaned));
        }
      } catch (e) {}
    });

    ["eventos_bloques_map_v5", "eventos_bloques_map_v1"].forEach((k) => {
      const raw = localStorage.getItem(k);
      if (!raw || !raw.includes("2026-11-29")) return;
      try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === "object") {
          Object.keys(obj).forEach((bk) => {
            if (bk.includes("2026-11-29") || obj[bk]?.fecha === "2026-11-29") {
              delete obj[bk];
            }
          });
          localStorage.setItem(k, JSON.stringify(obj));
        }
      } catch (e) {}
    });

    ["rival_evento_map_v1", "match_results_map_v1", "player_event_minutes_map_v1", "minutos_por_jugador_v1"].forEach((k) => {
      const raw = localStorage.getItem(k);
      if (!raw || !raw.includes("2026-11-29")) return;
      try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === "object") {
          Object.keys(obj).forEach((ok) => {
            if (ok.includes("2026-11-29")) delete obj[ok];
          });
          localStorage.setItem(k, JSON.stringify(obj));
        }
      } catch (e) {}
    });

    localStorage.setItem(flagKey, "1");
  } catch (e) {}
}
