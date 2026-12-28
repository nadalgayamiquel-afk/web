import { getMasterBackupTable } from "@/app/lib/masterBackup";
import Link from "next/link";
import { getAllJugadoresForDeportistas } from "../actions";
import DeportistasGrid from "./deportistas-grid";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Jugador = {
  id: string;
  nombre: string;
  apodo: string | null;
  cor_id: string | null;
  dorsal: number | string | null;
  posicion: string | null;
  equipo: string | null;
  temporada: string | null;
  foto_url: string | null;
  activo: boolean | null;
};

async function getJugadores() {
  let finalJugadores: any[] = [];
  try {
    const data = await getAllJugadoresForDeportistas();
    if (data && data.length > 0) {
      finalJugadores = data;
    }
  } catch (e) {}

  // Si Supabase no devolvió datos, cargar del backup maestro empaquetado
  if (finalJugadores.length === 0) {
    try {
      finalJugadores = getMasterBackupTable("jugadores");
    } catch (e) {}
  }

  return finalJugadores.map((j: any) => ({
    ...j,
    dorsal: j.dorsal !== undefined && j.dorsal !== null ? j.dorsal : j.cor_id,
  })) as Jugador[];
}

export default async function DeportistasPage() {
  const jugadores = await getJugadores();

  return (
    <main className="athletes-page" style={{ paddingTop: "16px", paddingBottom: "40px" }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          background: "#ffffff",
          padding: "12px 18px",
          borderRadius: "12px",
          border: "1px solid #cbd5e1",
          boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
          maxWidth: "1240px",
          margin: "0 auto 16px auto",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <Link
            href="/"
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
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "22px" }}>🏃</span>
            <h1 style={{ fontSize: "16px", fontWeight: 900, color: "#0f172a", margin: 0, letterSpacing: "-0.02em", fontFamily: "system-ui, -apple-system, sans-serif", textTransform: "uppercase" }}>
              DEPORTISTAS
            </h1>
          </div>
        </div>

        <div style={{ fontSize: "11px", fontWeight: 800, color: "#64748b" }}>
          Plantilla ({jugadores.filter((j) => j.activo !== false && !/prat|manresa/i.test(j.equipo || "") && !/25|2025/.test(j.temporada || "")).length} miembros)
        </div>
      </header>

      {jugadores.length === 0 ? (
        <section className="athletes-empty">
          <span className="empty-icon">+</span>
          <h2>Aún no hay jugadores activos</h2>
          <p>Cuando la plantilla esté conectada, sus perfiles aparecerán aquí.</p>
        </section>
      ) : (
        <DeportistasGrid jugadores={jugadores} />
      )}
    </main>
  );
}