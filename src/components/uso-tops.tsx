import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFechaNumerica } from "@/lib/fecha";
import type { UsoEntidadBase } from "@/lib/uso-plataforma";

// Tops de "Uso de la plataforma". Se ordena y se muestra en DÍAS, nunca en
// guardados. Reciben las entidades ya filtradas por rango y mecanismo.

function dias(n: number): string {
  return `${n} ${n === 1 ? "día" : "días"}`;
}

export function UsoTops<T extends UsoEntidadBase>({
  entidades,
  onSelectEntidad,
}: {
  entidades: T[];
  onSelectEntidad: (e: T) => void;
}) {
  const masMovidas = useMemo(
    () =>
      entidades
        .filter((e) => e.dias_uso > 0)
        .sort(
          (a, b) =>
            (b.dias_con_trabajo ?? 0) - (a.dias_con_trabajo ?? 0) ||
            b.dias_uso - a.dias_uso ||
            a.entidad.localeCompare(b.entidad),
        )
        .slice(0, 5),
    [entidades],
  );
  const sinMovimiento = useMemo(() => entidades.filter((e) => e.dias_uso === 0), [entidades]);

  return (
    <div className="grid gap-3 md:grid-cols-2 print:grid-cols-2 print:break-inside-avoid">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Las 5 que más se movieron</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {masMovidas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguna entidad se movió en el rango.</p>
          ) : (
            <ol className="space-y-1 text-sm">
              {masMovidas.map((e, i) => (
                <li key={e.entidad_id}>
                  <button
                    type="button"
                    onClick={() => onSelectEntidad(e)}
                    className="flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left hover:bg-muted/40"
                  >
                    <span className="w-4 tabular-nums text-muted-foreground">{i + 1}.</span>
                    <span className="flex-1 font-medium">{e.entidad}</span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                      {dias(e.dias_con_trabajo ?? 0)} guardando · {dias(e.dias_uso)} de uso
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-muted-foreground">Cuenta días, no guardados.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Sin movimiento en el rango</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {sinMovimiento.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todas se movieron en el rango.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {sinMovimiento.map((e) => (
                <li key={e.entidad_id}>
                  <button
                    type="button"
                    onClick={() => onSelectEntidad(e)}
                    className="flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left hover:bg-muted/40"
                  >
                    <span className="flex-1 font-medium">{e.entidad}</span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {e.ultimo_movimiento
                        ? `Último movimiento: ${formatFechaNumerica(e.ultimo_movimiento)}`
                        : "Nunca"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">Cuenta días, no guardados.</p>
        </CardContent>
      </Card>
    </div>
  );
}
