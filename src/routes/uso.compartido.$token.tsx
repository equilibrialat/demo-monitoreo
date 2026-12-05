import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CalendarioUso } from "@/components/uso-graficas";
import {
  BotonPdf,
  EncabezadoImpresion,
  EstiloImpresion,
  MecBadge,
  PanelEntidadesUso,
  SelectorRango,
  useFiltrosEntidades,
  useImprimirPdf,
  useRangoUso,
} from "@/components/uso-vista";
import { formatFechaHora, formatFechaNumerica } from "@/lib/fecha";
import {
  fetchUsoPublicoDiario,
  fetchUsoPublicoEntidad,
  MAX_DIAS_PUBLICO,
  MSG_ENLACE_INVALIDO,
  tokenConForma,
  type Rango,
  type UsoDiarioRow,
  type UsoEntidadBase,
} from "@/lib/uso-plataforma";

// ─────────────────────────────────────────────────────────────────────────────
// Vista pública de uso (sin login, en vivo). Ruta fuera de _authenticated:
// sin guard de sesión, sin sidebar y sin el registro de INGRESO (que vive en
// ese layout). Solo lee por RPC públicas que validan la clave; el wrapper del
// cliente solo registra escrituras sobre tablas, así que aquí no se dispara.
//
// Solo entidades: ni nombres ni conteo de usuarios, ni Equipo del Programa,
// ni montos. El token vive solo en la URL y en la memoria de la consulta:
// no se guarda en localStorage ni se manda a servicios externos.
// ─────────────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/uso/compartido/$token")({
  component: VistaPublica,
  head: () => ({
    meta: [
      { title: "Uso de la plataforma · Monitoreo demo" },
      { name: "robots", content: "noindex, nofollow" },
      // Que el token de la URL no viaje en el Referer a otros sitios.
      { name: "referrer", content: "no-referrer" },
    ],
  }),
});

function VistaPublica() {
  const { token } = Route.useParams();
  if (!tokenConForma(token)) return <EnlaceInvalido />;
  return <VistaUsoPublica token={token} />;
}

function EnlaceInvalido() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="max-w-md space-y-2 text-center">
        <h1 className="text-xl font-semibold text-foreground">{MSG_ENLACE_INVALIDO}</h1>
        <p className="text-sm text-muted-foreground">
          Pide un enlace nuevo a quien te lo compartió.
        </p>
      </div>
    </div>
  );
}

/** Huella corta del token para la clave de caché: el QueryCache global
 *  registra la queryKey de cada consulta fallida en registrar_error_app, y el
 *  token no debe viajar ahí. Distingue enlaces dentro de la misma pestaña sin
 *  permitir reconstruir la clave. */
function huella(token: string): string {
  let h = 5381;
  for (let i = 0; i < token.length; i++) h = ((h << 5) + h + token.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

function VistaUsoPublica({ token }: { token: string }) {
  const r = useRangoUso({ maxDias: MAX_DIAS_PUBLICO });
  const { rango, dias } = r;
  const filtros = useFiltrosEntidades();
  const [entidadSel, setEntidadSel] = useState<UsoEntidadBase | null>(null);
  const { imprimiendo, generadoEn, descargarPdf } = useImprimirPdf(() => setEntidadSel(null));

  // Cada consulta cuenta como acceso al enlace: sin reintentos ni recarga al
  // volver a la pestaña.
  const opciones = { enabled: !!rango, retry: false, refetchOnWindowFocus: false } as const;
  const entidadesQ = useQuery({
    queryKey: ["uso-publico-entidad", huella(token), rango?.desde, rango?.hasta],
    queryFn: () => fetchUsoPublicoEntidad(token, rango!),
    ...opciones,
  });
  const diarioQ = useQuery({
    queryKey: ["uso-publico-diario", huella(token), rango?.desde, rango?.hasta],
    queryFn: () => fetchUsoPublicoDiario(token, rango!),
    ...opciones,
  });

  const invalido = [entidadesQ.error, diarioQ.error].some(
    (e) => e instanceof Error && e.message === MSG_ENLACE_INVALIDO,
  );
  if (invalido) return <EnlaceInvalido />;

  const enVivoAl = entidadesQ.dataUpdatedAt
    ? formatFechaHora(new Date(entidadesQ.dataUpdatedAt).toISOString()).replace(",", "")
    : null;

  return (
    <TooltipProvider>
      <EstiloImpresion />
      <div className="min-h-screen bg-background">
        <div className="uso-print mx-auto max-w-7xl space-y-4 p-3 sm:p-6 print:max-w-none print:p-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">
                Uso de la plataforma de monitoreo
                <span className="font-normal text-muted-foreground"> · Vista de solo lectura</span>
              </h1>
              <p className="text-sm text-muted-foreground print:hidden">
                {rango
                  ? `Del ${formatFechaNumerica(rango.desde)} al ${formatFechaNumerica(rango.hasta)}`
                  : "Elige un rango válido."}
                {enVivoAl && ` · Datos en vivo al ${enVivoAl}`}
              </p>
              <p className="text-sm text-muted-foreground">
                En qué días entra y trabaja cada entidad. Se cuentan días, no guardados.
              </p>
              <EncabezadoImpresion rango={rango} filtros={filtros} generadoEn={generadoEn} />
            </div>
            <BotonPdf onClick={descargarPdf} disabled={!rango || imprimiendo} />
          </div>

          <SelectorRango r={r} filtros={filtros} />

          <PanelEntidadesUso
            rango={rango}
            dias={dias}
            entidadesTodas={entidadesQ.data}
            entidadesCargando={entidadesQ.isLoading}
            entidadesError={entidadesQ.error}
            diario={diarioQ.data}
            diarioCargando={diarioQ.isLoading}
            diarioError={diarioQ.error}
            filtros={filtros}
            onSelectEntidad={setEntidadSel}
            imprimiendo={imprimiendo}
            notaClic="Clic en una entidad para ver sus días en el rango."
          />
        </div>

        <Sheet open={!!entidadSel} onOpenChange={(o) => !o && setEntidadSel(null)}>
          <SheetContent className="w-full sm:max-w-3xl overflow-y-auto">
            {entidadSel && rango && diarioQ.data && (
              <PanelEntidadPublico
                entidad={entidadSel}
                rango={rango}
                dias={dias}
                diario={diarioQ.data}
              />
            )}
          </SheetContent>
        </Sheet>
      </div>
    </TooltipProvider>
  );
}

/** Su fila del calendario y los días con movimiento en el rango. Sin
 *  nombres de personas, sin horas, sin detalle por tabla. */
function PanelEntidadPublico({
  entidad,
  rango,
  dias,
  diario,
}: {
  entidad: UsoEntidadBase;
  rango: Rango;
  dias: string[];
  diario: UsoDiarioRow[];
}) {
  const suyos = useMemo(
    () =>
      diario
        .filter((d) => d.entidad_id === entidad.entidad_id)
        .sort((a, b) => (a.fecha < b.fecha ? 1 : -1)),
    [diario, entidad.entidad_id],
  );

  return (
    <div className="space-y-5">
      <SheetHeader>
        <SheetTitle className="flex items-center gap-2">
          {entidad.entidad} <MecBadge m={entidad.mecanismo} />
        </SheetTitle>
        <SheetDescription>
          Del {formatFechaNumerica(rango.desde)} al {formatFechaNumerica(rango.hasta)}
        </SheetDescription>
      </SheetHeader>

      <CalendarioUso
        dias={dias}
        diario={suyos}
        entidades={[entidad]}
        onSelectEntidad={() => {}}
        notaClic={false}
      />

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Días con movimiento</h3>
        <Card>
          <CardContent className="p-0">
            {suyos.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                No entró a la plataforma en este rango.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {suyos.map((d) => (
                  <li key={d.fecha} className="flex flex-wrap gap-x-4 gap-y-1 p-2">
                    <span className="w-24 tabular-nums font-medium">
                      {formatFechaNumerica(d.fecha)}
                    </span>
                    <span className={d.guardo ? "" : "text-muted-foreground"}>
                      {d.guardo ? `Guardó en: ${d.bloques ?? "—"}` : "Solo entró"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
