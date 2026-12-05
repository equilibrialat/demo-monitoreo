import { createFileRoute } from "@tanstack/react-router";
import { MensualBandejaRevisor } from "@/components/mensual-bandeja-revisor";
import { ConsultaPorEstado } from "@/components/consulta-por-estado";

type Search = { entidad?: string; periodo?: string };

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/mensual")({
  component: Page,
  // Se conservan los parámetros de enlaces previos (hoy la bandeja no los usa).
  validateSearch: (s: Record<string, unknown>): Search => ({
    entidad: typeof s.entidad === "string" ? s.entidad : undefined,
    periodo: typeof s.periodo === "string" ? s.periodo : undefined,
  }),
  head: () => ({ meta: [{ title: "No objeción · Mensual — Coordinador Regional" }] }),
});

function Page() {
  // Cadena mensual Mec B (REC-01): CORE es el 1er peldaño (visa y pasa a Coord. de Cadenas).
  // El scope por región lo aplica la RLS de reporte_cabecera (puede_ver_entidad).
  return (
    <div className="space-y-8">
    <MensualBandejaRevisor
      perfil="coordinador_regional"
      titulo="No objeción · Reporte mensual (Mec B)"
      descripcion="Primer peldaño de revisión de los reportes mensuales de las entidades de tu región. Al dar la no objeción, el reporte pasa a Coordinación de Cadenas de Valor."
      aprobarLabel="Dar no objeción"
    />
    {/* FE-C2: consulta por estado, borradores incluidos, en lectura. */}
    <ConsultaPorEstado tipo="mensual" mecanismo="B" />
    </div>
  );
}
