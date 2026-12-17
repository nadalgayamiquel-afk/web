"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { getActiveJugadores, getAllGpsDatos, getSesionesDiaRange, getEstadoDiarioConFechas, getFuerzaSesionesForMatrix } from "@/app/actions";
import PlanIndividualTab from "@/app/deportistas/[id]/PlanIndividualTab";

export default function PlanIndividualPage() {
  const [jugadores, setJugadores] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [gpsRecords, setGpsRecords] = useState<any[]>([]);
  const [sesionesDia, setSesionesDia] = useState<any[]>([]);
  const [estadoDiario, setEstadoDiario] = useState<Record<string, string>>({});
  const [sheetTareasMap, setSheetTareasMap] = useState<Record<string, string[]>>({});
  const [fuerzaMatrix, setFuerzaMatrix] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    Promise.all([
      getActiveJugadores(),
      getAllGpsDatos(),
      getSesionesDiaRange("2025-07-01", "2027-07-01"),
      getEstadoDiarioConFechas(),
      fetch("/api/gps-tareas").then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      getFuerzaSesionesForMatrix(),
    ])
      .then(([jList, gList, sList, eMap, tMap, fMat]) => {
        const list = Array.isArray(jList) ? jList : [];
        setJugadores(list);
        if (list.length > 0) {
          let lastId = "";
          try {
            lastId = localStorage.getItem("plan_individual_last_player_id") || "";
          } catch {}
          const exists = lastId && list.some((j: any) => j.id === lastId);
          setSelectedId(exists ? lastId : list[0].id);
        }
        setGpsRecords(Array.isArray(gList) ? gList : []);
        setSesionesDia(Array.isArray(sList) ? sList : []);
        setEstadoDiario(eMap && typeof eMap === "object" ? eMap : {});
        setSheetTareasMap(tMap && typeof tMap === "object" ? tMap : {});
        setFuerzaMatrix(fMat && typeof fMat === "object" ? fMat : {});
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const activeJugador = jugadores.find((j) => j.id === selectedId) || jugadores[0];

  return (
    <div style={{ minHeight: "100vh", background: "#f1f5f9", padding: "10px 14px" }}>
      <div style={{ width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "10px" }}>
        <div className="no-print-plan" style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <Link href="/" style={{ padding: "6px 12px", borderRadius: "8px", background: "#f1f5f9", color: "#0f172a", fontWeight: 700, fontSize: "12px", textDecoration: "none" }}>
              ← Menú
            </Link>
            <strong style={{ fontSize: "15px", color: "#0f172a" }}>📋 Plan Individual</strong>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Deportista:</span>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                try {
                  localStorage.setItem("plan_individual_last_player_id", e.target.value);
                } catch {}
              }}
              style={{ padding: "6px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px", fontWeight: 800, color: "#0f172a", background: "#ffffff" }}
            >
              {jugadores.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.apodo || j.nombre} {j.posicion ? `· ${j.posicion}` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: "40px", textAlign: "center", color: "#64748b", fontWeight: 700 }}>
            Cargando datos del deportista...
          </div>
        ) : activeJugador ? (
          <PlanIndividualTab key={activeJugador.id} jugador={activeJugador} gpsRecords={gpsRecords} sesionesDia={sesionesDia} estadoDiario={estadoDiario} sheetTareasMap={sheetTareasMap} fuerzaMatrix={fuerzaMatrix} />
        ) : (
          <div style={{ padding: "40px", textAlign: "center", color: "#64748b", fontWeight: 700 }}>
            No hay deportistas activos para el equipo seleccionado.
          </div>
        )}
      </div>
    </div>
  );
}
