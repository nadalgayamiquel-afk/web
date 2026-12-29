"use client";

import GpsComparativeSection from "../components/GpsComparativeSection";

import { comparePlayersByTacticalPosition } from "@/app/lib/posiciones";
import React, { useEffect, useState, useRef, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getActiveJugadores, getGpsDatosReport, getOptimizadorSessionNumber, getRivalesBBDD, getReportePartidosData, getSesionesDiaRange } from "@/app/actions";
import { resolvePlanificacionMD } from "@/app/lib/planificacionMd";
import { DISPONIBILIDADES, DisponibilidadCodigo, getSemaforoEstilos } from "@/app/lib/disponibilidad";
import { getLiveClientSessionNumber } from "@/app/lib/sessionCounter";
import { ReportNav } from "@/app/informes/ReportNav";
import { useReportClubInfo } from "@/app/lib/useReportClubInfo";
import { ALL_GPS_VARIABLES, useFavoriteGpsVariables, calculateGpsMetricValue, getStoredDerivedVariables, ALIAS_MAP } from "@/app/lib/gpsVariables";
import {
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Scatter,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from "recharts";

type Jugador = {
  id: string;
  nombre: string;
  apodo: string | null;
  posicion: string | null;
  foto_url: string | null;
  fecha_nacimiento: string | null;
  activo: boolean | null;
  cor_id?: string | null;
  dorsal?: number | string | null;
};

type GpsRecord = {
  id: string;
  jugador_id: string;
  fecha: string;
  tipo_sesion: string | null;
  match_day: string | null;
  metricas: Record<string, any> | null;
};

// Claves JSONB confirmadas
const METRIC_DISTANCIA = "Distance(m)";
const METRIC_HSR = "HSR Abs (m)";
const METRIC_TOP_SPEED = "MAX Speed(km/h)";

function getTodayISO(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getAutoDay(dateStr: string): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr + "T12:00:00");
    const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    const dayName = dayNames[d.getDay()];
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dayName} ${dd}/${mm}`;
  } catch {
    return formatDateDDMMAAAA(dateStr);
  }
}

function formatDateDDMMAAAA(dateStr: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `${day}.${month}.${year}`;
  }
  return dateStr;
}

function calculateAge(fechaNacimiento: string | null): string {
  if (!fechaNacimiento) return "";
  const birthDate = new Date(fechaNacimiento);
  if (isNaN(birthDate.getTime())) return "";
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return `${age} años`;
}


function isRecordSimulado(record: any): boolean {
  if (!record || !record.metricas) return false;
  return Boolean(
    record.metricas.es_simulado ||
    record.metricas.tipo_registro === "SIMULADO" ||
    (record.metricas.colC && String(record.metricas.colC).toUpperCase().includes("SIMULA"))
  );
}

function getMetricValue(metricas: any, key: string, derivedList?: any[]): number {
  if (!metricas || typeof metricas !== "object") return 0;
  const derived = derivedList || (typeof window !== "undefined" ? getStoredDerivedVariables() : []);
  return calculateGpsMetricValue(metricas, key, derived);
}

function getJugadorDisplayName(j: Jugador): string {
  const nombre = j.nombre || "Jugador";
  if (j.apodo && j.apodo.trim() && j.apodo.toLowerCase() !== nombre.toLowerCase()) {
    return `${nombre} (${j.apodo})`;
  }
  return nombre;
}

function getPlayerFirstName(j: Jugador | null): string {
  if (!j) return "Jugador";
  if (j.apodo && j.apodo.trim()) return j.apodo;
  const nombre = j.nombre || "Jugador";
  return nombre.trim().split(" ")[0] || nombre;
}

// Componente Buscador + Desplegable para seleccionar deportistas activos
function SearchableJugadorSelect({
  jugadores,
  selectedJugadorId,
  onSelectJugador,
}: {
  jugadores: Jugador[];
  selectedJugadorId: string;
  onSelectJugador: (id: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedJugador = jugadores.find((j) => j.id === selectedJugadorId);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredJugadores = jugadores.filter(
    (j) =>
      j.nombre.toLowerCase().includes(search.toLowerCase()) ||
      (j.apodo && j.apodo.toLowerCase().includes(search.toLowerCase())) ||
      (j.posicion && j.posicion.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div ref={dropdownRef} style={{ position: "relative", minWidth: "320px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          background: "#ffffff",
          border: isOpen ? "2px solid #1e3a8a" : "1px solid #cbd5e1",
          borderRadius: "8px",
          padding: "4px 10px",
          cursor: "pointer",
          boxShadow: isOpen ? "0 0 0 3px rgba(30, 58, 138, 0.1)" : "0 1px 3px rgba(0,0,0,0.05)",
          transition: "all 0.15s ease",
        }}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span style={{ fontSize: "13px", marginRight: "8px", color: "var(--muted)" }}>⌕</span>
        <input
          type="text"
          placeholder="Escribe o selecciona deportista activo..."
          value={isOpen ? search : selectedJugador ? `${getJugadorDisplayName(selectedJugador)} · ${selectedJugador.posicion || "Sin pos."}` : ""}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            setSearch("");
            setIsOpen(true);
          }}
          style={{
            border: "none",
            background: "transparent",
            outline: "none",
            fontSize: "13.5px",
            fontWeight: 600,
            color: "#17202b",
            width: "100%",
            cursor: "text",
          }}
        />
        <span style={{ fontSize: "10px", color: "var(--muted)", transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>
          ▼
        </span>
      </div>

      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            maxHeight: "260px",
            overflowY: "auto",
            background: "#ffffff",
            borderRadius: "10px",
            boxShadow: "0 10px 24px rgba(0, 0, 0, 0.15)",
            border: "1px solid #e2e6e3",
            zIndex: 100,
            padding: "4px",
          }}
        >
          {filteredJugadores.length === 0 ? (
            <div style={{ padding: "10px", fontSize: "12px", color: "var(--muted)", textAlign: "center" }}>
              No se encontraron deportistas activos
            </div>
          ) : (
            filteredJugadores.map((j) => {
              const isSelected = j.id === selectedJugadorId;
              const displayName = getJugadorDisplayName(j);

              return (
                <div
                  key={j.id}
                  onClick={() => {
                    onSelectJugador(j.id);
                    setIsOpen(false);
                    setSearch("");
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    cursor: "pointer",
                    background: isSelected ? "#e0f2fe" : "transparent",
                    color: isSelected ? "#0369a1" : "#17202b",
                    fontWeight: isSelected ? 700 : 500,
                    fontSize: "13px",
                    transition: "background 0.15s",
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = "#f1f5f9";
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = "transparent";
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <div
                      style={{
                        width: "24px",
                        height: "24px",
                        borderRadius: "50%",
                        background: isSelected ? "#0284c7" : "#24374d",
                        color: "#ffffff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "10.5px",
                        fontWeight: 700,
                      }}
                    >
                      {j.nombre.slice(0, 2).toUpperCase()}
                    </div>
                    <span>{displayName}</span>
                  </div>
                  <span style={{ fontSize: "11px", color: isSelected ? "#0369a1" : "var(--muted)", fontWeight: 500 }}>
                    {j.posicion || "Sin pos."}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

// Función para calcular la escala de azul suave (de azul clarito a azul medio/suave, sin oscurecer en exceso)
function getMetricHeatmapColor(
  val: number,
  min: number,
  max: number
): { bg: string; color: string; fontWeight: number } {
  if (max <= min || isNaN(val) || val <= 0) {
    return { bg: "transparent", color: "#334155", fontWeight: 600 };
  }

  const ratio = Math.max(0, Math.min(1, (val - min) / (max - min)));

  // Interpolación de azul suave y elegante:
  // - ratio 0.0 (menor): rgb(246, 250, 254) (fondo casi blanco con sutil matiz azul)
  // - ratio 1.0 (mayor): rgb(160, 205, 250) (azul cielo pastel suave, sin saturar)
  const r = Math.round(246 + (160 - 246) * ratio);
  const g = Math.round(250 + (205 - 250) * ratio);
  const b = Math.round(254 + (250 - 254) * ratio);

  // Todo el texto se mantiene en azul marino oscuro (#0f172a / #1e3a8a) de alta legibilidad
  const textColor = ratio >= 0.85 ? "#1e3a8a" : "#0f172a";
  const weight = ratio >= 0.85 ? 800 : 600;

  return {
    bg: `rgb(${r}, ${g}, ${b})`,
    color: textColor,
    fontWeight: weight,
  };
}

function InformeGpsDiarioContent() {
  const searchParams = useSearchParams();
  const initialJugadorId = searchParams.get("jugadorId") || "";

  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [selectedJugadorId, setSelectedJugadorId] = useState<string>(initialJugadorId);
  const [jugador, setJugador] = useState<Jugador | null>(null);

  const [playerGpsRecords, setPlayerGpsRecords] = useState<GpsRecord[]>([]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [teamGpsRecords, setTeamGpsRecords] = useState<GpsRecord[]>([]);
  const [optimizadorSessionNum, setOptimizadorSessionNum] = useState<number>(17);
  const [loading, setLoading] = useState<boolean>(true);
  // Planificación de días: para calcular el número de microciclo de temporada
  const [planificacionDays, setPlanificacionDays] = useState<any[]>([]);
  const [mainTab, setMainTab] = useState<"gps" | "general" | "completo">("gps");
  const [subView, setSubView] = useState<"jugador" | "comparativa" | "equipo">("jugador");
  const [commentJugador, setCommentJugador] = useState<string>("");
  const [commentEquipo, setCommentEquipo] = useState<string>("");
  const [sessionHeaderComment, setSessionHeaderComment] = useState<string>("");
  const [playerComments, setPlayerComments] = useState<Record<string, string>>({});
  const [isCommentsLoaded, setIsCommentsLoaded] = useState(false);

  // Cargar planificación de días desde localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("planificacion_days_v2");
        if (raw) setPlanificacionDays(JSON.parse(raw));
      } catch (e) {}
    }
  }, []);

  // Cargar comentarios desde localStorage e importar los de cargas
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("informe_microciclo_comentarios_v1");
        const parsed = saved ? JSON.parse(saved) : {};
        
        // Auto-poblar comentarios reales de Wellness/Fisio (comentarios_jugadores_v2)
        const rawCom = localStorage.getItem("comentarios_jugadores_v2");
        if (rawCom) {
          const comArr = JSON.parse(rawCom);
          comArr.forEach((c: any) => {
            if (c.jugador_id && c.fecha && c.texto && c.jugador_id !== "TEAM") {
              const key = `${c.jugador_id}_${c.fecha}`;
              if (!parsed[key]) {
                const tipoMap: Record<string, string> = { "FIS": "Fisioterapia", "MED": "Médico", "NUT": "Nutrición", "PSI": "Psicología", "REA": "Readaptación", "WEL": "Wellness" };
                const tipoName = tipoMap[c.tipo] || "Wellness";
                parsed[key] = `(${tipoName}) ${c.texto}`;
              }
            }
          });
        }

        setPlayerComments(parsed);
      } catch (e) {
        console.warn("Error loading microciclo comments", e);
      }
      setIsCommentsLoaded(true);
    }
  }, []);

  // Guardar comentarios en localStorage al cambiar
  useEffect(() => {
    if (isCommentsLoaded && typeof window !== "undefined") {
      try {
        localStorage.setItem("informe_microciclo_comentarios_v1", JSON.stringify(playerComments));
      } catch (e) {
        console.warn("Error saving microciclo comments", e);
      }
    }
  }, [playerComments, isCommentsLoaded]);
  const [hoveredBadge, setHoveredBadge] = useState<{ id: string; text: string; x: number; y: number } | null>(null);

  // Lista de métricas GPS disponibles para los gráficos de Equipo
  // Variables GPS y Favoritas configuradas en Ajustes
  const { favoriteKeys, favoriteVariables, allVariables, derivedVariables } = useFavoriteGpsVariables();
  const [onlyFavorites, setOnlyFavorites] = useState<boolean>(true);
  const [tableMetricsOnlyFav, setTableMetricsOnlyFav] = useState<boolean>(true);

  const GPS_METRICS_LIST = ALL_GPS_VARIABLES;

  const getVariableDef = (metricKey: string) => {
    if (!metricKey) return { key: "", label: "", shortLabel: "", unit: "" };
    const foundInAll = allVariables.find((v) => v.key === metricKey);
    if (foundInAll) return foundInAll;

    const normKey = metricKey.toLowerCase().replace(/[^a-z0-9]/g, "");
    const aliases = ALIAS_MAP[normKey] || [];
    const foundByAlias = allVariables.find((v) => {
      const vNorm = v.key.toLowerCase().replace(/[^a-z0-9]/g, "");
      return aliases.includes(vNorm);
    });
    if (foundByAlias) return foundByAlias;

    const foundInDerived = derivedVariables.find((d) => d.id === metricKey || d.label === metricKey);
    if (foundInDerived) {
      return {
        key: foundInDerived.id,
        label: foundInDerived.label,
        shortLabel: foundInDerived.shortLabel || foundInDerived.label,
        unit: foundInDerived.unit,
        categoria: "Variables Derivadas" as const,
        esDerivada: true,
      };
    }

    const foundInBase = ALL_GPS_VARIABLES.find((v) => v.key === metricKey);
    if (foundInBase) return foundInBase;

    return {
      key: metricKey,
      label: metricKey.startsWith("derived_") ? "Variable Derivada" : metricKey,
      shortLabel: metricKey.startsWith("derived_") ? "Derivada" : metricKey,
      unit: "",
      categoria: "Variables Derivadas" as const,
    };
  };

  const categories = useMemo(() => {
    const cats = Array.from(new Set(allVariables.map((v) => v.categoria)));
    return cats.filter(Boolean);
  }, [allVariables]);

  const renderGpsMetricOptions = (currentVal?: string) => {
    const favList = favoriteVariables.filter((m) => m.key !== "HSR Abs (m)");
    const derivedList = allVariables.filter((v) => v.esDerivada && v.key !== "HSR Abs (m)");
    const isCurrentInFav = favList.some((m) => m.key === currentVal);
    const extraCurrent = (!isCurrentInFav && currentVal && currentVal !== "HSR Abs (m)") ? getVariableDef(currentVal) : null;

    return (
      <>
        {favList.length > 0 && (
          <optgroup label="⭐ Mis Favoritas (Ajustes)">
            {favList.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} {m.unit ? `(${m.unit})` : ""}
              </option>
            ))}
          </optgroup>
        )}
        {derivedList.length > 0 && (
          <optgroup label="➕ Variables Derivadas / Sumas">
            {derivedList.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} {m.unit ? `(${m.unit})` : ""}
              </option>
            ))}
          </optgroup>
        )}
        {extraCurrent && extraCurrent.key && (
          <optgroup label="Selección Actual">
            <option value={extraCurrent.key}>
              {extraCurrent.label} {extraCurrent.unit ? `(${extraCurrent.unit})` : ""}
            </option>
          </optgroup>
        )}
        {categories.map((cat: string) => {
          const inCat = allVariables.filter(
            (v) => v.categoria === cat && !v.esDerivada && !favList.some((f) => f.key === v.key) && v.key !== "HSR Abs (m)"
          );
          if (inCat.length === 0) return null;
          return (
            <optgroup key={cat} label={cat}>
              {inCat.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label} {m.unit ? `(${m.unit})` : ""}
                </option>
              ))}
            </optgroup>
          );
        })}
      </>
    );
  };

  const getHeaderTitle = (def: { label?: string; key: string; unit?: string }) => {
    const lbl = def.label && !def.label.startsWith("derived_") ? def.label : "Variable Derivada";
    if (!def.unit || def.unit.trim() === "" || lbl.includes(`(${def.unit})`)) {
      return lbl;
    }
    return `${lbl} (${def.unit})`;
  };

  // Estados de configuración para los dos gráficos de Equipo
  const [chart1LeftMetric, setChart1LeftMetric] = useState<string>("Distance(m)");
  const [chart1RightMetric, setChart1RightMetric] = useState<string>("MAX Speed(km/h)");
  const [chart2LeftMetric, setChart2LeftMetric] = useState<string>("MAX Speed(km/h)");
  const [chart2RightMetric, setChart2RightMetric] = useState<string>("Player Load");
  const [chart1SortMode, setChart1SortMode] = useState<"cronologico" | "valor">("cronologico");
  const [chart1SortMetric, setChart1SortMetric] = useState<string>("Distance(m)");
  const [chart2SortMode, setChart2SortMode] = useState<"cronologico" | "valor">("cronologico");
  const [chart2SortMetric, setChart2SortMetric] = useState<string>("MAX Speed(km/h)");
  const [zoomStartIdx, setZoomStartIdx] = useState<number>(0);
  const [zoomEndIdx, setZoomEndIdx] = useState<number>(0);

  const [tableMetrics, setTableMetrics] = useState<string[]>([
    "Distance(m)",
    "Distance +21 (m)",
    "Sprints Count",
    "Player Load",
    "MAX Speed(km/h)",
  ]);
  const [playerTableMetrics, setPlayerTableMetrics] = useState<string[]>([]);
  const [playerChartVars, setPlayerChartVars] = useState<string[]>([
    "Distance(m)",
    "Distance +21 (m)",
    "MAX Speed(km/h)",
    "Player Load",
  ]);
  const [playerChartComps, setPlayerChartComps] = useState<string[]>(["equipo", "equipo", "equipo", "equipo"]);

  const [gpsFilter, setGpsFilter] = useState<"TODO" | "REAL">("TODO");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("gps_filtro_tipo");
      if (stored === "REAL" || stored === "TODO") {
        setGpsFilter(stored);
      }
    }

    const handleExternalFilter = (e: any) => {
      if (e.detail === "REAL" || e.detail === "TODO") {
        setGpsFilter(e.detail);
      }
    };

    window.addEventListener("gps_filter_change", handleExternalFilter);
    return () => window.removeEventListener("gps_filter_change", handleExternalFilter);
  }, []);

  const handleFilterChange = (newFilter: "TODO" | "REAL") => {
    setGpsFilter(newFilter);
    if (typeof window !== "undefined") {
      localStorage.setItem("gps_filtro_tipo", newFilter);
      window.dispatchEvent(new CustomEvent("gps_filter_change", { detail: newFilter }));
    }
  };

  const [chart1Comment, setChart1Comment] = useState<string>("");
  const [chart2Comment, setChart2Comment] = useState<string>("");
  const [tableComment, setTableComment] = useState<string>("");
  const [equipoSessionComment, setEquipoSessionComment] = useState<string>("");

  const [ocultarSinDatos, setOcultarSinDatos] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("microciclo_ocultar_sin_datos");
      if (stored !== null) {
        setOcultarSinDatos(stored === "true");
      }
    }
  }, []);

  const handleToggleOcultarSinDatos = (checked: boolean) => {
    setOcultarSinDatos(checked);
    if (typeof window !== "undefined") {
      localStorage.setItem("microciclo_ocultar_sin_datos", String(checked));
    }
  };

  const [tableSortMode, setTableSortMode] = useState<"habitual" | "posicion" | "mayor" | "menor">("mayor");
  const [tableSortMetric, setTableSortMetric] = useState<string>("");

  const handleTableSortModeChange = (val: "habitual" | "posicion" | "mayor" | "menor") => {
    setTableSortMode(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_table_sort_mode", val);
  };

  const handleChart1SortModeChange = (val: "cronologico" | "valor") => {
    setChart1SortMode(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart1_sort_mode", val);
  };

  const handleChart2SortModeChange = (val: "cronologico" | "valor") => {
    setChart2SortMode(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart2_sort_mode", val);
  };

  const [weekMode, setWeekMode] = useState<"martes-lunes" | "lunes-domingo" | "miercoles-martes">("martes-lunes");
  const [compDistancia, setCompDistancia] = useState<string>("equipo");
  const [compHSR, setCompHSR] = useState<string>("equipo");
  const [compTopSpeed, setCompTopSpeed] = useState<string>("equipo");
  const [compPlayerLoad, setCompPlayerLoad] = useState<string>("equipo");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const c1l = localStorage.getItem("microciclo_chart1_left_metric");
      if (c1l && c1l !== "HSR Abs (m)") setChart1LeftMetric(c1l);
      const c1r = localStorage.getItem("microciclo_chart1_right_metric");
      if (c1r) {
        if (c1r === "HSR Abs (m)") {
          setChart1RightMetric("MAX Speed(km/h)");
          try { localStorage.setItem("microciclo_chart1_right_metric", "MAX Speed(km/h)"); } catch (e) {}
        } else {
          setChart1RightMetric(c1r);
        }
      }
      const c2l = localStorage.getItem("microciclo_chart2_left_metric");
      if (c2l && c2l !== "HSR Abs (m)") setChart2LeftMetric(c2l);
      const c2r = localStorage.getItem("microciclo_chart2_right_metric");
      if (c2r && c2r !== "HSR Abs (m)") setChart2RightMetric(c2r);
      const c1s = localStorage.getItem("microciclo_chart1_sort_metric");
      if (c1s && c1s !== "HSR Abs (m)") setChart1SortMetric(c1s);
      const c2s = localStorage.getItem("microciclo_chart2_sort_metric");
      if (c2s && c2s !== "HSR Abs (m)") setChart2SortMetric(c2s);

      const storedTableSort = localStorage.getItem("microciclo_table_sort_mode");
      if (storedTableSort && ["habitual", "posicion", "mayor", "menor"].includes(storedTableSort)) {
        setTableSortMode(storedTableSort as any);
      }
      const storedC1Sort = localStorage.getItem("microciclo_chart1_sort_mode");
      if (storedC1Sort === "cronologico") {
        setChart1SortMode("cronologico");
      } else {
        setChart1SortMode("cronologico");
        try { localStorage.setItem("microciclo_chart1_sort_mode", "cronologico"); } catch (e) {}
      }
      const storedC2Sort = localStorage.getItem("microciclo_chart2_sort_mode");
      if (storedC2Sort === "cronologico") {
        setChart2SortMode("cronologico");
      } else {
        setChart2SortMode("cronologico");
        try { localStorage.setItem("microciclo_chart2_sort_mode", "cronologico"); } catch (e) {}
      }

      const pcv = localStorage.getItem("microciclo_player_chart_vars");
      if (pcv) {
        try {
          const parsed = JSON.parse(pcv);
          if (Array.isArray(parsed) && parsed.length >= 4) {
            const cleaned = parsed.map((k) => (k === "HSR Abs (m)" ? "Distance +21 (m)" : k));
            setPlayerChartVars(cleaned);
            if (cleaned.some((k, i) => k !== parsed[i])) {
              localStorage.setItem("microciclo_player_chart_vars", JSON.stringify(cleaned));
            }
          }
        } catch (e) {}
      }

      const pcc = localStorage.getItem("microciclo_player_chart_comps");
      if (pcc) {
        try {
          const parsed = JSON.parse(pcc);
          if (Array.isArray(parsed) && parsed.length >= 4) {
            setPlayerChartComps(parsed);
          }
        } catch (e) {}
      }

      const ptm = localStorage.getItem("microciclo_player_table_metrics");
      if (ptm) {
        try {
          const parsed = JSON.parse(ptm);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleaned = parsed.filter((k) => k !== "HSR Abs (m)");
            setPlayerTableMetrics(cleaned);
            if (cleaned.length !== parsed.length) {
              localStorage.setItem("microciclo_player_table_metrics", JSON.stringify(cleaned));
            }
          }
        } catch (e) {}
      }

      const etm = localStorage.getItem("microciclo_equipo_table_metrics");
      if (etm) {
        try {
          const parsed = JSON.parse(etm);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleaned = parsed.filter((k) => k !== "HSR Abs (m)");
            setTableMetrics(cleaned);
            if (cleaned.length !== parsed.length) {
              localStorage.setItem("microciclo_equipo_table_metrics", JSON.stringify(cleaned));
            }
          }
        } catch (e) {}
      }
    }
  }, []);

  // Sincronizar automáticamente con las favoritas recuperadas para gráficos y tablas (Equipo y Jugador)
  const favsFingerprint = favoriteKeys.filter((k) => k !== "HSR Abs (m)").join("|");

  useEffect(() => {
    const cleanFavs = favoriteKeys.filter((k) => k !== "HSR Abs (m)");
    if (!cleanFavs || cleanFavs.length === 0) return;

    // 1. Gráficos de Equipo: inicializar con las variables favoritas del usuario si no hay selección previa
    setChart1LeftMetric((prev) => {
      const stored = typeof window !== "undefined" ? localStorage.getItem("microciclo_chart1_left_metric") : null;
      const target = (stored && stored !== "HSR Abs (m)" && cleanFavs.includes(stored)) ? stored : (cleanFavs[0] || "Distance(m)");
      return prev === target ? prev : target;
    });
    setChart1RightMetric((prev) => {
      const stored = typeof window !== "undefined" ? localStorage.getItem("microciclo_chart1_right_metric") : null;
      const target = (stored && stored !== "HSR Abs (m)" && cleanFavs.includes(stored)) ? stored : (cleanFavs[1] || "Distance +21 (m)");
      return prev === target ? prev : target;
    });
    setChart2LeftMetric((prev) => {
      const stored = typeof window !== "undefined" ? localStorage.getItem("microciclo_chart2_left_metric") : null;
      const target = (stored && stored !== "HSR Abs (m)" && cleanFavs.includes(stored)) ? stored : (cleanFavs[2] || "MAX Speed(km/h)");
      return prev === target ? prev : target;
    });
    setChart2RightMetric((prev) => {
      const stored = typeof window !== "undefined" ? localStorage.getItem("microciclo_chart2_right_metric") : null;
      const target = (stored && stored !== "HSR Abs (m)" && cleanFavs.includes(stored)) ? stored : (cleanFavs[3] || cleanFavs[4] || "Player Load");
      return prev === target ? prev : target;
    });

    // 2. Tabla de Equipo: mostrar todas las favoritas del usuario por defecto
    setTableMetrics((prev) => {
      let target = cleanFavs;
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("microciclo_equipo_table_metrics");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const cleaned = parsed.filter((k) => k !== "HSR Abs (m)" && cleanFavs.includes(k));
              if (cleaned.length > 0) target = cleaned;
            }
          } catch (e) {}
        }
      }
      if (prev.length === target.length && prev.every((v, i) => v === target[i])) return prev;
      return target;
    });

    // 3. Tabla de Jugador: mostrar todas las favoritas del usuario por defecto
    setPlayerTableMetrics((prev) => {
      let target = cleanFavs;
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("microciclo_player_table_metrics");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const cleaned = parsed.filter((k) => k !== "HSR Abs (m)" && cleanFavs.includes(k));
              if (cleaned.length > 0) target = cleaned;
            }
          } catch (e) {}
        }
      }
      if (prev.length === target.length && prev.every((v, i) => v === target[i])) return prev;
      return target;
    });

    // 4. Gráficos de Jugador: vincular a las primeras 4 favoritas del usuario
    setPlayerChartVars((prev) => {
      let target = [
        cleanFavs[0] || "Distance(m)",
        cleanFavs[1] || "Distance +21 (m)",
        cleanFavs[2] || "MAX Speed(km/h)",
        cleanFavs[3] || cleanFavs[4] || "Player Load",
      ];
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("microciclo_player_chart_vars");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length >= 4) {
              target = parsed.map((k, i) => (k === "HSR Abs (m)" ? (cleanFavs[i] || "Distance +21 (m)") : k));
            }
          } catch (e) {}
        }
      }
      if (prev.length === target.length && prev.every((v, i) => v === target[i])) return prev;
      return target;
    });
  }, [favsFingerprint]);

  const handlePlayerChartVarChange = (chartIdx: number, val: string) => {
    const next = [...playerChartVars];
    next[chartIdx] = val;
    setPlayerChartVars(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("microciclo_player_chart_vars", JSON.stringify(next));
    }
  };

  const handlePlayerChartCompChange = (chartIdx: number, val: string) => {
    const next = [...playerChartComps];
    next[chartIdx] = val;
    setPlayerChartComps(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("microciclo_player_chart_comps", JSON.stringify(next));
    }
  };

  const handlePlayerTableMetricsChange = (newMetrics: string[]) => {
    setPlayerTableMetrics(newMetrics);
    if (typeof window !== "undefined") {
      localStorage.setItem("microciclo_player_table_metrics", JSON.stringify(newMetrics));
    }
  };

  const handleTableMetricsChange = (newMetrics: string[]) => {
    setTableMetrics(newMetrics);
    if (typeof window !== "undefined") {
      localStorage.setItem("microciclo_equipo_table_metrics", JSON.stringify(newMetrics));
    }
  };

  const handleChart1SortMetricChange = (val: string) => {
    setChart1SortMetric(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart1_sort_metric", val);
  };

  const handleChart2SortMetricChange = (val: string) => {
    setChart2SortMetric(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart2_sort_metric", val);
  };

  const handleChart1LeftMetricChange = (val: string) => {
    setChart1LeftMetric(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart1_left_metric", val);
  };

  const handleChart1RightMetricChange = (val: string) => {
    setChart1RightMetric(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart1_right_metric", val);
  };

  const handleChart2LeftMetricChange = (val: string) => {
    setChart2LeftMetric(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart2_left_metric", val);
  };

  const handleChart2RightMetricChange = (val: string) => {
    setChart2RightMetric(val);
    if (typeof window !== "undefined") localStorage.setItem("microciclo_chart2_right_metric", val);
  };

  // Devuelve el número de microciclo de temporada: posición de la semana entre todas las de planificación
  function getSeasonWeek(weekStartStr: string): number {
    if (!weekStartStr) return 0;
    // 1. Calcular todas las semanas únicas de planificación ordenadas
    if (planificacionDays.length > 0) {
      const allPlanifWeekStarts = Array.from(
        new Set(planificacionDays.map((d: any) => d.fecha ? getWeekRange(d.fecha, weekMode).start : null).filter(Boolean))
      ).sort() as string[];
      const idx = allPlanifWeekStarts.indexOf(weekStartStr);
      if (idx >= 0) return idx + 1;
      // Si la semana GPS no está en planificación, buscar la más cercana
      const firstPlanif = allPlanifWeekStarts[0];
      const weekMs = 7 * 24 * 3600 * 1000;
      const diffWeeks = Math.round((new Date(weekStartStr).getTime() - new Date(firstPlanif).getTime()) / weekMs);
      if (diffWeeks >= 0) return diffWeeks + 1;
    }
    // Fallback: posición relativa entre las semanas GPS
    const allGpsWeeks = Array.from(new Set(availableDates.map(d => getWeekRange(d, weekMode).start))).sort();
    const idx2 = allGpsWeeks.indexOf(weekStartStr);
    return idx2 >= 0 ? idx2 + 1 : 0;
  }

  function getWeekRange(dateStr: string, mode: "martes-lunes" | "lunes-domingo" | "miercoles-martes") {
    if (!dateStr) return { start: "", end: "", dates: [], label: "" };
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return { start: "", end: "", dates: [], label: "" };
    const day = d.getDay(); // 0 = Sunday, 1 = Monday, 2 = Tuesday, 3 = Wednesday
    
    let startDay = 1;
    if (mode === "martes-lunes") startDay = 2;
    if (mode === "miercoles-martes") startDay = 3;

    let diff = day - startDay;
    if (diff < 0) diff += 7;
    const start = new Date(d);
    start.setDate(d.getDate() - diff);
    
    const dates = [];
    for (let i = 0; i < 7; i++) {
      const cur = new Date(start);
      cur.setDate(start.getDate() + i);
      dates.push(cur.toISOString().split('T')[0]);
    }
    
    // Generar label (ej: "mar 22 - lun 28")
    const startDate = new Date(dates[0]);
    const endDate = new Date(dates[6]);
    const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    const startDayName = dayNames[startDate.getDay()].slice(0, 3).toLowerCase();
    const endDayName = dayNames[endDate.getDay()].slice(0, 3).toLowerCase();
    const label = `${startDayName} ${startDate.getDate()} - ${endDayName} ${endDate.getDate()}`;

    return {
      start: dates[0],
      end: dates[6],
      dates,
      label
    };
  }

  const [rivalesMap, setRivalesMap] = useState<Record<string, { nombre: string; escudo?: string }>>({});
  const [escudosCatalog, setEscudosCatalog] = useState<Record<string, string>>({});
  const [manualRival, setManualRival] = useState<string>("");
  useEffect(() => {
    Promise.all([
      getRivalesBBDD().catch(() => []),
      getReportePartidosData().catch(() => null),
      getSesionesDiaRange().catch(() => []),
    ]).then(([rivalesList, partidosRes, sesionesList]: [any[], any, any[]]) => {
      const escudoByName: Record<string, string> = {};
      (rivalesList || []).forEach((r: any) => {
        const n = String(r.nombre || r.rival || "").trim().toLowerCase();
        const esc = r.escudo_url || r.escudo || "";
        if (n && esc) escudoByName[n] = esc;
      });
      setEscudosCatalog(escudoByName);
      const m: Record<string, { nombre: string; escudo?: string }> = {};
      (sesionesList || []).forEach((s: any) => {
        const f = String(s.fecha || "").slice(0, 10);
        const nom = String(s.rival || "").trim();
        if (f && nom) {
          m[f] = {
            nombre: nom,
            escudo: s.escudo_url || s.escudo || escudoByName[nom.toLowerCase()] || "",
          };
        }
      });
      const partidos = partidosRes?.partidos || [];
      partidos.forEach((p: any) => {
        const f = String(p.fecha || "").slice(0, 10);
        const nom = String(p.rival || p.nombre || "").trim();
        if (f && nom) {
          m[f] = {
            nombre: nom,
            escudo: p.escudo_url || p.escudo || escudoByName[nom.toLowerCase()] || "",
          };
        }
      });
      setRivalesMap(m);
    });
  }, []);

  const [showMediaEquipo, setShowMediaEquipo] = useState<boolean>(true);
  const currentWeekInfo = getWeekRange(selectedDate, weekMode);

  // Filtros de ordenación y formato de nombre para el Informe General
  const [sortMode, setSortMode] = useState<"alfabetico" | "dorsal" | "posicion">("alfabetico");
  const [nameDisplayMode, setNameDisplayMode] = useState<"ambos" | "entero" | "corto">("ambos");
  const [showSortMenu, setShowSortMenu] = useState<boolean>(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutsideSort(event: MouseEvent) {
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target as Node)) {
        setShowSortMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutsideSort);
    return () => document.removeEventListener("mousedown", handleClickOutsideSort);
  }, []);

  function getCustomPlayerName(j: Jugador): string {
    const apodo = j.apodo && j.apodo.trim() ? j.apodo.trim() : null;
    if (apodo) return apodo;
    const nombre = (j.nombre || "Jugador").trim();
    return nombre.split(" ")[0];
  }

  const sortedJugadores = [...jugadores].sort((a, b) => {
    if (sortMode === "dorsal") {
      const numA = Number(a.dorsal || a.cor_id || 999);
      const numB = Number(b.dorsal || b.cor_id || 999);
      return numA - numB;
    }
    if (sortMode === "posicion") {
      return comparePlayersByTacticalPosition(a, b);
    }
    // alfabetico
    return a.nombre.localeCompare(b.nombre);
  });

  const { clubName: activeTeam, clubShield, activeTemporada, setSeasonAndTeam, availableTemporadas } = useReportClubInfo();

  const isPlayerOfTeam = (j: any, teamName: string) => {
    if (!j) return false;
    const eq = (j.equipo || "").trim().toLowerCase();
    const temp = (j.temporada || "").trim().toLowerCase();
    const tn = (teamName || "").trim().toLowerCase();
    if (tn.includes("prat") || activeTemporada === "2025/26") {
      return eq.includes("prat") || temp.includes("25/26") || temp.includes("2025/26");
    }
    if (tn.includes("manresa")) {
      return eq.includes("manresa");
    }
    if (tn.includes("europa") || activeTemporada === "2026/27") {
      return eq.includes("europa") || temp.includes("26/27") || temp.includes("2026/27");
    }
    return eq === tn || eq.includes(tn);
  };

  // 1. Cargar deportistas activos
  useEffect(() => {
    async function loadJugadores() {
      try {
        const activos = await getActiveJugadores();
        if (activos && activos.length > 0) {
          const filtered = (activos as any[]).filter((j) => isPlayerOfTeam(j, activeTeam));
          setJugadores(filtered as Jugador[]);
          if (filtered.length > 0) {
            setSelectedJugadorId(filtered[0].id);
          }
        } else {
          setLoading(false);
        }
      } catch (e) {
        console.error(e);
        setLoading(false);
      }
    }
    loadJugadores();
  }, [activeTeam]);

  const [gpsRefreshTrigger, setGpsRefreshTrigger] = useState(0);

  useEffect(() => {
    const handleGpsSynced = () => setGpsRefreshTrigger((prev) => prev + 1);
    window.addEventListener("gps_synced", handleGpsSynced);
    return () => window.removeEventListener("gps_synced", handleGpsSynced);
  }, []);

  // 2. Cargar datos GPS del jugador seleccionado
  useEffect(() => {
    if (!selectedJugadorId) return;

    async function loadGpsData() {
      setLoading(true);
      try {
        const reportData = await getGpsDatosReport(selectedJugadorId);
        if (reportData.jugador) setJugador(reportData.jugador as Jugador);

        const records: GpsRecord[] = reportData.playerGps || [];
        setPlayerGpsRecords(records);

        const allTeamDates = Array.from(new Set((reportData.teamGps || []).map((r: any) => r.fecha))).filter(Boolean) as string[];
        const dates = Array.from(new Set([...records.map((r) => r.fecha), ...allTeamDates])).sort(
          (a, b) => new Date(b).getTime() - new Date(a).getTime()
        );
        setAvailableDates(dates);

        const todayStr = getTodayISO();
        let targetDate = selectedDate;
        if (!targetDate || !dates.includes(targetDate)) {
          targetDate = dates.includes(todayStr) ? todayStr : (dates[0] || todayStr);
          setSelectedDate(targetDate);
        }

        setTeamGpsRecords(reportData.teamGps || []);

        const playerWithData = (reportData.teamGps || []).find((r: any) => r.fecha === targetDate)?.jugador_id;
        if (playerWithData && !records.some((r) => r.fecha === targetDate)) {
          setSelectedJugadorId(playerWithData);
        }
      } catch (err) {
        console.error("Error al cargar datos del informe GPS:", err);
      } finally {
        setLoading(false);
      }
    }

    loadGpsData();
  }, [selectedJugadorId, gpsRefreshTrigger]);

  // Al cambiar la fecha o semana, seleccionar automáticamente un jugador que tenga datos para ese microciclo
  useEffect(() => {
    if (!selectedDate || teamGpsRecords.length === 0) return;
    const currentWeekDates = getWeekRange(selectedDate, weekMode).dates;
    const currentHasData = playerGpsRecords.some((r) => currentWeekDates.includes(r.fecha));
    if (!currentHasData) {
      const matchInWeek = teamGpsRecords.find((r) => currentWeekDates.includes(r.fecha));
      if (matchInWeek?.jugador_id) {
        setSelectedJugadorId(matchInWeek.jugador_id);
      }
    }
  }, [selectedDate, teamGpsRecords, playerGpsRecords, weekMode]);

  useEffect(() => {
    function updateSessionNum() {
      try {
        const num = getLiveClientSessionNumber(selectedDate);
        setOptimizadorSessionNum(num);
      } catch (err) {
        console.error("Error al obtener el número de sesión:", err);
      }
    }

    updateSessionNum();

    const handleEventsUpdate = () => {
      updateSessionNum();
    };

    window.addEventListener("storage", handleEventsUpdate);
    window.addEventListener("eventos_bloques_updated", handleEventsUpdate);

    return () => {
      window.removeEventListener("storage", handleEventsUpdate);
      window.removeEventListener("eventos_bloques_updated", handleEventsUpdate);
    };
  }, [selectedDate]);

    const currentRecord = playerGpsRecords.find((r) => r.fecha === selectedDate);
    const matchDay = currentRecord?.match_day || "MD-2";
    const firstName = getPlayerFirstName(jugador);

    // Extraer registros de la semana para el jugador
    const weekRecords = playerGpsRecords
      .filter(r => currentWeekInfo.dates.includes(r.fecha))
      .filter(r => gpsFilter === "TODO" || !isRecordSimulado(r));

    // Detección de simulados en la semana para el equipo
    const simulatedPlayerIdsInWeek = new Set(
      teamGpsRecords
        .filter(r => currentWeekInfo.dates.includes(r.fecha) && isRecordSimulado(r))
        .map(r => r.jugador_id)
    );
    const isPlayerSimInWeek = (playerId: string) => simulatedPlayerIdsInWeek.has(playerId);
    const isDemo = false;

    // Métricas reales para el resumen numérico (0 si no tiene datos en este microciclo)
    const jugadorDistancia = weekRecords.reduce((sum, r) => sum + getMetricValue(r.metricas, METRIC_DISTANCIA), 0);
    const jugadorHsr = weekRecords.reduce((sum, r) => sum + getMetricValue(r.metricas, METRIC_HSR), 0);
    const jugadorTopSpeed = weekRecords.length > 0 ? Math.max(...weekRecords.map(r => getMetricValue(r.metricas, METRIC_TOP_SPEED)), 0) : 0;

    // Extracción de métricas adicionales para la tabla (0 si no tiene datos)
    const durationVal = weekRecords.reduce((sum, r) => sum + (getMetricValue(r.metricas, "Duration(min)") || getMetricValue(r.metricas, "Volume(min)")), 0);
    const distanceKmVal = Math.round((jugadorDistancia / 1000) * 100) / 100;
    const sprintsVal = weekRecords.reduce((sum, r) => sum + (getMetricValue(r.metricas, "Sprints Count") || getMetricValue(r.metricas, "Sprints")), 0);
    const accDecVal = weekRecords.reduce((sum, r) => sum + (getMetricValue(r.metricas, "Accs Count") + getMetricValue(r.metricas, "Decs Count")), 0);
    const playerLoadVal = weekRecords.reduce((sum, r) => sum + getMetricValue(r.metricas, "Player Load"), 0);

    // --- Generación de datos 7 días para el gráfico combinado (Jugador vs Equipo) ---
    function getPlayerAvgForDate(dateStr: string, metric: string) {
      const record = playerGpsRecords.find((r) => r.fecha === dateStr);
      return record ? getMetricValue(record.metricas, metric) : 0;
    }

    const dayLabels = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    
    const availableWeeksOptions = Array.from(new Set(availableDates.map(d => getWeekRange(d, weekMode).start))).map(startStr => {
      const sampleDate = availableDates.find(d => getWeekRange(d, weekMode).start === startStr) || startStr;
      const wInfo = getWeekRange(sampleDate, weekMode);
      const sNum = getSeasonWeek(wInfo.start);
      return {
        start: startStr,
        end: wInfo.end,
        label: `S${sNum}: ${wInfo.start.split('-')[2]}/${wInfo.start.split('-')[1]} al ${wInfo.end.split('-')[2]}/${wInfo.end.split('-')[1]}`,
        dates: wInfo.dates,
      };
    });

    const getMDForDateStr = (dateStr: string) => {
      // 1º Planificación oficial
      const fromPlan = resolvePlanificacionMD(dateStr);
      if (fromPlan) return fromPlan;

      // 2º Registro GPS en BBDD
      const record = teamGpsRecords.find(r => r.fecha === dateStr && r.match_day && r.match_day.trim());
      if (record?.match_day) return record.match_day.trim();
      return "MD";
    };

    function getPlayerAvgForMD(metric: string, md: string): number {
      if (!md || md === "MD-?" || md === "") return 0;
      const mdRecords = playerGpsRecords.filter(r => r.match_day === md);
      if (mdRecords.length === 0) return 0;
      let sum = 0;
      let count = 0;
      mdRecords.forEach(r => {
        const val = getMetricValue(r.metricas, metric);
        if (val > 0) { sum += val; count++; }
      });
      return count > 0 ? Number((sum / count).toFixed(2)) : 0;
    }

    const compDatesDistancia = (compDistancia === "equipo" || compDistancia === "jugador-historico") ? [] : getWeekRange(compDistancia, weekMode).dates;
    const compDatesHSR = (compHSR === "equipo" || compHSR === "jugador-historico") ? [] : getWeekRange(compHSR, weekMode).dates;
    const compDatesTopSpeed = (compTopSpeed === "equipo" || compTopSpeed === "jugador-historico") ? [] : getWeekRange(compTopSpeed, weekMode).dates;
    const compDatesPlayerLoad = (compPlayerLoad === "equipo" || compPlayerLoad === "jugador-historico") ? [] : getWeekRange(compPlayerLoad, weekMode).dates;

    const weeklyPlayerData = currentWeekInfo.dates.map((dateStr, idx) => {
      const d = new Date(dateStr);
      const dayName = !isNaN(d.getTime()) ? dayLabels[d.getDay()] : "";
      const currentMd = getMDForDateStr(dateStr) || "MD-?";
      const distMeters = getPlayerAvgForDate(dateStr, METRIC_DISTANCIA);
      const teamDistMeters = compDistancia === "equipo" ? getTeamAvgForDate(dateStr, METRIC_DISTANCIA) : compDistancia === "jugador-historico" ? getPlayerAvgForMD(METRIC_DISTANCIA, currentMd) : getPlayerAvgForDate(compDatesDistancia[idx] || "", METRIC_DISTANCIA);
      
      const dynamicMetrics: Record<string, number> = {};
      playerChartVars.forEach((varKey, cIdx) => {
        const compMode = playerChartComps[cIdx] || "equipo";
        const playerVal = getPlayerAvgForDate(dateStr, varKey);
        let compVal = 0;
        if (compMode === "equipo") {
          compVal = getTeamAvgForDate(dateStr, varKey);
        } else if (compMode === "jugador-historico") {
          compVal = getPlayerAvgForMD(varKey, currentMd);
        } else {
          const compDates = getWeekRange(compMode, weekMode).dates;
          compVal = getPlayerAvgForDate(compDates[idx] || "", varKey);
        }
        dynamicMetrics[`metric_${cIdx}`] = playerVal;
        dynamicMetrics[`comp_${cIdx}`] = compVal;
      });

      return {
        name: `${dayName} ${dateStr.split('-')[2]}/${dateStr.split('-')[1]}`,
        ...dynamicMetrics,
        Distancia: Number((distMeters / 1000).toFixed(2)),
        HSR: getPlayerAvgForDate(dateStr, METRIC_HSR),
        TopSpeed: getPlayerAvgForDate(dateStr, METRIC_TOP_SPEED),
        PlayerLoad: getPlayerAvgForDate(dateStr, "Player Load"),
        Sprints: getPlayerAvgForDate(dateStr, "Sprints Count"),
        AccDec: getPlayerAvgForDate(dateStr, "Accs Count") + getPlayerAvgForDate(dateStr, "Decs Count"),
        TeamDistancia: Number((teamDistMeters / 1000).toFixed(2)),
        TeamHSR: compHSR === "equipo" ? getTeamAvgForDate(dateStr, METRIC_HSR) : compHSR === "jugador-historico" ? getPlayerAvgForMD(METRIC_HSR, currentMd) : getPlayerAvgForDate(compDatesHSR[idx] || "", METRIC_HSR),
        TeamTopSpeed: compTopSpeed === "equipo" ? getTeamAvgForDate(dateStr, METRIC_TOP_SPEED) : compTopSpeed === "jugador-historico" ? getPlayerAvgForMD(METRIC_TOP_SPEED, currentMd) : getPlayerAvgForDate(compDatesTopSpeed[idx] || "", METRIC_TOP_SPEED),
        TeamPlayerLoad: compPlayerLoad === "equipo" ? getTeamAvgForDate(dateStr, "Player Load") : compPlayerLoad === "jugador-historico" ? getPlayerAvgForMD("Player Load", currentMd) : getPlayerAvgForDate(compDatesPlayerLoad[idx] || "", "Player Load"),
        TeamSprints: getTeamAvgForDate(dateStr, "Sprints Count"),
        TeamAccDec: getTeamAvgForDate(dateStr, "Accs Count") + getTeamAvgForDate(dateStr, "Decs Count"),
      };
    });

    // --- 3. Top Speed del día ---
    const realMaxTopSpeed = playerGpsRecords.reduce(
      (max, r) => Math.max(max, getMetricValue(r.metricas, METRIC_TOP_SPEED)),
      0
    );

    const playerMaxTopSpeed = (!isDemo && realMaxTopSpeed > 0) ? Math.max(realMaxTopSpeed, jugadorTopSpeed) : 31.2;
    const percentOfMax = Math.min(100, Math.round((jugadorTopSpeed / (playerMaxTopSpeed || 1)) * 100));

    // --- Cálculos para la vista de Equipo ---
    const getPlayerWeekRecs = (playerId: string) => {
      let recs = teamGpsRecords.filter(
        (r) => r.jugador_id === playerId && currentWeekInfo.dates.includes(r.fecha)
      );
      if (recs.length === 0 && playerId === selectedJugadorId) {
        recs = playerGpsRecords.filter(
          (r) => currentWeekInfo.dates.includes(r.fecha)
        );
      }
      return recs.filter((r) => gpsFilter === "TODO" || !isRecordSimulado(r));
    };

    const getEquipoVal = (j: Jugador, metricKey: string) => {
      const playerWeekRecs = getPlayerWeekRecs(j.id);
      if (playerWeekRecs.length === 0) return 0;
      if (metricKey === "MAX Speed(km/h)") {
        return Math.max(...playerWeekRecs.map(r => getMetricValue(r.metricas, metricKey)), 0);
      }
      return playerWeekRecs.reduce((sum, r) => sum + getMetricValue(r.metricas, metricKey), 0);
    };



    // Funciones helper para obtener promedios diarios de equipo
    function getTeamAvgForDate(dateStr: string, metric: string) {
      const recordsDay = teamGpsRecords
        .filter(r => r.fecha === dateStr)
        .filter(r => gpsFilter === "TODO" || !isRecordSimulado(r));
      if (recordsDay.length === 0) return 0;
      let sum = 0;
      let count = 0;
      recordsDay.forEach(r => {
        const val = getMetricValue(r.metricas, metric);
        if (val > 0) { sum += val; count++; }
      });
      return count > 0 ? Number((sum / count).toFixed(2)) : 0;
    }

    const maxI = Math.max(0, currentWeekInfo.dates.length - 1);
    const sIdx = Math.min(zoomStartIdx, maxI);
    const eIdx = Math.max(sIdx, Math.min(zoomEndIdx === 0 && maxI > 0 ? maxI : zoomEndIdx, maxI));
    const zoomedDates = currentWeekInfo.dates.slice(sIdx, eIdx + 1);

    const rawChart1Data = zoomedDates.map(dateStr => {
      const d = new Date(dateStr);
      const dayName = !isNaN(d.getTime()) ? dayLabels[d.getDay()] : "";
      return {
        dateStr,
        name: `${dayName} ${dateStr.split('-')[2]}/${dateStr.split('-')[1]}`,
        Y1: getTeamAvgForDate(dateStr, chart1LeftMetric),
        Y2: getTeamAvgForDate(dateStr, chart1RightMetric),
        valSort: getTeamAvgForDate(dateStr, chart1SortMetric),
        pos: "", // no longer relevant for days, but kept for type compatibility if needed
      };
    });

    const chart1Data = chart1SortMode === "valor"
      ? [...rawChart1Data].sort((a, b) => b.valSort - a.valSort)
      : rawChart1Data;

    const rawChart2Data = zoomedDates.map(dateStr => {
      const d = new Date(dateStr);
      const dayName = !isNaN(d.getTime()) ? dayLabels[d.getDay()] : "";
      return {
        dateStr,
        name: `${dayName} ${dateStr.split('-')[2]}/${dateStr.split('-')[1]}`,
        Y1: getTeamAvgForDate(dateStr, chart2LeftMetric),
        Y2: getTeamAvgForDate(dateStr, chart2RightMetric),
        valSort: getTeamAvgForDate(dateStr, chart2SortMetric),
        pos: "",
      };
    });

    const chart2Data = chart2SortMode === "valor"
      ? [...rawChart2Data].sort((a, b) => b.valSort - a.valSort)
      : rawChart2Data;

    // Jugadores que han participado en alguna sesión del microciclo (semana)
    const playerHasGpsData = (j: Jugador) => {
      const playerWeekRecs = getPlayerWeekRecs(j.id);
      if (playerWeekRecs.length === 0) return false;

      return playerWeekRecs.some((r) => {
        if (!r.metricas || typeof r.metricas !== "object") return false;
        const dist = getMetricValue(r.metricas, "Distance(m)");
        const dur = getMetricValue(r.metricas, "Duration(min)");
        const pl = getMetricValue(r.metricas, "Player Load");
        const speed = getMetricValue(r.metricas, "MAX Speed(km/h)");
        if (dist > 0 || dur > 0 || pl > 0 || speed > 0) return true;
        return Object.values(r.metricas).some((v) => typeof v === "number" && v > 0);
      });
    };

    const jugadoresConDatosCount = jugadores.filter((j) => playerHasGpsData(j)).length;
    const totalJugadoresFiltrados = jugadores.length;

    const rawParticipating = (() => {
      return jugadores.filter((j) => {
        if (ocultarSinDatos && !playerHasGpsData(j)) return false;
        return true;
      });
    })();

    const filteredTableMetrics = tableMetrics.filter((k) => k !== "HSR Abs (m)");
    const activeTableMetricsList = (filteredTableMetrics.length > 0 ? filteredTableMetrics : favoriteKeys.filter((k) => k !== "HSR Abs (m)"))
      .map(getVariableDef)
      .filter(Boolean);

    // Ordenación según el modo seleccionado (habitual, posición o valor en variable seleccionada / primera visible)
    const effectiveTableSortMetric = tableSortMetric || (activeTableMetricsList[0] as any)?.key || tableMetrics[0] || "Distance(m)";
    const participatingPlayers = [...rawParticipating].sort((a, b) => {
      if (tableSortMode === "posicion") {
        return comparePlayersByTacticalPosition(a, b);
      }
      if (tableSortMode === "mayor") {
        return getEquipoVal(b, effectiveTableSortMetric) - getEquipoVal(a, effectiveTableSortMetric);
      }
      if (tableSortMode === "menor") {
        return getEquipoVal(a, effectiveTableSortMetric) - getEquipoVal(b, effectiveTableSortMetric);
      }
      // "habitual": mantener el orden habitual de la lista de la plantilla
      return jugadores.indexOf(a) - jugadores.indexOf(b);
    });

    const m1Left = getVariableDef(chart1LeftMetric);
    const m1Right = getVariableDef(chart1RightMetric);
    const m2Left = getVariableDef(chart2LeftMetric);
    const m2Right = getVariableDef(chart2RightMetric);

    return (
      <main className="gps-report-page">
        <ReportNav />
        {/* Topbar de navegación + Botón Exportar PDF */}
        <div className="gps-topbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <Link
              href="/"
              className="no-print"
              style={{
                fontSize: "11px",
                fontWeight: 800,
                color: "#1e3a8a",
                background: "#e2e8f0",
                padding: "4px 10px",
                borderRadius: "6px",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              ← Menú
            </Link>
            <span style={{ fontSize: "11px", fontWeight: 700, letterSpacing: "0.08em", color: "var(--muted)" }}>
              INFORMES · GPS DIARIO
            </span>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="no-print"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 14px",
              background: "#1e3a8a",
              color: "#ffffff",
              borderRadius: "8px",
              border: "none",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 2px 6px rgba(30, 58, 138, 0.25)",
              transition: "all 0.15s ease",
            }}
          >
            <span>📄</span> Exportar PDF
          </button>
        </div>

        {/* NIVEL 1: NAVEGACIÓN SUPERIOR (GPS | GENERAL | COMPLETO) */}
        <div className="no-print" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", margin: "14px 0 10px 0" }}>
          {[
            { id: "gps", label: "⚡ GPS", color: "#1e3a8a" },
            { id: "general", label: "📋 GENERAL", color: "#475569" },
            { id: "completo", label: "📦 COMPLETO", color: "#0f172a" },
          ].map((tab) => {
            const isActive = mainTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMainTab(tab.id as any)}
                style={{
                  padding: "8px 20px",
                  borderRadius: "10px",
                  fontSize: "13px",
                  fontWeight: 900,
                  letterSpacing: "0.04em",
                  cursor: "pointer",
                  border: isActive ? `2px solid ${tab.color}` : "1px solid #cbd5e1",
                  background: isActive ? tab.color : "#ffffff",
                  color: isActive ? "#ffffff" : "#475569",
                  boxShadow: isActive ? "0 3px 8px rgba(0,0,0,0.12)" : "0 1px 3px rgba(0,0,0,0.04)",
                  transition: "all 0.15s ease",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* NIVEL 2: SUB-VISTAS DE INFORMES (JUGADOR | COMPARATIVA | EQUIPO) */}
        <div className="no-print" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", margin: "0 0 16px 0", background: "#f8fafc", padding: "5px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
          <button
            type="button"
            onClick={() => {
              if (selectedJugadorId === "TEAM") {
                setSelectedJugadorId(jugadores.length > 0 ? jugadores[0].id : "");
              }
              setSubView("jugador");
            }}
            style={{
              flex: 1,
              padding: "7px 14px",
              borderRadius: "8px",
              fontSize: "12.5px",
              fontWeight: 800,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              background: (subView as any) === "jugador" ? "#1e3a8a" : "transparent",
              color: (subView as any) === "jugador" ? "#ffffff" : "#64748b",
              border: "none",
              boxShadow: subView === "jugador" ? "0 2px 6px rgba(30, 58, 138, 0.2)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <span>👤</span> Jugador
          </button>

          <button
            type="button"
            onClick={() => {
              if (subView === "equipo") {
                setSelectedJugadorId("TEAM");
              }
              setSubView("comparativa");
            }}
            style={{
              flex: 1,
              padding: "7px 14px",
              borderRadius: "8px",
              fontSize: "12.5px",
              fontWeight: 800,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              background: subView === "comparativa" ? "#ea580c" : "transparent",
              color: subView === "comparativa" ? "#ffffff" : "#64748b",
              border: "none",
              boxShadow: subView === "comparativa" ? "0 2px 6px rgba(234, 88, 12, 0.2)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <span>📊</span> Comparativa
          </button>

          <button
            type="button"
            onClick={() => setSubView("equipo")}
            style={{
              flex: 1,
              padding: "7px 14px",
              borderRadius: "8px",
              fontSize: "12.5px",
              fontWeight: 800,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              background: subView === "equipo" ? "#0284c7" : "transparent",
              color: subView === "equipo" ? "#ffffff" : "#64748b",
              border: "none",
              boxShadow: subView === "equipo" ? "0 2px 6px rgba(2, 132, 199, 0.2)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <span>👥</span> Equipo
          </button>
        </div>

        {/* Bar de Selección de Jugador Activo y Fecha */}
        <div className="no-print" style={{ marginBottom: "16px", display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", justifyContent: "space-between", background: "#ffffff", padding: "10px 14px", borderRadius: "10px", border: "1px solid #cbd5e1" }}>
          {subView !== "equipo" && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--navy)" }}>
                Deportista activo ({jugadores.length}):
              </label>
              <SearchableJugadorSelect
                jugadores={jugadores}
                selectedJugadorId={selectedJugadorId}
                onSelectJugador={(id) => setSelectedJugadorId(id)}
              />
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginLeft: subView === "equipo" ? "0" : "auto" }}>
            {/* Pequeña opción para cambiar de Martes-Lunes a Lunes-Domingo */}
            <div style={{ display: "flex", gap: "2px", background: "#f1f5f9", padding: "2px", borderRadius: "6px", marginRight: "6px" }}>
              <button
                onClick={() => setWeekMode("martes-lunes")}
                style={{
                  fontSize: "9px", fontWeight: 700, padding: "3px 6px", borderRadius: "4px",
                  background: weekMode === "martes-lunes" ? "#1e3a8a" : "transparent",
                  color: weekMode === "martes-lunes" ? "#ffffff" : "#64748b",
                  border: "none", cursor: "pointer", transition: "all 0.15s"
                }}
              >
                Mar - Lun
              </button>
              <button
                onClick={() => setWeekMode("miercoles-martes")}
                style={{
                  fontSize: "9px", fontWeight: 700, padding: "3px 6px", borderRadius: "4px",
                  background: weekMode === "miercoles-martes" ? "#1e3a8a" : "transparent",
                  color: weekMode === "miercoles-martes" ? "#ffffff" : "#64748b",
                  border: "none", cursor: "pointer", transition: "all 0.15s"
                }}
              >
                Mie - Mar
              </button>
              <button
                onClick={() => setWeekMode("lunes-domingo")}
                style={{
                  fontSize: "9px", fontWeight: 700, padding: "3px 6px", borderRadius: "4px",
                  background: weekMode === "lunes-domingo" ? "#1e3a8a" : "transparent",
                  color: weekMode === "lunes-domingo" ? "#ffffff" : "#64748b",
                  border: "none", cursor: "pointer", transition: "all 0.15s"
                }}
              >
                Lun - Dom
              </button>
            </div>
            
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginRight: "10px" }}>
              <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--navy)" }}>Temporada:</label>
              <select
                value={`${activeTemporada}::${activeTeam}`}
                onChange={(e) => {
                  const [tVal, teamVal] = e.target.value.split("::");
                  setSeasonAndTeam(tVal, teamVal);
                }}
                style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px", fontWeight: 700, background: "#ffffff", color: "#0f172a" }}
              >
                {availableTemporadas.map((t) => (
                  <option key={`${t.temporada}_${t.equipo}`} value={`${t.temporada}::${t.equipo}`}>
                    {t.temporada} · {t.equipo}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro Discreto de Datos: Solo REAL vs TODO (no-print para exportación PDF) */}
            <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "6px", marginRight: "10px" }}>
              <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--navy)" }}>Datos:</label>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  background: "#f1f5f9",
                  borderRadius: "6px",
                  padding: "2px",
                  border: "1px solid #cbd5e1",
                }}
              >
                <button
                  type="button"
                  onClick={() => handleFilterChange("REAL")}
                  title="Filtrar métricas 100% reales"
                  style={{
                    fontSize: "11px",
                    fontWeight: gpsFilter === "REAL" ? 800 : 600,
                    padding: "2px 8px",
                    borderRadius: "4px",
                    border: "none",
                    background: gpsFilter === "REAL" ? "#ffffff" : "transparent",
                    color: gpsFilter === "REAL" ? "#0f172a" : "#64748b",
                    boxShadow: gpsFilter === "REAL" ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                    whiteSpace: "nowrap",
                  }}
                >
                  Solo REAL
                </button>
                <button
                  type="button"
                  onClick={() => handleFilterChange("TODO")}
                  title="Ver todas las métricas (Reales y Simuladas con *)"
                  style={{
                    fontSize: "11px",
                    fontWeight: gpsFilter === "TODO" ? 800 : 600,
                    padding: "2px 8px",
                    borderRadius: "4px",
                    border: "none",
                    background: gpsFilter === "TODO" ? "#ffffff" : "transparent",
                    color: gpsFilter === "TODO" ? "#0f172a" : "#64748b",
                    boxShadow: gpsFilter === "TODO" ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                    whiteSpace: "nowrap",
                  }}
                >
                  TODO
                </button>
              </div>
            </div>

            {/* Checkbox para añadir o eliminar jugadores sin datos */}
            <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "6px", marginRight: "10px" }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "3px 9px",
                  borderRadius: "6px",
                  border: ocultarSinDatos ? "1px solid #93c5fd" : "1px solid #cbd5e1",
                  background: ocultarSinDatos ? "#eff6ff" : "#ffffff",
                  cursor: "pointer",
                  fontSize: "11.5px",
                  fontWeight: 700,
                  color: ocultarSinDatos ? "#1e40af" : "#475569",
                  userSelect: "none",
                  transition: "all 0.15s ease",
                }}
                title={ocultarSinDatos ? "Desmarcar para mostrar todos los jugadores de la plantilla" : "Marcar para ocultar jugadores sin datos en todo el microciclo"}
              >
                <input
                  type="checkbox"
                  checked={ocultarSinDatos}
                  onChange={(e) => handleToggleOcultarSinDatos(e.target.checked)}
                  style={{ cursor: "pointer", accentColor: "#1e3a8a" }}
                />
                <span>{ocultarSinDatos ? "Ocultar sin datos" : "Mostrar sin datos"}</span>
                <span style={{ fontSize: "10.5px", color: ocultarSinDatos ? "#2563eb" : "#94a3b8", fontWeight: 800 }}>
                  ({ocultarSinDatos ? `${jugadoresConDatosCount} con datos` : `${totalJugadoresFiltrados} todos`})
                </span>
              </label>
            </div>

            <label htmlFor="gps-date-select" style={{ fontSize: "12px", fontWeight: 700, color: "var(--navy)" }}>Microciclo (Semana):</label>
            {availableDates.length > 0 ? (
              <select
                id="gps-date-select"
                className="gps-date-select"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px", fontWeight: 700 }}
              >
                {/* Generar las semanas únicas basadas en las fechas disponibles */}
                {Array.from(new Set(availableDates.map(d => getWeekRange(d, weekMode).start))).sort().map((startStr, idx) => {
                  const sampleDate = availableDates.find(d => getWeekRange(d, weekMode).start === startStr) || startStr;
                  const wInfo = getWeekRange(sampleDate, weekMode);
                  return (
                    <option key={startStr} value={sampleDate}>
                      S{getSeasonWeek(startStr)} ({wInfo.label})
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                id="gps-date-select"
                type="date"
                className="gps-date-select"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px", fontWeight: 700 }}
              />
            )}
          </div>

          {isDemo && (
            <span style={{ background: "#fef3c7", color: "#92400e", fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "10px" }}>
              ⚡ DATOS DEMO
            </span>
          )}
        </div>

        {loading ? (
          <div className="gps-header-card" style={{ justifyContent: "center", padding: "20px" }}>
            <span style={{ color: "var(--muted)", fontSize: "13px" }}>Cargando informe GPS...</span>
          </div>
        ) : (
          <>
          <div className={mainTab === "completo" && subView === "jugador" ? "completo-player-report-wrapper" : ""}>
            {/* FICHA PERFIL JUGADOR (PREVIA A LOS DOS INFORMES EN COMPLETO JUGADOR) */}
            {mainTab === "completo" && subView === "jugador" && jugador && (
              <section className="gps-header-card" style={{ marginBottom: "12px" }}>
                <div className="gps-profile-block">
                  <div className="gps-profile-photo">
                    {jugador.foto_url ? (
                      <img src={jugador.foto_url || undefined} alt={jugador.nombre} />
                    ) : (
                      <span>{jugador.nombre.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="gps-profile-info">
                    <h1>{getJugadorDisplayName(jugador)}</h1>
                    <p>
                      {jugador.posicion || "Sin posición"}{calculateAge(jugador.fecha_nacimiento) ? ` · ${calculateAge(jugador.fecha_nacimiento)}` : ""}
                    </p>
                  </div>
                </div>

                <div className="gps-controls-block" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "7px", marginBottom: "4px" }}>
                    <img src={clubShield} alt={activeTeam} style={{ width: "24px", height: "24px", objectFit: "contain", background: "#ffffff", borderRadius: "4px", padding: "1px" }} />
                    <span style={{ fontSize: "12px", fontWeight: 900, color: "#1e3a8a", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                      {activeTeam}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "#1e3a8a" }}>
                      📅 {formatDateDDMMAAAA(selectedDate)}
                    </span>
                  </div>
                </div>
              </section>
            )}
            {/* BLOQUE GENERAL: INFORME REPORT SESIÓN GENERAL */}
            {(mainTab === "general" || mainTab === "completo") && (
              <div
                className={`general-report-card ${(mainTab === "completo" && (subView as any) !== "jugador") ? "has-following-report" : ""}`}
                style={{
                  background: "#ffffff",
                  padding: "16px",
                  borderRadius: "12px",
                  border: "1px solid #cbd5e1",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
                  marginBottom: (mainTab === "completo" && subView === "jugador") ? "10px" : (mainTab === "completo" ? "14px" : "0"),
                }}
              >
                {(mainTab === "completo" && subView === "jugador") ? (
                  <div style={{ borderBottom: "2px solid #0f172a", paddingBottom: "6px", marginBottom: "10px", textAlign: "center" }}>
                    <h2 style={{ fontSize: "16px", fontWeight: 900, color: "#0f172a", margin: 0, textTransform: "uppercase", letterSpacing: "-0.01em" }}>
                      INFORME GENERAL DEL MICROCICLO
                    </h2>
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "16px", alignItems: "center", marginBottom: "12px", borderBottom: "2px solid #0f172a", paddingBottom: "10px" }}>
                    {/* Arriba a la izquierda: Escudo y nombre del club */}
                    <div style={{ justifySelf: "start", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", minWidth: "75px" }}>
                      <img
                        src={clubShield}
                        alt={activeTeam}
                        style={{ width: "46px", height: "54px", objectFit: "contain", background: "#ffffff", borderRadius: "6px", padding: "2px" }}
                      />
                      <span style={{ fontSize: "11.5px", fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap" }}>
                        {activeTeam}
                      </span>
                    </div>

                    {/* Centro: Título */}
                    <div style={{ justifySelf: "center", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <h2 style={{ fontSize: "16px", fontWeight: 900, color: "#0f172a", margin: 0, textTransform: "uppercase", whiteSpace: "normal", textAlign: "center" }}>
                        INFORME GENERAL DEL MICROCICLO
                      </h2>
                    </div>

                    {/* Arriba a la derecha: Rango de Días y Semana */}
                    <div style={{ justifySelf: "end", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                          <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.2px" }}>Microciclo:</span>
                          <span className="print-only" style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a" }}>
                            {currentWeekInfo.label}
                          </span>
                          <input
                            type="text"
                            value={currentWeekInfo.label}
                            readOnly
                            key={selectedDate}
                            className="clean-header-input no-print"
                            style={{ fontSize: "11.5px", fontWeight: 800, padding: "2px 4px", borderRadius: "4px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#0f172a", outline: "none", width: "135px", textAlign: "center" }}
                          />
                        </div>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                          <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.2px" }}>Semana:</span>
                          <span className="print-only" style={{ fontSize: "11px", fontWeight: 800, color: "#1e3a8a" }}>
                            {(() => {
                              return `S${getSeasonWeek(currentWeekInfo.start)}`;
                            })()}
                          </span>
                          <input
                            type="text"
                            value={(() => {
                              return `S${getSeasonWeek(currentWeekInfo.start)}`;
                            })()}
                            readOnly
                            className="clean-header-input no-print"
                            style={{ fontSize: "11.5px", fontWeight: 800, padding: "2px 4px", borderRadius: "4px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#0f172a", outline: "none", width: "52px", textAlign: "center" }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                {/* Header Card de Jugador en Vista General (si aplica) */}
                {subView === "jugador" && jugador && mainTab !== "completo" && (
                  <section className="gps-header-card">
                    <div className="gps-profile-block">
                      <div className="gps-profile-photo">
                        {jugador.foto_url ? (
                          <img src={jugador.foto_url || undefined} alt={jugador.nombre} />
                        ) : (
                          <span>{jugador.nombre.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="gps-profile-info">
                        <h1>{getJugadorDisplayName(jugador)}</h1>
                        <p>
                          {jugador.posicion || "Sin posición"}{calculateAge(jugador.fecha_nacimiento) ? ` · ${calculateAge(jugador.fecha_nacimiento)}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="gps-controls-block no-print" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px" }}>
                      {/* Escudo Oficial de CE Europa y Nombre del Club */}
                      <div style={{ display: "flex", alignItems: "center", gap: "7px", marginBottom: "4px" }}>
                        <img src={clubShield} alt={activeTeam} style={{ width: "24px", height: "24px", objectFit: "contain", background: "#ffffff", borderRadius: "4px", padding: "1px" }} />
                        <span style={{ fontSize: "12px", fontWeight: 900, color: "#1e3a8a", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                          CE EUROPA
                        </span>
                      </div>
                    </div>
                  </section>
                )}

                {/* Comentario de Sesión editable (la frase en gris "Escribe aquí..." no sale en print si está vacía) */}
                  <div style={{ marginTop: "12px" }}>
                    <textarea
                      value={sessionHeaderComment}
                      onChange={(e) => setSessionHeaderComment(e.target.value)}
                      placeholder="Escribe aquí observaciones generales de la sesión..."
                      rows={2}
                      className={`session-header-textarea ${!sessionHeaderComment ? "no-print" : ""}`}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "6px",
                        border: "none",
                        borderLeft: "3px solid #1e3a8a",
                        fontSize: "12.5px",
                        fontFamily: "inherit",
                        color: "#0f172a",
                        outline: "none",
                        resize: "vertical",
                        background: "rgba(241, 245, 249, 0.7)",
                        transition: "all 0.15s ease",
                      }}
                      onFocus={(e) => {
                        e.currentTarget.style.background = "#ffffff";
                        e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.06)";
                      }}
                      onBlur={(e) => {
                        e.currentTarget.style.background = "rgba(241, 245, 249, 0.7)";
                        e.currentTarget.style.boxShadow = "none";
                      }}
                    />
                  </div>

                {/* Tabla del Informe General de Sesión */}
                <div style={{ overflowX: "auto", position: "relative" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                    {(subView as any) !== "jugador" && (
                    <thead>
                      <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #cbd5e1" }}>
                        {/* Encabezado Columna 1: Deportista o Día */}
                        <th style={{ padding: "6px 10px", textAlign: "left", color: "#0f172a", fontWeight: 800, position: "relative" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span>{subView === "jugador" ? "Día de la Semana" : "Deportista"}</span>

                            {/* Botón de 3 puntitos (no sale en reporte PDF / print) - Oculto en vista de jugador */}
                            {subView !== "jugador" && (
                              <div className="no-print" ref={sortMenuRef} style={{ position: "relative" }}>
                                <button
                                  type="button"
                                  onClick={() => setShowSortMenu(!showSortMenu)}
                                  style={{
                                    background: "transparent",
                                    border: "1px solid #cbd5e1",
                                    borderRadius: "4px",
                                    padding: "1px 5px",
                                    fontSize: "12px",
                                    cursor: "pointer",
                                    color: "#475569",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                  title="Opciones de ordenación y nombre"
                                >
                                  ⋮
                                </button>

                              {showSortMenu && (
                                <div style={{
                                  position: "absolute",
                                  top: "100%",
                                  right: 0,
                                  marginTop: "4px",
                                  background: "#ffffff",
                                  border: "1px solid #cbd5e1",
                                  borderRadius: "8px",
                                  boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
                                  padding: "8px 12px",
                                  zIndex: 100,
                                  minWidth: "190px",
                                  textTransform: "none",
                                  fontWeight: 400,
                                }}>
                                  <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#64748b", marginBottom: "4px", textTransform: "uppercase" }}>
                                    Ordenar por:
                                  </div>
                                  <div style={{ display: "flex", flexDirection: "column", gap: "3px", marginBottom: "8px" }}>
                                    {[
                                      { id: "alfabetico", label: "🔤 Alfabéticamente" },
                                      { id: "dorsal", label: "🔢 Dorsal" },
                                      { id: "posicion", label: "🏃 Posición" },
                                    ].map((opt) => (
                                      <label key={opt.id} style={{ fontSize: "11.5px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: sortMode === opt.id ? "#1e3a8a" : "#334155", fontWeight: sortMode === opt.id ? 700 : 400 }}>
                                        <input
                                          type="radio"
                                          name="sortMode"
                                          checked={sortMode === opt.id}
                                          onChange={() => setSortMode(opt.id as any)}
                                        />
                                        {opt.label}
                                      </label>
                                    ))}
                                  </div>

                                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "6px" }}>
                                    <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#64748b", marginBottom: "4px", textTransform: "uppercase" }}>
                                      Formato de nombre:
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                                      {[
                                        { id: "ambos", label: "Nombre y Apodo" },
                                        { id: "entero", label: "Nombre entero" },
                                        { id: "corto", label: "Nombre corto / Apodo" },
                                      ].map((opt) => (
                                        <label key={opt.id} style={{ fontSize: "11.5px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: nameDisplayMode === opt.id ? "#1e3a8a" : "#334155", fontWeight: nameDisplayMode === opt.id ? 700 : 400 }}>
                                          <input
                                            type="radio"
                                            name="nameMode"
                                            checked={nameDisplayMode === opt.id}
                                            onChange={() => setNameDisplayMode(opt.id as any)}
                                          />
                                          {opt.label}
                                        </label>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                          </div>
                        </th>
                        <th style={{ padding: "6px 8px", textAlign: "center", color: "#0f172a", fontWeight: 800, width: "65px" }}>
                          Disp.
                        </th>

                        {/* Eventos 1 a 4 del día */}
                        <th style={{ padding: "4px 2px", textAlign: "center", color: "#0f172a", fontWeight: 800, width: "65px" }}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                            <span>Video</span>
                            <span style={{ fontSize: "9.5px", fontWeight: 500, color: "#64748b" }}>09:30</span>
                          </div>
                        </th>
                        <th style={{ padding: "4px 2px", textAlign: "center", color: "#0f172a", fontWeight: 800, width: "65px" }}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                            <span>Coadyuv.</span>
                            <span style={{ fontSize: "9.5px", fontWeight: 500, color: "#64748b" }}>10:00</span>
                          </div>
                        </th>
                        <th style={{ padding: "4px 2px", textAlign: "center", color: "#0f172a", fontWeight: 800, width: "65px" }}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                            <span>Campo</span>
                            <span style={{ fontSize: "9.5px", fontWeight: 500, color: "#64748b" }}>10:45</span>
                          </div>
                        </th>
                        <th style={{ padding: "4px 2px", textAlign: "center", color: "#0f172a", fontWeight: 800, width: "65px" }}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                            <span>Optimiz.</span>
                            <span style={{ fontSize: "9.5px", fontWeight: 500, color: "#64748b" }}>12:15</span>
                          </div>
                        </th>

                        {/* Columna de Comentarios */}
                        <th style={{ padding: "6px 10px", textAlign: "left", color: "#0f172a", fontWeight: 800, minWidth: "320px" }}>
                          Comentarios
                        </th>
                      </tr>
                    </thead>
                    )}
                    <tbody>
                      {(() => {
                        const COMMENT_TYPES = [
                          { key: "wellness", code: "W", name: "Wellness", color: "#0369a1", bg: "#e0f2fe", border: "#0284c7", sampleText: "Recuperación 4/5, fatiga leve en cuadriceps." },
                          { key: "fisio", code: "F", name: "Fisioterapia", color: "#c2410c", bg: "#ffedd5", border: "#ea580c", sampleText: "Tratamiento de descarga realizado." },
                          { key: "medico", code: "M", name: "Médico", color: "#b91c1c", bg: "#fee2e2", border: "#ef4444", sampleText: "Revisión médica positiva." },
                          { key: "readapt", code: "R", name: "Readaptación", color: "#6d28d9", bg: "#f3e8ff", border: "#8b5cf6", sampleText: "Trabajo en gimnasio y campo progresivo." },
                          { key: "nutri", code: "N", name: "Nutrición", color: "#15803d", bg: "#dcfce7", border: "#22c55e", sampleText: "Pauta de suplementación ajustada." },
                          { key: "psico", code: "P", name: "Psicología", color: "#0f766e", bg: "#ccfbf1", border: "#14b8a6", sampleText: "Sesión individual completada." },
                        ];

                        if (subView === "jugador" && jugador) {
                          // VISTA INDIVIDUAL (Filas = Días del Microciclo)
                          return [...currentWeekInfo.dates].map((dateStr, idx) => {
                            const d = new Date(dateStr);
                            const dayName = !isNaN(d.getTime()) ? dayLabels[d.getDay()] : "";
                            const dateNum = !isNaN(d.getTime()) ? d.getDate() : "";
                            const md = getMDForDateStr(dateStr) || "";
                            let dispCode = "D";
                            try {
                              const dMap = JSON.parse(localStorage.getItem("disponibilidad_map_v1") || "{}");
                              dispCode = dMap[`${jugador.id}_${dateStr}`] || dMap[`${jugador.apodo || jugador.nombre}_${dateStr}`] || "D";
                            } catch (e) {}
                            const semaforo = getSemaforoEstilos(dispCode);

                            let ev1Mins = 0;
                            let ev2Mins = 0;
                            let ev3Mins = 0;
                            let ev4Mins = 0;
                            try {
                              const mMap = JSON.parse(localStorage.getItem("player_event_minutes_map_v1") || "{}");
                              const pMins = mMap[`${jugador.id}_${dateStr}`] || {};
                              ev1Mins = Number(pMins.ev1 || pMins.video || 0);
                              ev2Mins = Number(pMins.ev2 || pMins.gym || 0);
                              ev3Mins = Number(pMins.ev3 || pMins.campo || 0);
                              ev4Mins = Number(pMins.ev4 || pMins.opt || 0);
                            } catch (e) {}

                            const commentKey = `${jugador.id}_${dateStr}`;
                            const currentComment = playerComments[commentKey] || "";
                            
                            const toggleTag = (typeName: string, text: string) => {
                              const tagHeader = `(${typeName}) ${text}`;
                              if (currentComment.includes(`(${typeName})`)) {
                                const regex = new RegExp(`\\(${typeName}\\)[^\\n]*\\n?`, "g");
                                const updated = currentComment.replace(regex, "").trim();
                                setPlayerComments({ ...playerComments, [commentKey]: updated });
                              } else {
                                const updated = currentComment ? `${tagHeader}\n${currentComment}` : tagHeader;
                                setPlayerComments({ ...playerComments, [commentKey]: updated });
                              }
                            };

                            return (
                              <React.Fragment key={dateStr}>
                                {/* Discreta fila de cabecera que se repite para cada día */}
                                <tr style={{ background: "#f1f5f9", fontSize: "10px", color: "#64748b", textTransform: "uppercase" }}>
                                  <th style={{ padding: "3px 8px", textAlign: "left", fontWeight: 700, borderBottom: "1px solid #e2e8f0", width: "130px" }}>Día</th>
                                  <th style={{ padding: "3px 4px", textAlign: "center", fontWeight: 700, borderBottom: "1px solid #e2e8f0", width: "55px" }}>Disp.</th>
                                  <th style={{ padding: "3px 4px", textAlign: "center", fontWeight: 700, borderBottom: "1px solid #e2e8f0", width: "70px" }}>Video</th>
                                  <th style={{ padding: "3px 4px", textAlign: "center", fontWeight: 700, borderBottom: "1px solid #e2e8f0", width: "70px" }}>Coadyuv.</th>
                                  <th style={{ padding: "3px 4px", textAlign: "center", fontWeight: 700, borderBottom: "1px solid #e2e8f0", width: "70px" }}>{md === "MD" ? "Partido" : "Campo"}</th>
                                  <th style={{ padding: "3px 4px", textAlign: "center", fontWeight: 700, borderBottom: "1px solid #e2e8f0", width: "70px" }}>Optimiz.</th>
                                  <th style={{ padding: "3px 8px", textAlign: "left", fontWeight: 700, borderBottom: "1px solid #e2e8f0" }}>Comentarios</th>
                                </tr>

                                <tr style={{ borderBottom: "2px solid #cbd5e1", background: idx % 2 === 0 ? "#ffffff" : "#fdfdfd" }}>
                                  <td style={{ padding: "6px 8px", fontWeight: 800, color: "#0f172a" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                      <span style={{ textTransform: "capitalize" }}>{dayName} {dateNum}</span>
                                      <span style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>{md}</span>
                                    </div>
                                  </td>

                                {/* COLUMNA 1: Disponibilidad Estrecha */}
                                <td style={{ padding: "4px 4px", textAlign: "center" }}>
                                  <span style={{
                                    fontSize: "11px",
                                    fontWeight: 900,
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    background: semaforo.bg,
                                    color: semaforo.color,
                                    border: `1px solid ${semaforo.border}`,
                                    display: "inline-block",
                                    minWidth: "36px"
                                  }}>
                                    {dispCode}
                                  </span>
                                </td>

                                {/* Eventos 1 a 4 */}
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev1Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev1Mins > 0 ? `${ev1Mins}'` : "—"}
                                </td>
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev2Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev2Mins > 0 ? `${ev2Mins}'` : "—"}
                                </td>
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev3Mins > 0 || md === "MD" ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {md === "MD" ? "90'" : (ev3Mins > 0 ? `${ev3Mins}'` : "—")}
                                </td>
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev4Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev4Mins > 0 ? `${ev4Mins}'` : "—"}
                                </td>

                                {/* Columna de Comentarios */}
                                <td style={{ padding: "4px 8px" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <textarea
                                      value={playerComments[commentKey] || ""}
                                      onChange={(e) => setPlayerComments({ ...playerComments, [commentKey]: e.target.value })}
                                      placeholder="Añadir comentario..."
                                      rows={1}
                                      style={{
                                        flex: 1,
                                        padding: "4px 8px",
                                        borderRadius: "4px",
                                        border: "1px solid #cbd5e1",
                                        fontSize: "11.5px",
                                        fontFamily: "inherit",
                                        color: "#0f172a",
                                        outline: "none",
                                        resize: "vertical",
                                        background: playerComments[commentKey] ? "#ffffff" : "#fdfdfd",
                                      }}
                                    />

                                    <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                                      {COMMENT_TYPES.filter((ct) => currentComment.includes(`(${ct.name})`)).map((ct) => {
                                        return (
                                          <button
                                            key={ct.key}
                                            type="button"
                                            onClick={() => toggleTag(ct.name, ct.sampleText)}
                                            onMouseEnter={(e) => {
                                              const rect = e.currentTarget.getBoundingClientRect();
                                              setHoveredBadge({ id: `${ct.key}-${commentKey}`, text: `${ct.name}: ${ct.sampleText}`, x: rect.left, y: rect.top - 38 });
                                            }}
                                            onMouseLeave={() => setHoveredBadge(null)}
                                            style={{
                                              width: "20px",
                                              height: "20px",
                                              borderRadius: "4px",
                                              border: `2px solid ${ct.border}`,
                                              background: ct.bg,
                                              color: ct.color,
                                              fontSize: "10px",
                                              fontWeight: 900,
                                              cursor: "pointer",
                                              display: "flex",
                                              alignItems: "center",
                                              justifyContent: "center",
                                              transition: "all 0.15s ease",
                                            }}
                                            title={`Quitar ${ct.name}`}
                                          >
                                            {ct.code}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            </React.Fragment>
                            );
                          });
                        } else {
                          // VISTA EQUIPO (Filas = Jugadores)
                          return sortedJugadores.map((j, idx) => {
                            const isBaja = idx % 7 === 2;
                            const isDuda = idx % 7 === 5;
                            const dispCode = isBaja ? "NDL" : isDuda ? "NDR" : "D";
                            const semaforo = getSemaforoEstilos(dispCode);

                            const ev1Mins = 15;
                            const ev2Mins = isBaja ? 45 : 30;
                            const ev3Mins = isBaja ? 0 : 75;
                            const ev4Mins = isBaja ? 20 : 15;

                            const currentComment = playerComments[j.id] || "";
                            
                            const toggleTag = (typeName: string, text: string) => {
                              const tagHeader = `(${typeName}) ${text}`;
                              if (currentComment.includes(`(${typeName})`)) {
                                const regex = new RegExp(`\\(${typeName}\\)[^\\n]*\\n?`, "g");
                                const updated = currentComment.replace(regex, "").trim();
                                setPlayerComments({ ...playerComments, [j.id]: updated });
                              } else {
                                const updated = currentComment ? `${tagHeader}\n${currentComment}` : tagHeader;
                                setPlayerComments({ ...playerComments, [j.id]: updated });
                              }
                            };

                            return (
                              <tr key={j.id} style={{ borderBottom: "1px solid #e2e8f0", background: idx % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                                <td style={{ padding: "4px 8px", fontWeight: 800, color: "#0f172a" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    {j.foto_url ? (
                                      <img
                                        src={j.foto_url || undefined}
                                        alt={j.nombre}
                                        style={{ width: "32px", height: "32px", borderRadius: "50%", objectFit: "cover", border: "1px solid #cbd5e1" }}
                                      />
                                    ) : (
                                      <div style={{
                                        width: "32px",
                                        height: "32px",
                                        borderRadius: "50%",
                                        background: "linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)",
                                        color: "#ffffff",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        fontSize: "11px",
                                        fontWeight: 800,
                                        boxShadow: "0 1px 3px rgba(0,0,0,0.1)"
                                      }}>
                                        {j.nombre.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div style={{ display: "flex", flexDirection: "column" }}>
                                      <span style={{ fontSize: "12px", lineHeight: "1.2" }}>{getCustomPlayerName(j)}</span>
                                    </div>
                                  </div>
                                </td>

                                {/* COLUMNA 1: Disponibilidad Estrecha */}
                                <td style={{ padding: "4px 4px", textAlign: "center" }}>
                                  <span style={{
                                    fontSize: "11px",
                                    fontWeight: 900,
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    background: semaforo.bg,
                                    color: semaforo.color,
                                    border: `1px solid ${semaforo.border}`,
                                    display: "inline-block",
                                    minWidth: "36px"
                                  }}>
                                    {dispCode}
                                  </span>
                                </td>

                                {/* Eventos 1 a 4 */}
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev1Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev1Mins > 0 ? `${ev1Mins}'` : "—"}
                                </td>
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev2Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev2Mins > 0 ? `${ev2Mins}'` : "—"}
                                </td>
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev3Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev3Mins > 0 ? `${ev3Mins}'` : "—"}
                                </td>
                                <td style={{ padding: "4px 4px", textAlign: "center", fontWeight: 700, color: ev4Mins > 0 ? "#0f172a" : "#94a3b8", fontSize: "11.5px" }}>
                                  {ev4Mins > 0 ? `${ev4Mins}'` : "—"}
                                </td>

                                {/* Columna de Comentarios */}
                                <td style={{ padding: "4px 8px" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <textarea
                                      value={playerComments[j.id] || ""}
                                      onChange={(e) => setPlayerComments({ ...playerComments, [j.id]: e.target.value })}
                                      placeholder="Añadir comentario..."
                                      rows={1}
                                      style={{
                                        flex: 1,
                                        padding: "4px 8px",
                                        borderRadius: "4px",
                                        border: "1px solid #cbd5e1",
                                        fontSize: "11.5px",
                                        fontFamily: "inherit",
                                        color: "#0f172a",
                                        outline: "none",
                                        resize: "vertical",
                                        background: playerComments[j.id] ? "#ffffff" : "#fdfdfd",
                                      }}
                                    />

                                    <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                                      {COMMENT_TYPES.filter((ct) => currentComment.includes(`(${ct.name})`)).map((ct) => {
                                        return (
                                          <button
                                            key={ct.key}
                                            type="button"
                                            onClick={() => toggleTag(ct.name, ct.sampleText)}
                                            onMouseEnter={(e) => {
                                              const rect = e.currentTarget.getBoundingClientRect();
                                              setHoveredBadge({ id: `${ct.key}-${j.id}`, text: `${ct.name}: ${ct.sampleText}`, x: rect.left, y: rect.top - 38 });
                                            }}
                                            onMouseLeave={() => setHoveredBadge(null)}
                                            style={{
                                              width: "20px",
                                              height: "20px",
                                              borderRadius: "4px",
                                              border: `2px solid ${ct.border}`,
                                              background: ct.bg,
                                              color: ct.color,
                                              fontSize: "10px",
                                              fontWeight: 900,
                                              cursor: "pointer",
                                              display: "flex",
                                              alignItems: "center",
                                              justifyContent: "center",
                                              transition: "all 0.15s ease",
                                            }}
                                            title={`Quitar ${ct.name}`}
                                          >
                                            {ct.code}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          });
                        }
                      })()}
                    </tbody>
                  </table>

                  {/* Tooltip Emergente on Hover para Iniciales de Comentarios */}
                  {hoveredBadge && (
                    <div
                      style={{
                        position: "fixed",
                        left: `${hoveredBadge.x}px`,
                        top: `${hoveredBadge.y}px`,
                        transform: "translateY(-100%)",
                        background: "#0f172a",
                        color: "#ffffff",
                        padding: "6px 10px",
                        borderRadius: "6px",
                        fontSize: "11px",
                        fontWeight: 600,
                        boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
                        pointerEvents: "none",
                        zIndex: 9999,
                        maxWidth: "280px",
                      }}
                    >
                      {hoveredBadge.text}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SEPARADOR ENTRE INFORMES EN VISTA COMPLETO JUGADOR */}
            {mainTab === "completo" && subView === "jugador" && (
              <div
                className="completo-report-separator"
                style={{
                  height: "6px",
                  width: "100%",
                }}
                aria-hidden="true"
              />
            )}

            {/* VISTA GPS (VISTAS EXISTENTES DE JUGADOR / COMPARATIVA / EQUIPO) */}
            {(mainTab === "gps" || mainTab === "completo") && (
              <div>
                {/* VISTA 1: JUGADOR */}
                {subView === "jugador" && jugador && (
                  <>
                    {/* CABECERA ESTÁNDAR: ESCUDO Y CLUB A LA IZQ / TÍTULO ENMEDIO / DÍA Y MD A LA DERECHA */}
                    <div
                      className={`gps-second-header ${mainTab === "completo" ? "completo-second-header" : ""}`}
                      style={{
                        display: "grid",
                        gridTemplateColumns: mainTab === "completo" ? "1fr" : "auto 1fr auto",
                        gap: "16px",
                        alignItems: "center",
                        marginTop: mainTab === "completo" ? "6px" : "0",
                        marginBottom: mainTab === "completo" ? "8px" : "12px",
                        borderBottom: "2px solid #0f172a",
                        paddingBottom: mainTab === "completo" ? "4px" : "10px",
                      }}
                    >
                      {/* Arriba a la izquierda: Escudo y nombre del club (oculto en informe completo jugador) */}
                      <div
                        className={mainTab === "completo" ? "completo-player-header-hide" : ""}
                        style={{ justifySelf: "start", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", minWidth: "75px" }}
                      >
                        <img
                          src={clubShield}
                          alt={activeTeam}
                          style={{ width: "46px", height: "54px", objectFit: "contain", background: "#ffffff", borderRadius: "6px", padding: "2px" }}
                        />
                        <span style={{ fontSize: "11.5px", fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap" }}>
                          {activeTeam}
                        </span>
                      </div>

                      {/* Centro: Título */}
                      <div style={{ justifySelf: "center", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <h2 style={{ fontSize: mainTab === "completo" ? "15px" : "16px", fontWeight: 900, color: "#0f172a", margin: 0, textTransform: "uppercase", whiteSpace: "normal", textAlign: "center" }}>
                          INFORME GPS MICROCICLO INDIVIDUAL
                        </h2>
                      </div>

                      {/* Arriba a la derecha: Rango de Días y Semana (oculto en informe completo jugador) */}
                      <div
                        className={mainTab === "completo" ? "completo-player-header-hide" : ""}
                        style={{ justifySelf: "end", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}
                      >
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px", whiteSpace: "nowrap" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                              <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.2px" }}>Microciclo:</span>
                              <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#0f172a" }}>
                                {`${currentWeekInfo.start.slice(8, 10)}/${currentWeekInfo.start.slice(5, 7)} - ${currentWeekInfo.end.slice(8, 10)}/${currentWeekInfo.end.slice(5, 7)}`}
                              </span>
                            </div>
                            {(() => {
                              const rivalFecha = currentWeekInfo.dates.find((d) => rivalesMap[d]?.nombre);
                              let rivalInfo = rivalFecha ? rivalesMap[rivalFecha] : null;
                              if (!rivalInfo) {
                                const mdRec = (teamGpsRecords.length > 0 ? teamGpsRecords : playerGpsRecords).find(
                                  (r: any) =>
                                    currentWeekInfo.dates.includes(r.fecha) &&
                                    (String(r.md || "").toUpperCase() === "MD" || String(r.sesion || "").toUpperCase().includes("VS "))
                                );
                                const rawName = String(
                                  mdRec?.rival || mdRec?.metricas?.Rival || mdRec?.sesion || mdRec?.metricas?.Sesion || ""
                                )
                                  .replace(/^VS\s+/i, "")
                                  .trim();
                                if (rawName && !/^(MD|ENTRENAMIENTO|PARTIDO)$/i.test(rawName)) {
                                  rivalInfo = {
                                    nombre: rawName,
                                    escudo: escudosCatalog[rawName.toLowerCase()] || "",
                                  };
                                }
                              }
                              const displayRival = manualRival.trim() || rivalInfo?.nombre || "";
                              const displayEscudo = (manualRival.trim() ? escudosCatalog[manualRival.trim().toLowerCase()] : rivalInfo?.escudo) || "";
                              return (
                                <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                  <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.2px" }}>Rival:</span>
                                  {displayEscudo && (
                                    <img
                                      src={displayEscudo}
                                      alt={displayRival}
                                      style={{ width: "16px", height: "16px", objectFit: "contain" }}
                                    />
                                  )}
                                  <span className="print-only" style={{ fontSize: "10.5px", fontWeight: 800, color: "#1e3a8a" }}>
                                    {displayRival || "-"}
                                  </span>
                                  <input
                                    type="text"
                                    value={manualRival}
                                    onChange={(e) => setManualRival(e.target.value)}
                                    placeholder={rivalInfo?.nombre || "Escribir rival..."}
                                    className="clean-header-input no-print"
                                    style={{ fontSize: "10.5px", fontWeight: 800, padding: "1px 4px", borderRadius: "4px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#1e3a8a", outline: "none", width: "110px", textAlign: "right" }}
                                  />
                                </div>
                              );
                            })()}
                          </div>
                      </div>
                    </div>

                    {/* Header Card con Perfil Reducido y Foto Más Grande (solo cuando no es completo) */}
                    {mainTab !== "completo" && (
                      <section className="gps-header-card">
                        <div className="gps-profile-block">
                          <div className="gps-profile-photo">
                            {jugador.foto_url ? (
                              <img src={jugador.foto_url || undefined} alt={jugador.nombre} />
                            ) : (
                              <span>{jugador.nombre.slice(0, 2).toUpperCase()}</span>
                            )}
                          </div>
                          <div className="gps-profile-info">
                            <h1>{getJugadorDisplayName(jugador)}</h1>
                            <p>
                              {jugador.posicion || "Sin posición"}{calculateAge(jugador.fecha_nacimiento) ? ` · ${calculateAge(jugador.fecha_nacimiento)}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="gps-controls-block no-print" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px" }}>
                          {/* Escudo Oficial de CE Europa y Nombre del Club */}
                          <div style={{ display: "flex", alignItems: "center", gap: "7px", marginBottom: "4px" }}>
                            <img src={clubShield} alt={activeTeam} style={{ width: "24px", height: "24px", objectFit: "contain", background: "#ffffff", borderRadius: "4px", padding: "1px" }} />
                            <span style={{ fontSize: "12px", fontWeight: 900, color: "#1e3a8a", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                              CE EUROPA
                            </span>
                          </div>
                        </div>
                      </section>
                    )}                    {/* BLOQUE DE OBSERVACIONES / COMENTARIOS DE LA SESIÓN */}
                    <div className={!commentJugador ? "no-print" : ""} style={{ marginBottom: "16px" }}>
                      <textarea
                        value={commentJugador}
                        onChange={(e) => setCommentJugador(e.target.value)}
                        placeholder="Escribe aquí observaciones sobre la sesión del jugador..."
                        rows={2}
                        className="gps-observations-textarea"
                        style={{
                          width: "100%",
                          padding: "8px 12px",
                          borderRadius: "6px",
                          border: "none",
                          borderLeft: "3px solid #1e3a8a",
                          fontSize: "12.5px",
                          fontFamily: "inherit",
                          color: "#0f172a",
                          outline: "none",
                          resize: "vertical",
                          background: "rgba(241, 245, 249, 0.7)",
                          transition: "all 0.15s ease",
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.background = "#ffffff";
                          e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.06)";
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.background = "rgba(241, 245, 249, 0.7)";
                          e.currentTarget.style.boxShadow = "none";
                        }}
                      />
                    </div>

                    {/* GRID DE GRÁFICOS DE PROGRESIÓN SEMANAL (7 DÍAS) */}
                    {/* GRID DE GRÁFICOS DE PROGRESIÓN SEMANAL (7 DÍAS) */}
                    {/* Selector de variables GPS para los 4 gráficos */}
                    <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap" }}>Variables gráficos:</span>
                      {[0, 1, 2, 3].map((chartIdx) => (
                        <select
                          key={chartIdx}
                          value={playerChartVars[chartIdx]}
                          onChange={(e) => handlePlayerChartVarChange(chartIdx, e.target.value)}
                          style={{
                            fontSize: "11px", fontWeight: 700, padding: "4px 8px",
                            borderRadius: "6px", border: "1px solid #cbd5e1",
                            background: "#f1f5f9", color: "#0f172a", cursor: "pointer",
                            outline: "none", minWidth: "150px",
                          }}
                        >
                          <option disabled value="">Gráfico {chartIdx + 1}:</option>
                          {renderGpsMetricOptions(playerChartVars[chartIdx])}
                        </select>
                      ))}
                      <button
                        type="button"
                        className="no-print"
                        onClick={() => setShowMediaEquipo((v) => !v)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "8px",
                          border: showMediaEquipo ? "1px solid #ea580c" : "1px solid #cbd5e1",
                          background: showMediaEquipo ? "#fff7ed" : "#f1f5f9",
                          color: showMediaEquipo ? "#c2410c" : "#475569",
                          fontSize: "11px",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        {showMediaEquipo ? "Ocultar Media Eq." : "Mostrar Media Eq."}
                      </button>
                    </div>
                    <div className="microciclo-player-charts-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginBottom: "16px" }}>
                      {playerChartVars.map((varKey, idx) => {
                        const def = getVariableDef(varKey);
                        const compMode = playerChartComps[idx] || "equipo";
                        const lineName = compMode === "equipo" ? "Media Eq." : compMode === "jugador-historico" ? "Media Histórica MD" : `Sem. ${compMode.split('-')[2]}/${compMode.split('-')[1]}`;
                        const barKey = `metric_${idx}`;
                        const lineKey = `comp_${idx}`;
                        return (
                        <div key={idx} className="gps-chart-card" style={{ background: "#ffffff", padding: "16px", borderRadius: "12px", border: "1px solid #cbd5e1", boxShadow: "0 2px 8px rgba(0,0,0,0.04)", position: "relative" }}>
                          <div className="no-print" style={{ position: "absolute", top: 12, right: 12, zIndex: 10 }}>
                             <select style={{ fontSize: 10, padding: "2px 4px", borderRadius: 4, border: "1px solid #cbd5e1", color: "#64748b", background: "#f8fafc", cursor: "pointer", outline: "none" }} value={compMode} onChange={(e) => handlePlayerChartCompChange(idx, e.target.value)}>
                                <option value="equipo">Comparar: Equipo</option>
                                <option value="jugador-historico">Comparar: Histórico MD</option>
                                {availableWeeksOptions.map(w => <option key={w.start} value={w.start}>Comparar: {w.label}</option>)}
                             </select>
                          </div>
                          <h3 style={{ fontSize: "13px", fontWeight: 800, textTransform: "uppercase", color: "#0f172a", margin: "0 0 12px 0", textAlign: "center", paddingRight: 40, paddingLeft: 40 }}>
                            {def.label} {def.unit ? `(${def.unit})` : ""}
                          </h3>
                          <div style={{ width: "100%", height: 210 }}>
                            <ResponsiveContainer width="100%" height="90%">
                              <ComposedChart data={weeklyPlayerData} barCategoryGap="8%" margin={{ top: 22, right: 16, left: -15, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                                <XAxis dataKey="name" stroke="#000000" tick={{ fontSize: 8.5, fontWeight: 700 }} padding={{ left: 6, right: 6 }} />
                                <YAxis stroke="#000000" tick={{ fontSize: 9, fontWeight: 700, fill: "#000000" }} unit={def.unit ? ` ${def.unit}` : ""} domain={[0, 'auto'] as any} />
                                <Tooltip contentStyle={{ borderRadius: "8px", fontSize: "11px" }} />
                                <Bar dataKey={barKey} name="Jugador" fill="#1e3a8a" radius={[4, 4, 0, 0]} barSize={26}>
                                  <LabelList dataKey={barKey} position="insideBottom" fill="#ffffff" style={{ fontSize: "9px", fontWeight: 800 }} formatter={(val: any) => typeof val === "number" && val > 0 ? (val >= 100 ? Math.round(val).toLocaleString() : val.toLocaleString()) : ""} />
                                </Bar>
                                {!showMediaEquipo ? null : (
                                <Line type="monotone" dataKey={lineKey} name={lineName} stroke="#ea580c" strokeWidth={2.5} dot={{ r: 3, fill: "#ea580c" }}>
                                  <LabelList dataKey={lineKey} position="top" fill="#ea580c" style={{ fontSize: "9px", fontWeight: 800 }} formatter={(val: any) => typeof val === "number" && val > 0 ? (val >= 100 ? Math.round(val).toLocaleString() : val.toLocaleString()) : ""} />
                                </Line>
                                )}
                              </ComposedChart>
                            </ResponsiveContainer>
                          </div>
                          <div className="gps-chart-legend" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "16px", marginTop: "10px", fontSize: "11px", fontWeight: 800 }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                              <span style={{ display: "inline-block", width: "11px", height: "11px", borderRadius: "2px", background: "#1e3a8a", flexShrink: 0 }} />
                              <span style={{ color: "#1e3a8a" }}>{firstName}</span>
                            </div>
                            {showMediaEquipo && (
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                                <span style={{ display: "inline-block", width: "11px", height: "11px", borderRadius: "2px", background: "#ea580c", flexShrink: 0 }} />
                                <span style={{ color: "#ea580c" }}>{lineName}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )})}
                    </div>

                    {/* 3. TABLA MATRICIAL DE MÉTRICAS (ESTILO EQUIPO PERO POR DÍA) */}
                    {(() => {
                      const filteredPlayerMetrics = playerTableMetrics.filter((k) => k !== "HSR Abs (m)");
                      const activeTableMetricsList = (filteredPlayerMetrics.length > 0 ? filteredPlayerMetrics : favoriteKeys.filter((k) => k !== "HSR Abs (m)")).map(getVariableDef).filter(Boolean);
                      
                      // Días a mostrar: los del microciclo
                      let displayDays = [...currentWeekInfo.dates];

                      // Ordenar días si se selecciona (por defecto 'mayor')
                      if (tableSortMode === "mayor" || tableSortMode === "menor") {
                        const effectiveMetricKey = tableSortMetric || activeTableMetricsList[0]?.key;
                        if (effectiveMetricKey) {
                          displayDays.sort((a, b) => {
                            const recA = playerGpsRecords.find(r => r.fecha === a);
                            const valA = recA ? getMetricValue(recA.metricas, effectiveMetricKey) : 0;
                            const recB = playerGpsRecords.find(r => r.fecha === b);
                            const valB = recB ? getMetricValue(recB.metricas, effectiveMetricKey) : 0;
                            return tableSortMode === "mayor" ? valB - valA : valA - valB;
                          });
                        }
                      }

                      // Estadísticas para heatmap por columna
                      const metricStats = activeTableMetricsList.reduce<Record<string, { min: number; max: number; avg: number }>>((acc, m) => {
                        const vals = currentWeekInfo.dates.map(dateStr => {
                          const r = playerGpsRecords.find(rec => rec.fecha === dateStr);
                          return r ? getMetricValue(r.metricas, m.key) : 0;
                        }).filter(v => v > 0); // Solo tenemos en cuenta días con datos para el min/max
                        
                        const min = vals.length > 0 ? Math.min(...vals) : 0;
                        const max = vals.length > 0 ? Math.max(...vals) : 0;
                        const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
                        acc[m.key] = { min, max, avg };
                        return acc;
                      }, {});

                      return (
                        <div className="team-gps-table-card" style={{ background: "#ffffff", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", marginTop: "12px", boxShadow: "0 1px 4px rgba(0,0,0,0.03)", pageBreakInside: "avoid" }}>
                          {/* Cabecera de la tabla */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <h3 style={{ fontSize: "12.5px", fontWeight: 800, color: "#0f172a", margin: 0, textTransform: "uppercase", letterSpacing: "0.02em" }}>
                                📋 Resumen de Variables GPS por Jugador
                              </h3>
                              <span style={{ fontSize: "10px", fontWeight: 700, color: "#0284c7", background: "#e0f2fe", padding: "1px 6px", borderRadius: "10px" }}>
                                {currentWeekInfo.label}
                              </span>
                            </div>

                            {/* Controles */}
                            <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#475569" }}>Ordenar:</span>
                                <select
                                  value={tableSortMode === "posicion" ? "habitual" : tableSortMode} // Ignoramos 'posicion' para dias
                                  onChange={(e) => setTableSortMode(e.target.value as any)}
                                  style={{
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    border: "1px solid #cbd5e1",
                                    fontSize: "10px",
                                    fontWeight: 700,
                                    background: "#ffffff",
                                    color: "#0f172a",
                                    outline: "none",
                                    cursor: "pointer",
                                  }}
                                >
                                  <option value="habitual">Orden cronológico</option>
                                  <option value="mayor">Mayor a menor (↓)</option>
                                  <option value="menor">Menor a mayor (↑)</option>
                                </select>
                              </div>

                              <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                                <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#475569" }}>Escala:</span>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#f8fafc", padding: "2px 7px", borderRadius: "5px", border: "1px solid #cbd5e1" }}>
                                  <span style={{ fontSize: "9px", color: "#64748b", fontWeight: 700 }}>Clarito</span>
                                  <div style={{ width: "42px", height: "8px", borderRadius: "3px", background: "linear-gradient(to right, rgb(246, 250, 254), rgb(160, 205, 250))", border: "0.5px solid #cbd5e1" }} />
                                  <span style={{ fontSize: "9px", color: "#1e3a8a", fontWeight: 800 }}>Azul suave</span>
                                </div>
                              </div>

                              <div style={{ display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                                <span style={{ fontSize: "10.5px", fontWeight: 600, color: "#64748b", marginRight: "2px" }}>Variables:</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cleanFavs = favoriteKeys.filter((k) => k !== "HSR Abs (m)");
                                    handlePlayerTableMetricsChange(cleanFavs);
                                  }}
                                  title="Cargar todas tus variables favoritas configuradas en Ajustes"
                                  style={{
                                    fontSize: "9.5px",
                                    fontWeight: 800,
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    border: "1px solid #bfdbfe",
                                    background: "#eff6ff",
                                    color: "#1e3a8a",
                                    cursor: "pointer",
                                  }}
                                >
                                  ⭐ Todas las Favoritas
                                </button>
                                {favoriteVariables.filter((m) => m.key !== "HSR Abs (m)").map((m) => {
                                  const isSelected = playerTableMetrics.includes(m.key);
                                  return (
                                    <button
                                      key={m.key}
                                      type="button"
                                      onClick={() => {
                                        if (isSelected) {
                                          if (playerTableMetrics.length > 1) {
                                            handlePlayerTableMetricsChange(playerTableMetrics.filter((k) => k !== m.key));
                                          }
                                        } else {
                                          handlePlayerTableMetricsChange([...playerTableMetrics, m.key]);
                                        }
                                      }}
                                      style={{
                                        fontSize: "9.5px",
                                        fontWeight: 700,
                                        padding: "2px 6px",
                                        borderRadius: "4px",
                                        border: isSelected ? "1px solid #0284c7" : "1px solid #cbd5e1",
                                        background: isSelected ? "#0284c7" : "#f8fafc",
                                        color: isSelected ? "#ffffff" : "#475569",
                                        cursor: "pointer",
                                        transition: "all 0.15s ease",
                                      }}
                                      title={isSelected ? "Quitar de la tabla" : "Añadir a la tabla"}
                                    >
                                      {m.shortLabel || m.label.split(" ")[0]} {isSelected ? "✓" : "+"}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          {/* Tabla Matricial */}
                          <div className="team-gps-table-container" style={{ overflowX: "auto", width: "100%", WebkitOverflowScrolling: "touch", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                            <table className="team-gps-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px", textAlign: "center" }}>
                              <thead>
                                <tr style={{ background: "#f8fafc", borderBottom: "2px solid #cbd5e1" }}>
                                  <th style={{
                                    position: "sticky",
                                    left: 0,
                                    background: "#f8fafc",
                                    zIndex: 3,
                                    textAlign: "left",
                                    padding: "7px 12px",
                                    fontSize: "11px",
                                    fontWeight: 800,
                                    color: "#0f172a",
                                    borderRight: "2px solid #cbd5e1",
                                    whiteSpace: "nowrap",
                                    minWidth: "160px",
                                  }}>
                                    DÍA DE LA SEMANA
                                  </th>
                                  {activeTableMetricsList.map((m, colIdx) => {
                                    const effectiveMetricKey = tableSortMetric || activeTableMetricsList[0]?.key;
                                    const isSortedByThis = effectiveMetricKey === m.key;
                                    return (
                                      <th
                                        key={m.key}
                                        onClick={() => {
                                          if (effectiveMetricKey === m.key && tableSortMode === "mayor") {
                                            handleTableSortModeChange("menor");
                                          } else {
                                            setTableSortMetric(m.key);
                                            handleTableSortModeChange("mayor");
                                          }
                                        }}
                                        title={`Ordenar por ${m.label} (${isSortedByThis && tableSortMode === "mayor" ? "Menor a mayor" : "Mayor a menor"})`}
                                        style={{
                                          padding: "7px 10px",
                                          fontSize: "10.5px",
                                          fontWeight: 800,
                                          color: isSortedByThis ? "#0284c7" : "#1e3a8a",
                                          borderRight: colIdx === activeTableMetricsList.length - 1 ? "none" : "1px solid #e2e8f0",
                                          whiteSpace: "nowrap",
                                          background: isSortedByThis ? "#f0f9ff" : "#f8fafc",
                                          cursor: "pointer",
                                          userSelect: "none",
                                        }}
                                      >
                                        <div style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                                          <span style={{
                                            width: "6px",
                                            height: "6px",
                                            borderRadius: "50%",
                                            background: colIdx === 0 ? "#0284c7" : colIdx === 1 ? "#dc2626" : colIdx === 2 ? "#16a34a" : colIdx === 3 ? "#9333ea" : "#ea580c",
                                          }} />
                                          <span>{m.label}</span>
                                          {isSortedByThis && (
                                            <span style={{ fontSize: "10px", fontWeight: 900, color: "#0284c7" }}>
                                              {tableSortMode === "mayor" ? " ↓" : tableSortMode === "menor" ? " ↑" : ""}
                                            </span>
                                          )}
                                        </div>
                                      </th>
                                    );
                                  })}
                                </tr>
                              </thead>
                              <tbody>
                                {displayDays.map((dateStr) => {
                                  const d = new Date(dateStr);
                                  const dayName = !isNaN(d.getTime()) ? dayLabels[d.getDay()] : "";
                                  const md = getMDForDateStr(dateStr) || "";
                                  const record = playerGpsRecords.find(r => r.fecha === dateStr);
                                  const hasData = !!record;

                                  return (
                                    <tr key={dateStr} style={{ borderBottom: "1px solid #e2e8f0" }}>
                                      <td style={{
                                        position: "sticky",
                                        left: 0,
                                        background: "#ffffff",
                                        zIndex: 2,
                                        textAlign: "left",
                                        padding: "6px 12px",
                                        fontSize: "11px",
                                        fontWeight: 700,
                                        color: "#0f172a",
                                        borderRight: "2px solid #cbd5e1",
                                        whiteSpace: "nowrap",
                                      }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                          <span style={{ textTransform: "uppercase", fontWeight: 700, color: "#0f172a" }}>{dayName}</span>
                                          <span style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>{md}</span>
                                        </div>
                                      </td>
                                      {activeTableMetricsList.map((metric, colIdx) => {
                                        const val = record ? getMetricValue(record.metricas, metric.key) : 0;
                                        const { min, max } = metricStats[metric.key] || { min: 0, max: 0 };
                                        const isMax = hasData && val === max && val > 0;

                                        let formattedText = "-";
                                        if (hasData && val > 0) {
                                          if (metric.key === "MAX Speed(km/h)") {
                                            formattedText = val.toFixed(1);
                                          } else if (metric.key === "Distance(m)" || metric.key === "HSR Abs (m)" || metric.key === "Player Load") {
                                            formattedText = Math.round(val).toLocaleString("es-ES");
                                          } else {
                                            formattedText = Math.round(val).toString();
                                          }
                                        } else if (hasData && val === 0) {
                                            formattedText = "0";
                                        }

                                        const heat = hasData && val > 0 ? getMetricHeatmapColor(val, min, max) : { background: "#ffffff", color: "#475569" };

                                        return (
                                          <td
                                            key={metric.key}
                                            style={{
                                              padding: "6px 10px",
                                              fontSize: "10.5px",
                                              color: isMax ? "#0369a1" : heat.color,
                                              fontWeight: isMax ? 800 : 600,
                                              background: (heat as any).background || (heat as any).bg,
                                              borderRight: colIdx === activeTableMetricsList.length - 1 ? "none" : "1px solid #e2e8f0",
                                              transition: "background 0.2s ease",
                                            }}
                                          >
                                            {formattedText}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}
                                {/* Fila de Total / Máx */}
                                <tr style={{ background: "#f8fafc", borderTop: "2px solid #cbd5e1" }}>
                                  <td style={{
                                    position: "sticky",
                                    left: 0,
                                    background: "#f8fafc",
                                    zIndex: 2,
                                    textAlign: "left",
                                    padding: "8px 12px",
                                    fontSize: "11px",
                                    fontWeight: 900,
                                    color: "#1e3a8a",
                                    borderRight: "2px solid #cbd5e1",
                                    whiteSpace: "nowrap",
                                  }}>
                                    TOTAL / MÁX
                                  </td>
                                  {activeTableMetricsList.map((metric, colIdx) => {
                                    const vals = displayDays.map(dateStr => {
                                      const r = playerGpsRecords.find(rec => rec.fecha === dateStr);
                                      return r ? getMetricValue(r.metricas, metric.key) : 0;
                                    }).filter(v => v > 0);
                                    
                                    const total = vals.reduce((sum, v) => sum + v, 0);
                                    const max = vals.length > 0 ? Math.max(...vals) : 0;
                                    
                                    // La mayoría son total, excepto velocidad máxima
                                    const isMaxMetric = metric.key === "MAX Speed(km/h)" || metric.key === "Top Speed";
                                    const finalVal = isMaxMetric ? max : total;
                                    
                                    let formattedText = "-";
                                    if (finalVal > 0) {
                                      if (metric.key === "MAX Speed(km/h)") {
                                        formattedText = finalVal.toFixed(1);
                                      } else if (metric.key === "Distance(m)" || metric.key === "HSR Abs (m)" || metric.key === "Player Load") {
                                        formattedText = Math.round(finalVal).toLocaleString("es-ES");
                                      } else {
                                        formattedText = Math.round(finalVal).toString();
                                      }
                                    }

                                    return (
                                      <td
                                        key={metric.key}
                                        style={{
                                          padding: "8px 10px",
                                          fontSize: "10.5px",
                                          fontWeight: 900,
                                          color: "#1e3a8a",
                                          borderRight: colIdx === activeTableMetricsList.length - 1 ? "none" : "1px solid #e2e8f0",
                                        }}
                                      >
                                        {formattedText}
                                      </td>
                                    );
                                  })}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}

                {/* VISTA 2: COMPARATIVA */}
                {subView === "comparativa" && (
                  <GpsComparativeSection
                    mode="microciclo"
                    clubName={activeTeam}
                    clubShield={clubShield}
                    jugadores={jugadores}
                    initialJugadorId={selectedJugadorId}
                    teamGpsRecords={teamGpsRecords}
                    availableWeeks={availableWeeksOptions}
                    currentWeekStart={currentWeekInfo.start}
                    planificacionDays={planificacionDays}
                    favoriteKeys={favoriteKeys}
                    derivedVariables={derivedVariables}
                    allVariables={allVariables}
                  />
                )}

                {/* VISTA 3: EQUIPO */}
                {subView === "equipo" && (
                  <div className="team-report-card">
                    {/* CABECERA ESTÁNDAR: ESCUDO Y CLUB A LA IZQ / TÍTULO ENMEDIO / DÍA Y MD A LA DERECHA */}
                    <div style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "16px", alignItems: "center", marginBottom: "10px", borderBottom: "2px solid #0f172a", paddingBottom: "10px" }}>
                      {/* Arriba a la izquierda: Escudo y nombre del club */}
                      <div style={{ justifySelf: "start", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", minWidth: "75px" }}>
                        <img
                          src={clubShield}
                          alt={activeTeam}
                          style={{ width: "46px", height: "54px", objectFit: "contain", background: "#ffffff", borderRadius: "6px", padding: "2px" }}
                        />
                        <span style={{ fontSize: "11.5px", fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap" }}>
                          {activeTeam}
                        </span>
                      </div>

                      {/* Centro: Título */}
                      <div style={{ justifySelf: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                        <h2 style={{ fontSize: "16px", fontWeight: 900, color: "#0f172a", margin: 0, textTransform: "uppercase", whiteSpace: "normal", textAlign: "center" }}>
                          INFORME GPS MICROCICLO
                        </h2>
                        <span className="print-only" style={{ fontSize: "18px", fontWeight: 900, color: "#1e3a8a" }}>
                          {optimizadorSessionNum}
                        </span>
                        <input
                          type="text"
                          value={optimizadorSessionNum}
                          onChange={(e) => setOptimizadorSessionNum(Number(e.target.value) || 0)}
                          className="clean-header-input no-print"
                          style={{
                            fontSize: "18px",
                            fontWeight: 900,
                            color: "#1e3a8a",
                            border: "none",
                            borderBottom: "2px solid #1e3a8a",
                            background: "transparent",
                            outline: "none",
                            width: "42px",
                            textAlign: "center",
                          }}
                          title="Número de sesión (editable)"
                        />
                      </div>

                      {/* Arriba a la derecha: Rango de Días y Semana */}
                      <div style={{ justifySelf: "end", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                            <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.2px" }}>Microciclo:</span>
                            <span className="print-only" style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a" }}>
                              {currentWeekInfo.label}
                            </span>
                            <input
                              type="text"
                              value={currentWeekInfo.label}
                              readOnly
                              key={selectedDate}
                              className="clean-header-input no-print"
                              style={{ fontSize: "11.5px", fontWeight: 800, padding: "2px 4px", borderRadius: "4px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#0f172a", outline: "none", width: "135px", textAlign: "center" }}
                            />
                          </div>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                            <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.2px" }}>Semana:</span>
                            <span className="print-only" style={{ fontSize: "11px", fontWeight: 800, color: "#1e3a8a" }}>
                              {(() => {
                              return `S${getSeasonWeek(currentWeekInfo.start)}`;
                              })()}
                            </span>
                            <input
                              type="text"
                              value={(() => {
                              return `S${getSeasonWeek(currentWeekInfo.start)}`;
                              })()}
                              readOnly
                              className="clean-header-input no-print"
                              style={{ fontSize: "11.5px", fontWeight: 800, padding: "2px 4px", borderRadius: "4px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#0f172a", outline: "none", width: "52px", textAlign: "center" }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Campo Limpio de Comentario General de la Sesión */}
                      <div style={{ marginTop: "8px" }}>
                        <textarea
                          value={equipoSessionComment}
                          onChange={(e) => setEquipoSessionComment(e.target.value)}
                          placeholder="Comentario de la sesión..."
                          rows={2}
                          style={{
                            width: "100%",
                            padding: "6px 0",
                            border: "none",
                            background: "transparent",
                            fontSize: "12px",
                            fontWeight: 500,
                            color: "#334155",
                            outline: "none",
                            resize: "none",
                            fontFamily: "inherit",
                          }}
                        />
                      </div>

                    {/* Contenido de gráficos de Equipo con variables previamente calculadas */}

                    {/* GRÁFICO 1 DE BARRAS DUAL-AXIS (EJE Y1 EN COLUMNA & Y2 EN PUNTO) */}
                    <div style={{ background: "#ffffff", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", marginBottom: "12px", boxShadow: "0 1px 4px rgba(0,0,0,0.03)" }}>
                      {/* Controles de Selección de Métricas y Ordenación para Gráfico 1 (no print) */}
                      <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "8px", background: "#f8fafc", padding: "6px 10px", borderRadius: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <h3 style={{ fontSize: "13px", fontWeight: 800, color: "#0f172a", margin: 0, textTransform: "uppercase" }}>
                            📊 Gráfico 1
                          </h3>
                          {/* Filtro de Ordenación Gráfico 1 */}
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#475569" }}>Ordenar:</span>
                            <select
                              value={chart1SortMode}
                              onChange={(e) => handleChart1SortModeChange(e.target.value as any)}
                              style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                            >
                              <option value="cronologico">Orden cronológico</option>
                              <option value="valor">Por Valor Mayor (↓)</option>
                            </select>
                            {chart1SortMode === "valor" && (
                              <select
                                value={chart1SortMetric}
                                onChange={(e) => handleChart1SortMetricChange(e.target.value)}
                                style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                              >
                                {renderGpsMetricOptions(chart1SortMetric)}
                              </select>
                            )}
                          </div>
                        </div>

                        {/* Filtros de Métricas Gráfico 1 */}
                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#0284c7" }} />
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#0284c7" }}>Columna (Y):</span>
                            <select
                              value={chart1LeftMetric}
                              onChange={(e) => handleChart1LeftMetricChange(e.target.value)}
                              style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                            >
                              {renderGpsMetricOptions(chart1LeftMetric)}
                            </select>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#dc2626" }} />
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#dc2626" }}>Punto (Y2):</span>
                            <select
                              value={chart1RightMetric}
                              onChange={(e) => handleChart1RightMetricChange(e.target.value)}
                              style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                            >
                              {renderGpsMetricOptions(chart1RightMetric)}
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Título en Versión Imprimible */}
                      <div className="print-only gps-chart-legend" style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a", marginTop: "2px", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.02em", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span>GRÁFICO 1:</span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", background: "#0284c7", flexShrink: 0 }} />
                          <span style={{ color: "#0284c7", fontWeight: 800 }}>{m1Left.label} (Columna)</span>
                        </div>
                        <span style={{ color: "#64748b" }}>vs.</span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <span style={{ display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", background: "#dc2626", flexShrink: 0 }} />
                          <span style={{ color: "#dc2626", fontWeight: 800 }}>{m1Right.label} (Punto)</span>
                        </div>
                      </div>

                      {/* Render Recharts ComposedChart Dual-Axis */}
                      <div className="team-chart-screen-plot" style={{ width: "100%", height: 260 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart data={chart1Data} margin={{ top: 16, right: 0, left: 0, bottom: 25 }} barCategoryGap="2%">
                            <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                            <XAxis
                              dataKey="name"
                              stroke="#0f172a"
                              interval={0}
                              tick={{ fontSize: 8.5, fontWeight: 600, fill: "#0f172a" }}
                              angle={-35}
                              textAnchor="end"
                            />
                            <YAxis yAxisId="left" orientation="left" stroke="#0284c7" tick={{ fontSize: 8.5, fontWeight: 500, fill: "#0284c7" }} />
                            <YAxis yAxisId="right" orientation="right" stroke="#dc2626" tick={{ fontSize: 8.5, fontWeight: 500, fill: "#dc2626" }} />
                            <Tooltip contentStyle={{ borderRadius: "6px", fontSize: "11px", fontWeight: 500 }} />
                            {/* Variable 1 (Y): Representada en Columna (Barra azul claro brillante con valor en blanco) */}
                            <Bar yAxisId="left" dataKey="Y1" name={m1Left.label} fill="#0284c7" radius={[3, 3, 0, 0]} barSize={36}>
                              <LabelList dataKey="Y1" position="insideBottom" dy={-4} style={{ fontSize: "7.5px", fontWeight: 500, fill: "#ffffff" }} formatter={(val: any) => typeof val === "number" ? (val > 100 ? Math.round(val) : val) : val} />
                            </Bar>
                            {/* Variable 2 (Y2): Representada en Punto rojo (Scatter/Dot) sobre la barra */}
                            <Scatter yAxisId="right" dataKey="Y2" name={m1Right.label} fill="#dc2626" shape="circle">
                              <LabelList dataKey="Y2" position="top" style={{ fontSize: "8px", fontWeight: 500, fill: "#dc2626" }} formatter={(val: any) => typeof val === "number" ? (val > 100 ? Math.round(val) : val) : val} />
                            </Scatter>
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>

                      {/* ZOOM CON 2 SLIDERS + FECHAS MANUALES (GRÁFICO 2) */}
                      {currentWeekInfo.dates.length > 1 && (() => {
                        const fullDates = currentWeekInfo.dates;
                        const maxI = fullDates.length - 1;
                        const sIdx = Math.min(zoomStartIdx, maxI);
                        const eIdx = Math.max(sIdx, Math.min(zoomEndIdx === 0 && maxI > 0 ? maxI : zoomEndIdx, maxI));
                        return (
                          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "8px 12px", marginTop: "6px", marginBottom: "6px" }}>
                            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "11px", fontWeight: 800, color: "#1e3a8a", marginBottom: "6px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <span>🔍 Zoom fechas ({eIdx - sIdx + 1} días):</span>
                                <input
                                  type="date"
                                  value={fullDates[sIdx]}
                                  min={fullDates[0]}
                                  max={fullDates[eIdx]}
                                  onChange={(e) => {
                                    const idx = fullDates.indexOf(e.target.value);
                                    if (idx >= 0) setZoomStartIdx(Math.min(idx, eIdx));
                                  }}
                                  style={{ padding: "2px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 700, color: "#1e3a8a" }}
                                />
                                <span>→</span>
                                <input
                                  type="date"
                                  value={fullDates[eIdx]}
                                  min={fullDates[sIdx]}
                                  max={fullDates[maxI]}
                                  onChange={(e) => {
                                    const idx = fullDates.indexOf(e.target.value);
                                    if (idx >= 0) setZoomEndIdx(Math.max(idx, sIdx));
                                  }}
                                  style={{ padding: "2px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 700, color: "#1e3a8a" }}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => { setZoomStartIdx(0); setZoomEndIdx(maxI); }}
                                style={{ border: "none", background: "transparent", color: "#0284c7", fontWeight: 800, cursor: "pointer", fontSize: "11px" }}
                              >
                                Restablecer
                              </button>
                            </div>
                            <div style={{ position: "relative", height: "22px", display: "flex", alignItems: "center" }}>
                              <div style={{ position: "absolute", left: 0, right: 0, height: "5px", background: "#e2e8f0", borderRadius: "999px" }} />
                              <div style={{ position: "absolute", left: `${(sIdx / maxI) * 100}%`, width: `${((eIdx - sIdx) / maxI) * 100}%`, height: "5px", background: "#0284c7", borderRadius: "999px" }} />
                              <input type="range" className="dual-range-input" min={0} max={maxI} value={sIdx} onChange={(e) => setZoomStartIdx(Math.min(Number(e.target.value), eIdx))} style={{ position: "absolute", width: "100%", pointerEvents: "none" }} />
                              <input type="range" className="dual-range-input" min={0} max={maxI} value={eIdx} onChange={(e) => setZoomEndIdx(Math.max(Number(e.target.value), sIdx))} style={{ position: "absolute", width: "100%", pointerEvents: "none" }} />
                            </div>
                          </div>
                        );
                      })()}

                      {/* ZOOM CON 2 SLIDERS + FECHAS MANUALES */}
                      {currentWeekInfo.dates.length > 1 && (() => {
                        const fullDates = currentWeekInfo.dates;
                        const maxI = fullDates.length - 1;
                        const sIdx = Math.min(zoomStartIdx, maxI);
                        const eIdx = Math.max(sIdx, Math.min(zoomEndIdx === 0 && maxI > 0 ? maxI : zoomEndIdx, maxI));
                        return (
                          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "8px 12px", marginTop: "6px", marginBottom: "6px" }}>
                            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "11px", fontWeight: 800, color: "#1e3a8a", marginBottom: "6px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <span>🔍 Zoom fechas ({eIdx - sIdx + 1} días):</span>
                                <input
                                  type="date"
                                  value={fullDates[sIdx]}
                                  min={fullDates[0]}
                                  max={fullDates[eIdx]}
                                  onChange={(e) => {
                                    const idx = fullDates.indexOf(e.target.value);
                                    if (idx >= 0) setZoomStartIdx(Math.min(idx, eIdx));
                                  }}
                                  style={{ padding: "2px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 700, color: "#1e3a8a" }}
                                />
                                <span>→</span>
                                <input
                                  type="date"
                                  value={fullDates[eIdx]}
                                  min={fullDates[sIdx]}
                                  max={fullDates[maxI]}
                                  onChange={(e) => {
                                    const idx = fullDates.indexOf(e.target.value);
                                    if (idx >= 0) setZoomEndIdx(Math.max(idx, sIdx));
                                  }}
                                  style={{ padding: "2px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 700, color: "#1e3a8a" }}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => { setZoomStartIdx(0); setZoomEndIdx(maxI); }}
                                style={{ border: "none", background: "transparent", color: "#0284c7", fontWeight: 800, cursor: "pointer", fontSize: "11px" }}
                              >
                                Restablecer
                              </button>
                            </div>
                            <div style={{ position: "relative", height: "22px", display: "flex", alignItems: "center" }}>
                              <div style={{ position: "absolute", left: 0, right: 0, height: "5px", background: "#e2e8f0", borderRadius: "999px" }} />
                              <div style={{ position: "absolute", left: `${(sIdx / maxI) * 100}%`, width: `${((eIdx - sIdx) / maxI) * 100}%`, height: "5px", background: "#0284c7", borderRadius: "999px" }} />
                              <input type="range" className="dual-range-input" min={0} max={maxI} value={sIdx} onChange={(e) => setZoomStartIdx(Math.min(Number(e.target.value), eIdx))} style={{ position: "absolute", width: "100%", pointerEvents: "none" }} />
                              <input type="range" className="dual-range-input" min={0} max={maxI} value={eIdx} onChange={(e) => setZoomEndIdx(Math.max(Number(e.target.value), sIdx))} style={{ position: "absolute", width: "100%", pointerEvents: "none" }} />
                              <style>{`
                                .dual-range-input { -webkit-appearance: none; appearance: none; background: transparent; margin: 0; }
                                .dual-range-input::-webkit-slider-runnable-track { background: transparent; height: 5px; }
                                .dual-range-input::-moz-range-track { background: transparent; height: 5px; }
                                .dual-range-input::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; pointer-events: auto; cursor: pointer; width: 16px; height: 16px; border-radius: 50%; background: #1e3a8a; border: 2px solid #ffffff; box-shadow: 0 1px 4px rgba(0,0,0,0.3); margin-top: -5.5px; }
                                .dual-range-input::-moz-range-thumb { pointer-events: auto; cursor: pointer; width: 16px; height: 16px; border-radius: 50%; background: #1e3a8a; border: 2px solid #ffffff; box-shadow: 0 1px 4px rgba(0,0,0,0.3); }
                              `}</style>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Campo Limpio de Comentario debajo del Gráfico 1 */}
                      <div style={{ marginTop: "4px" }}>
                        <textarea
                          value={chart1Comment}
                          onChange={(e) => setChart1Comment(e.target.value)}
                          placeholder="Añadir comentario explicativo para el Gráfico 1..."
                          rows={1}
                          style={{
                            width: "100%",
                            padding: "4px 8px",
                            border: "none",
                            borderLeft: "3px solid #0284c7",
                            background: "#f8fafc",
                            fontSize: "11px",
                            fontWeight: 500,
                            color: "#0f172a",
                            outline: "none",
                            resize: "none",
                            fontFamily: "inherit",
                          }}
                        />
                      </div>
                    </div>

                    {/* GRÁFICO 2 DE BARRAS DUAL-AXIS (EJE Y1 EN COLUMNA & Y2 EN PUNTO) */}
                    <div style={{ background: "#ffffff", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", marginBottom: "12px", boxShadow: "0 1px 4px rgba(0,0,0,0.03)" }}>
                      {/* Controles de Selección de Métricas y Ordenación para Gráfico 2 (no print) */}
                      <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "8px", background: "#f8fafc", padding: "6px 10px", borderRadius: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <h3 style={{ fontSize: "13px", fontWeight: 800, color: "#0f172a", margin: 0, textTransform: "uppercase" }}>
                            📊 Gráfico 2
                          </h3>
                          {/* Filtro de Ordenación Gráfico 2 */}
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#475569" }}>Ordenar:</span>
                            <select
                              value={chart2SortMode}
                              onChange={(e) => handleChart2SortModeChange(e.target.value as any)}
                              style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                            >
                              <option value="cronologico">Orden cronológico</option>
                              <option value="valor">Por Valor Mayor (↓)</option>
                            </select>
                            {chart2SortMode === "valor" && (
                              <select
                                value={chart2SortMetric}
                                onChange={(e) => handleChart2SortMetricChange(e.target.value)}
                                style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                              >
                                {renderGpsMetricOptions(chart2SortMetric)}
                              </select>
                            )}
                          </div>
                        </div>

                        {/* Filtros de Métricas Gráfico 2 */}
                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#0284c7" }} />
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#0284c7" }}>Columna (Y):</span>
                            <select
                              value={chart2LeftMetric}
                              onChange={(e) => handleChart2LeftMetricChange(e.target.value)}
                              style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                            >
                              {renderGpsMetricOptions(chart2LeftMetric)}
                            </select>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#dc2626" }} />
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#dc2626" }}>Punto (Y2):</span>
                            <select
                              value={chart2RightMetric}
                              onChange={(e) => handleChart2RightMetricChange(e.target.value)}
                              style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 600 }}
                            >
                              {renderGpsMetricOptions(chart2RightMetric)}
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Título en Versión Imprimible */}
                      <div className="print-only gps-chart-legend" style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a", marginTop: "2px", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.02em", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span>GRÁFICO 2:</span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", background: "#0284c7", flexShrink: 0 }} />
                          <span style={{ color: "#0284c7", fontWeight: 800 }}>{m2Left.label} (Columna)</span>
                        </div>
                        <span style={{ color: "#64748b" }}>vs.</span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <span style={{ display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", background: "#dc2626", flexShrink: 0 }} />
                          <span style={{ color: "#dc2626", fontWeight: 800 }}>{m2Right.label} (Punto)</span>
                        </div>
                      </div>

                      {/* Render Recharts ComposedChart Dual-Axis */}
                      <div className="team-chart-screen-plot" style={{ width: "100%", height: 260 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart data={chart2Data} margin={{ top: 16, right: 0, left: 0, bottom: 25 }} barCategoryGap="2%">
                            <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                            <XAxis
                              dataKey="name"
                              stroke="#0f172a"
                              interval={0}
                              tick={{ fontSize: 8.5, fontWeight: 600, fill: "#0f172a" }}
                              angle={-35}
                              textAnchor="end"
                            />
                            <YAxis yAxisId="left" orientation="left" stroke="#0284c7" tick={{ fontSize: 8.5, fontWeight: 500, fill: "#0284c7" }} />
                            <YAxis yAxisId="right" orientation="right" stroke="#dc2626" tick={{ fontSize: 8.5, fontWeight: 500, fill: "#dc2626" }} />
                            <Tooltip contentStyle={{ borderRadius: "6px", fontSize: "11px", fontWeight: 500 }} />
                            {/* Variable 1 (Y): Representada en Columna (Barra azul claro brillante con valor en blanco) */}
                            <Bar yAxisId="left" dataKey="Y1" name={m2Left.label} fill="#0284c7" radius={[3, 3, 0, 0]} barSize={36}>
                              <LabelList dataKey="Y1" position="insideBottom" dy={-4} style={{ fontSize: "7.5px", fontWeight: 500, fill: "#ffffff" }} formatter={(val: any) => typeof val === "number" ? (val > 100 ? Math.round(val) : val) : val} />
                            </Bar>
                            {/* Variable 2 (Y2): Representada en Punto rojo (Scatter/Dot) sobre la barra */}
                            <Scatter yAxisId="right" dataKey="Y2" name={m2Right.label} fill="#dc2626" shape="circle">
                              <LabelList dataKey="Y2" position="top" style={{ fontSize: "8px", fontWeight: 500, fill: "#dc2626" }} formatter={(val: any) => typeof val === "number" ? (val > 100 ? Math.round(val) : val) : val} />
                            </Scatter>
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>

                      {/* ZOOM CON 2 SLIDERS + FECHAS MANUALES (GRÁFICO 2) */}
                      {currentWeekInfo.dates.length > 1 && (() => {
                        const fullDates = currentWeekInfo.dates;
                        const maxI = fullDates.length - 1;
                        const sIdx = Math.min(zoomStartIdx, maxI);
                        const eIdx = Math.max(sIdx, Math.min(zoomEndIdx === 0 && maxI > 0 ? maxI : zoomEndIdx, maxI));
                        return (
                          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "8px 12px", marginTop: "6px", marginBottom: "6px" }}>
                            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "11px", fontWeight: 800, color: "#1e3a8a", marginBottom: "6px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <span>🔍 Zoom fechas ({eIdx - sIdx + 1} días):</span>
                                <input
                                  type="date"
                                  value={fullDates[sIdx]}
                                  min={fullDates[0]}
                                  max={fullDates[eIdx]}
                                  onChange={(e) => {
                                    const idx = fullDates.indexOf(e.target.value);
                                    if (idx >= 0) setZoomStartIdx(Math.min(idx, eIdx));
                                  }}
                                  style={{ padding: "2px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 700, color: "#1e3a8a" }}
                                />
                                <span>→</span>
                                <input
                                  type="date"
                                  value={fullDates[eIdx]}
                                  min={fullDates[sIdx]}
                                  max={fullDates[maxI]}
                                  onChange={(e) => {
                                    const idx = fullDates.indexOf(e.target.value);
                                    if (idx >= 0) setZoomEndIdx(Math.max(idx, sIdx));
                                  }}
                                  style={{ padding: "2px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontSize: "11px", fontWeight: 700, color: "#1e3a8a" }}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => { setZoomStartIdx(0); setZoomEndIdx(maxI); }}
                                style={{ border: "none", background: "transparent", color: "#0284c7", fontWeight: 800, cursor: "pointer", fontSize: "11px" }}
                              >
                                Restablecer
                              </button>
                            </div>
                            <div style={{ position: "relative", height: "22px", display: "flex", alignItems: "center" }}>
                              <div style={{ position: "absolute", left: 0, right: 0, height: "5px", background: "#e2e8f0", borderRadius: "999px" }} />
                              <div style={{ position: "absolute", left: `${(sIdx / maxI) * 100}%`, width: `${((eIdx - sIdx) / maxI) * 100}%`, height: "5px", background: "#0284c7", borderRadius: "999px" }} />
                              <input type="range" className="dual-range-input" min={0} max={maxI} value={sIdx} onChange={(e) => setZoomStartIdx(Math.min(Number(e.target.value), eIdx))} style={{ position: "absolute", width: "100%", pointerEvents: "none" }} />
                              <input type="range" className="dual-range-input" min={0} max={maxI} value={eIdx} onChange={(e) => setZoomEndIdx(Math.max(Number(e.target.value), sIdx))} style={{ position: "absolute", width: "100%", pointerEvents: "none" }} />
                            </div>
                          </div>
                        );
                      })()}

                      {/* Campo Limpio de Comentario debajo del Gráfico 2 */}
                      <div style={{ marginTop: "4px" }}>
                        <textarea
                          value={chart2Comment}
                          onChange={(e) => setChart2Comment(e.target.value)}
                          placeholder="Añadir comentario explicativo para el Gráfico 2..."
                          rows={1}
                          style={{
                            width: "100%",
                            padding: "4px 8px",
                            border: "none",
                            borderLeft: "3px solid #0284c7",
                            background: "#f8fafc",
                            fontSize: "11px",
                            fontWeight: 500,
                            color: "#0f172a",
                            outline: "none",
                            resize: "none",
                            fontFamily: "inherit",
                          }}
                        />
                      </div>
                    </div>

                    {/* TABLA DE RENDIMIENTO GPS POR JUGADOR (EJE Y: VARIABLES, EJE X: JUGADORES QUE HAN PARTICIPADO) */}
                    <div className="team-gps-table-card" style={{ background: "#ffffff", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", marginTop: "12px", boxShadow: "0 1px 4px rgba(0,0,0,0.03)", pageBreakInside: "avoid" }}>
                      {/* Cabecera de la tabla con título y selector interactivo de métricas */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <h3 style={{ fontSize: "12.5px", fontWeight: 800, color: "#0f172a", margin: 0, textTransform: "uppercase", letterSpacing: "0.02em" }}>
                            📋 Resumen de Variables GPS por Jugador
                          </h3>
                          <span style={{ fontSize: "10px", fontWeight: 700, color: "#0284c7", background: "#e0f2fe", padding: "1px 6px", borderRadius: "10px" }}>
                            {participatingPlayers.length} Jugadores
                          </span>
                        </div>

                        {/* Selector interactivo de métricas, ordenación y escala de azul suave (no-print) */}
                        <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                          {/* Selector de ordenación de la tabla */}
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#475569" }}>Ordenar:</span>
                            <select
                              value={tableSortMode}
                              onChange={(e) => handleTableSortModeChange(e.target.value as any)}
                              style={{
                                padding: "2px 6px",
                                borderRadius: "4px",
                                border: "1px solid #cbd5e1",
                                fontSize: "10px",
                                fontWeight: 700,
                                background: "#ffffff",
                                color: "#0f172a",
                                outline: "none",
                                cursor: "pointer",
                              }}
                            >
                              <option value="habitual">Orden habitual</option>
                              <option value="posicion">Por Posición Táctica</option>
                              <option value="mayor">Mayor a menor (↓)</option>
                              <option value="menor">Menor a mayor (↑)</option>
                            </select>
                          </div>

                          {/* Leyenda visual de la escala de azul suave */}
                          <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                            <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#475569" }}>Escala:</span>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#f8fafc", padding: "2px 7px", borderRadius: "5px", border: "1px solid #cbd5e1" }}>
                              <span style={{ fontSize: "9px", color: "#64748b", fontWeight: 700 }}>Clarito</span>
                              <div style={{ width: "42px", height: "8px", borderRadius: "3px", background: "linear-gradient(to right, rgb(246, 250, 254), rgb(160, 205, 250))", border: "0.5px solid #cbd5e1" }} />
                              <span style={{ fontSize: "9px", color: "#1e3a8a", fontWeight: 800 }}>Azul suave</span>
                            </div>
                          </div>

                                                    {/* Selector de variables GPS */}
                          <div style={{ display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "4px", marginRight: "4px" }}>
                              <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#64748b" }}>Variables:</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const cleanFavs = favoriteKeys.filter((k) => k !== "HSR Abs (m)");
                                  handleTableMetricsChange(cleanFavs);
                                }}
                                title="Cargar todas tus variables favoritas configuradas en Ajustes"
                                style={{
                                  fontSize: "9.5px",
                                  fontWeight: 800,
                                  padding: "2px 6px",
                                  borderRadius: "4px",
                                  border: "1px solid #bfdbfe",
                                  background: "#eff6ff",
                                  color: "#1e3a8a",
                                  cursor: "pointer",
                                }}
                              >
                                ⭐ Todas las Favoritas
                              </button>
                            </div>
                            {favoriteVariables.filter((m) => m.key !== "HSR Abs (m)").map((m) => {
                              const isSelected = tableMetrics.includes(m.key);
                              return (
                                <button
                                  key={m.key}
                                  type="button"
                                  onClick={() => {
                                    if (isSelected) {
                                      if (tableMetrics.length > 1) {
                                        handleTableMetricsChange(tableMetrics.filter((k) => k !== m.key));
                                      }
                                    } else {
                                      handleTableMetricsChange([...tableMetrics, m.key]);
                                    }
                                  }}
                                  style={{
                                    fontSize: "9.5px",
                                    fontWeight: 700,
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    border: isSelected ? "1px solid #0284c7" : "1px solid #cbd5e1",
                                    background: isSelected ? "#0284c7" : "#ffffff",
                                    color: isSelected ? "#ffffff" : "#475569",
                                    cursor: "pointer",
                                  }}
                                >
                                  {m.shortLabel || m.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Tabla responsiva: Eje Y = Jugadores que han participado, Eje X = Variables GPS con escala de azul suave */}
                      {(() => {
                        // Estadísticas para cada métrica (columna): valor mínimo, máximo y promedio
                        const metricStats = activeTableMetricsList.reduce<Record<string, { min: number; max: number; avg: number }>>((acc, m) => {
                          const vals = participatingPlayers.map((j) => getEquipoVal(j, m.key));
                          const min = vals.length > 0 ? Math.min(...vals) : 0;
                          const max = vals.length > 0 ? Math.max(...vals) : 0;
                          const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
                          acc[m.key] = { min, max, avg };
                          return acc;
                        }, {});

                        return (
                          <div className="team-gps-table-container" style={{ overflowX: "auto", width: "100%", WebkitOverflowScrolling: "touch", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                            <table className="team-gps-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px", textAlign: "center" }}>
                              <thead>
                                <tr style={{ background: "#f8fafc", borderBottom: "2px solid #cbd5e1" }}>
                                  {/* Columna 1 (Sticky): Jugador (sin columna de posición) */}
                                  <th style={{
                                    position: "sticky",
                                    left: 0,
                                    background: "#f8fafc",
                                    zIndex: 3,
                                    textAlign: "left",
                                    padding: "7px 12px",
                                    fontSize: "11px",
                                    fontWeight: 800,
                                    color: "#0f172a",
                                    borderRight: "2px solid #cbd5e1",
                                    whiteSpace: "nowrap",
                                    minWidth: "160px",
                                  }}>
                                    JUGADOR
                                  </th>

                                  {/* Columnas Eje X: Variables GPS */}
                                  {activeTableMetricsList.map((m, colIdx) => {
                                    const isSortedByThis = effectiveTableSortMetric === m.key;
                                    return (
                                      <th
                                        key={m.key}
                                        onClick={() => {
                                          if (effectiveTableSortMetric === m.key && tableSortMode === "mayor") {
                                            handleTableSortModeChange("menor");
                                          } else {
                                            setTableSortMetric(m.key);
                                            handleTableSortModeChange("mayor");
                                          }
                                        }}
                                        title={`Ordenar por ${m.label} (${isSortedByThis && tableSortMode === "mayor" ? "Menor a mayor" : "Mayor a menor"})`}
                                        style={{
                                          padding: "7px 10px",
                                          fontSize: "10.5px",
                                          fontWeight: 800,
                                          color: isSortedByThis ? "#0284c7" : "#1e3a8a",
                                          borderRight: colIdx === activeTableMetricsList.length - 1 ? "none" : "1px solid #e2e8f0",
                                          whiteSpace: "nowrap",
                                          background: isSortedByThis ? "#f0f9ff" : "#f8fafc",
                                          cursor: "pointer",
                                          userSelect: "none",
                                        }}
                                      >
                                        <div style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                                          <span style={{
                                            width: "6px",
                                            height: "6px",
                                            borderRadius: "50%",
                                            background: colIdx === 0 ? "#0284c7" : colIdx === 1 ? "#dc2626" : colIdx === 2 ? "#16a34a" : colIdx === 3 ? "#9333ea" : "#ea580c",
                                          }} />
                                          <span>{m.label}</span>
                                          {isSortedByThis && (
                                            <span style={{ fontSize: "10px", fontWeight: 900, color: "#0284c7" }}>
                                              {tableSortMode === "mayor" ? " ↓" : tableSortMode === "menor" ? " ↑" : ""}
                                            </span>
                                          )}
                                        </div>
                                      </th>
                                    );
                                  })}
                                </tr>
                              </thead>

                              <tbody>
                                {/* Filas Eje Y: Cada jugador que ha participado */}
                                {participatingPlayers.map((j) => {
                                  const displayName = j.apodo && j.apodo.trim() ? j.apodo.trim() : (j.nombre || "Jugador").trim().split(" ")[0];
                                  const isSim = isPlayerSimInWeek(j.id);
                                  const nameDisplay = isSim ? `${displayName}*` : displayName;

                                  return (
                                    <tr key={j.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                                      {/* Celda 1 (Sticky): Nombre del jugador */}
                                      <td style={{
                                        position: "sticky",
                                        left: 0,
                                        background: "#ffffff",
                                        zIndex: 2,
                                        textAlign: "left",
                                        padding: "6px 12px",
                                        fontSize: "11px",
                                        fontWeight: 700,
                                        color: "#0f172a",
                                        borderRight: "2px solid #cbd5e1",
                                        whiteSpace: "nowrap",
                                      }}>
                                        <span style={{ textTransform: "uppercase", fontWeight: 700, color: isSim ? "#b45309" : "#0f172a" }}>{nameDisplay}</span>
                                      </td>

                                      {/* Celdas Variables GPS con escala de azul suave */}
                                      {activeTableMetricsList.map((metric, colIdx) => {
                                        const val = getEquipoVal(j, metric.key);
                                        const { min, max } = metricStats[metric.key] || { min: 0, max: 0 };
                                        const isMax = val === max && val > 0 && participatingPlayers.length > 1;

                                        let formattedText = "";
                                        if (metric.key === "MAX Speed(km/h)") {
                                          formattedText = val.toFixed(1);
                                        } else if (metric.key === "Distance(m)" || metric.key === "HSR Abs (m)" || metric.key === "Player Load") {
                                          formattedText = Math.round(val).toLocaleString("es-ES");
                                        } else {
                                          formattedText = Math.round(val).toString();
                                        }

                                        const heat = getMetricHeatmapColor(val, min, max);

                                        return (
                                          <td
                                            key={metric.key}
                                            style={{
                                              padding: "6px 10px",
                                              fontSize: "10.5px",
                                              fontWeight: isMax ? 800 : heat.fontWeight,
                                              color: heat.color,
                                              background: heat.bg,
                                              borderRight: colIdx === activeTableMetricsList.length - 1 ? "none" : "1px solid #e2e8f0",
                                              textAlign: "center",
                                              transition: "background 0.2s ease",
                                            }}
                                            title={`${displayName}: ${formattedText} ${metric.unit}`}
                                          >
                                            {formattedText}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}

                                {/* Fila Final: Media del Equipo */}
                                <tr style={{ background: "#fff7ed", borderTop: "2px solid #cbd5e1", fontWeight: 900 }}>
                                  {/* Columna Sticky: Etiqueta Media Equipo */}
                                  <td style={{
                                    position: "sticky",
                                    left: 0,
                                    background: "#fff7ed",
                                    zIndex: 2,
                                    textAlign: "left",
                                    padding: "7px 12px",
                                    fontSize: "11px",
                                    fontWeight: 900,
                                    color: "#c2410c",
                                    borderRight: "2px solid #cbd5e1",
                                    whiteSpace: "nowrap",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.02em",
                                  }}>
                                    MEDIA EQUIPO
                                  </td>

                                  {/* Valores promedio de cada columna */}
                                  {activeTableMetricsList.map((metric, colIdx) => {
                                    const { avg } = metricStats[metric.key] || { avg: 0 };
                                    const formattedAvg = metric.key === "MAX Speed(km/h)"
                                      ? avg.toFixed(1)
                                      : Math.round(avg).toLocaleString("es-ES");

                                    return (
                                      <td
                                        key={metric.key}
                                        style={{
                                          padding: "7px 10px",
                                          fontSize: "11px",
                                          fontWeight: 900,
                                          color: "#c2410c",
                                          borderRight: colIdx === activeTableMetricsList.length - 1 ? "none" : "1px solid #fed7aa",
                                          whiteSpace: "nowrap",
                                          background: "#fff7ed",
                                        }}
                                      >
                                        {formattedAvg}
                                      </td>
                                    );
                                  })}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        );
                      })()}

{/* Campo Limpio de Comentario debajo de la Tabla */}
                      <div style={{ marginTop: "6px" }}>
                        <textarea
                          value={tableComment}
                          onChange={(e) => setTableComment(e.target.value)}
                          placeholder="Añadir comentario explicativo para la tabla de variables..."
                          rows={1}
                          style={{
                            width: "100%",
                            padding: "4px 8px",
                            border: "none",
                            borderLeft: "3px solid #0284c7",
                            background: "#f8fafc",
                            fontSize: "11px",
                            fontWeight: 500,
                            color: "#0f172a",
                            outline: "none",
                            resize: "none",
                            fontFamily: "inherit",
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          </>
        )}
            <style jsx global>{`
        @media print {
          html, body {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow-x: hidden !important;
          }
          .general-report-card {
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
            padding: 4px 20px !important;
            margin: 0 !important;
            zoom: 0.75;
            overflow: hidden !important;
            page-break-inside: avoid !important;
          }
          .microciclo-player-charts-row {
            gap: 8px !important;
            margin-bottom: 8px !important;
            max-width: 97% !important;
            margin-left: auto !important;
            margin-right: auto !important;
          }
          .gps-chart-card {
            padding: 8px 10px !important;
          }
          .gps-chart-card h3 {
            margin-bottom: 4px !important;
            font-size: 11px !important;
          }
          .gps-chart-card > div:has(.recharts-responsive-container) {
            height: 135px !important;
          }
          .gps-chart-card .recharts-responsive-container {
            height: 125px !important;
          }
          .gps-chart-card .recharts-wrapper {
            zoom: 0.72;
          }
          .general-report-card.has-following-report {
            page-break-after: always !important;
          }
          .completo-player-header-hide {
            display: none !important;
          }
          .completo-report-separator {
            display: block !important;
            height: 12px !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            clear: both !important;
          }
          .completo-second-header {
            display: flex !important;
            justify-content: center !important;
            align-items: center !important;
            text-align: center !important;
            margin-top: 8px !important;
            margin-bottom: 8px !important;
            padding-bottom: 4px !important;
          }
          .completo-player-report-wrapper {
            page-break-inside: avoid !important;
            page-break-after: avoid !important;
          }
          .completo-player-report-wrapper .general-report-card {
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            margin-bottom: 0 !important;
            padding-bottom: 4px !important;
            border: none !important;
          }
          .gps-chart-legend {
            display: flex !important;
            visibility: visible !important;
            opacity: 1 !important;
            margin-top: 2px !important;
            padding-bottom: 0 !important;
            font-size: 9.5px !important;
          }
          .gps-chart-legend span {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .completo-player-report-wrapper .gps-header-card {
            margin-bottom: 6px !important;
            padding: 4px 8px !important;
            page-break-inside: avoid !important;
          }
          .completo-player-report-wrapper .gps-chart-card {
            padding: 10px 12px 14px 12px !important;
            margin-bottom: 8px !important;
            page-break-inside: avoid !important;
          }
          .completo-player-report-wrapper div[style*="marginBottom: 16px"],
          .completo-player-report-wrapper div[style*="marginBottom: 14px"] {
            margin-bottom: 6px !important;
          }
          .completo-player-report-wrapper section {
            padding: 6px 10px !important;
            page-break-inside: avoid !important;
          }
          .team-gps-table-card {
            page-break-inside: avoid !important;
            margin-top: 10px !important;
          }
          .team-gps-table-container {
            overflow: visible !important;
          }
          .team-gps-table {
            font-size: 7.5px !important;
            width: 100% !important;
          }
          .team-gps-table th,
          .team-gps-table td {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            padding: 2px 3px !important;
          }
        }
      `}</style>
      </main>
    );
}

export default function InformeMicrocicloPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", textAlign: "center" }}>Cargando informe...</div>}>
      <InformeGpsDiarioContent />
    </Suspense>
  );
}
