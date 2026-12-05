import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { EditorEncuesta, ListaEncuestas } from "@/components/encuestas-admin";
import { ReporteEncuesta } from "@/components/encuesta-reporte";

// Admin · Encuestas. Una sola ruta: la lista, y con ?id= el editor (o la
// vista de solo lectura si ya está publicada/cerrada); con ?id=&vista=reporte,
// el reporte. ?id=nueva abre un borrador nuevo sin guardar.
type Search = { id?: string; vista?: "reporte" };

export const Route = createFileRoute("/_authenticated/dashboard/admin/encuestas")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    id: typeof s.id === "string" && s.id ? s.id : undefined,
    vista: s.vista === "reporte" ? "reporte" : undefined,
  }),
  component: Page,
  head: () => ({ meta: [{ title: "Encuestas · Admin" }] }),
});

function Page() {
  const { usuario } = useAuth();
  const { id, vista } = Route.useSearch();
  if (!usuario || usuario.perfil !== "admin") {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Esta pantalla corresponde al perfil Administrador de Plataforma.
      </div>
    );
  }
  if (id && vista === "reporte" && id !== "nueva") return <ReporteEncuesta key={id} id={id} />;
  if (id) return <EditorEncuesta key={id} id={id} />;
  return <ListaEncuestas />;
}
