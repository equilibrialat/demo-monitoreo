import { formatFechaHora } from "@/lib/fecha";
import { accionTdrLabel, perfilTdrLabel, type TdrEvento } from "@/lib/tdr";

// Fila 166: historial del TDR en tabla — Fecha · Estado · Aprobador ·
// Comentarios — en orden de fecha. Sale de `tdr_evento`; `tdr_paso` no sirve de
// historial porque se rehace en cada reenvío. Los comentarios respetan saltos
// de línea, párrafos y tabulaciones (fila 165).
export function TdrHistorialTabla({ eventos }: { eventos: TdrEvento[] }) {
  if (eventos.length === 0) {
    return <p className="text-xs text-muted-foreground">Sin movimientos registrados.</p>;
  }
  const filas = [...eventos].sort((a, b) =>
    (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted/50">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Fecha</th>
            <th className="px-2 py-1.5 text-left font-medium">Estado</th>
            <th className="px-2 py-1.5 text-left font-medium">Aprobador</th>
            <th className="px-2 py-1.5 text-left font-medium">Comentarios</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((e) => (
            <tr key={e.id} className="border-t align-top">
              <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                {formatFechaHora(e.created_at)}
              </td>
              <td className="px-2 py-1.5">{accionTdrLabel(e.accion)}</td>
              <td className="px-2 py-1.5">
                <div>{e.actor_nombre ?? "—"}</div>
                {e.perfil && (
                  <div className="text-[10px] text-muted-foreground">{perfilTdrLabel(e.perfil)}</div>
                )}
              </td>
              <td className="whitespace-pre-wrap px-2 py-1.5 text-muted-foreground">
                {e.comentarios ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
