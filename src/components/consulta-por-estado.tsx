import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MelPeriodConsolidated } from "@/components/mel-period-consolidated";
import { currentQuarter } from "@/lib/mel-shared";
import { mesAnterior, ultimoTrimestreCerrado } from "@/lib/periodo-supervision";

/**
 * FE-C2 — Modo consulta de supervisores (CORE en Mec B, asesora en todo Mec A).
 *
 * Debajo de la bandeja (que solo trae lo que espera su visto), el supervisor ve
 * TODAS sus entidades por estado del motor, borradores incluidos, en lectura:
 * es el mismo consolidado del MEL (reporte_cabecera + peldaño activo), acotado
 * por la RLS a las entidades que el perfil puede ver y por mecanismo.
 */
export function ConsultaPorEstado({
  tipo,
  mecanismo,
  modoAsesora = false,
}: {
  tipo: "mensual" | "trimestral";
  mecanismo: "A" | "B";
  /** ASESORA-16NOV filas 98 a 103: columnas y selector de la asesora (ver MelPeriodConsolidated). */
  modoAsesora?: boolean;
}) {
  // SUP-EST-02: abre en el mes anterior y el último trimestre cerrado (decisión S2,
  // 4-nov): el periodo en curso todavía no se reporta y salía todo "Sin iniciar".
  const [mes, setMes] = useState(mesAnterior());
  const cur = currentQuarter();
  const anio = Number(cur.split("-")[0]);
  const opts = [anio - 1, anio].flatMap((y) => ["Q1", "Q2", "Q3", "Q4"].map((q) => `${y}-${q}`));
  const [trim, setTrim] = useState(ultimoTrimestreCerrado());

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Consulta por estado</h2>
        <span className="text-xs text-muted-foreground">
          Todas tus entidades, borradores incluidos · solo lectura
        </span>
        <div className="ml-auto flex items-center gap-2">
          <label className="text-sm text-muted-foreground">{tipo === "mensual" ? "Mes:" : "Trimestre:"}</label>
          {tipo === "mensual" ? (
            <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-44" />
          ) : (
            <Select value={trim} onValueChange={setTrim}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {opts.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>
      <MelPeriodConsolidated
        title={tipo === "mensual" ? "Reportes mensuales" : "Informes trimestrales técnicos"}
        subtitle={`Mecanismo ${mecanismo} · estado y etapa por entidad en el flujo de no objeción`}
        periodo={tipo === "mensual" ? mes : trim}
        mecanismo={mecanismo}
        showEntityDrilldown
        motorTipos={[tipo]}
        modoAsesora={modoAsesora}
      />
    </div>
  );
}
