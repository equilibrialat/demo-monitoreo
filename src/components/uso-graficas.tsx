import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFechaNumerica } from "@/lib/fecha";
import { diaSemana, type UsoDiarioRow, type UsoEntidadBase } from "@/lib/uso-plataforma";

// Gráficas de "Uso de la plataforma". Solo muestran DÍAS (si una entidad se
// movió o no), nunca cuántas veces guardó.

type FiltroMec = "todas" | "A" | "B";

/** "07/10". */
function ddmm(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

// Mec A / Mec B: categórico de 2. En claro, la paleta del sistema; en oscuro,
// pasos más claros del mismo par (los del sistema caen bajo 3:1 sobre la
// tarjeta oscura). Validado con el chequeo de CVD/contraste en ambos modos.
const CONFIG = {
  A: { label: "Mec A", theme: { light: "var(--chart-1)", dark: "#497ef7" } },
  B: { label: "Mec B", theme: { light: "var(--chart-2)", dark: "#00ae75" } },
} satisfies ChartConfig;

/** Línea "Entidades que se movieron cada día", una por mecanismo. */
export function EntidadesPorDia({
  dias,
  diario,
  todasEntidades,
  mec,
  paraImprimir = false,
  className = "",
}: {
  /** Mientras se arma el PDF la gráfica va a ancho fijo: Recharts no se
   *  vuelve a medir al pasar a papel. */
  paraImprimir?: boolean;
  className?: string;
  dias: string[];
  diario: UsoDiarioRow[];
  todasEntidades: UsoEntidadBase[];
  mec: FiltroMec;
}) {
  const series: ("A" | "B")[] = mec === "todas" ? ["A", "B"] : [mec];

  const totales = useMemo(() => {
    const t = { A: 0, B: 0 };
    for (const e of todasEntidades)
      if (e.mecanismo === "A" || e.mecanismo === "B") t[e.mecanismo]++;
    return t;
  }, [todasEntidades]);

  const data = useMemo(() => {
    const porDia = new Map<string, { A: Set<string>; B: Set<string> }>();
    for (const r of diario) {
      if (r.mecanismo !== "A" && r.mecanismo !== "B") continue;
      let d = porDia.get(r.fecha);
      if (!d) porDia.set(r.fecha, (d = { A: new Set(), B: new Set() }));
      d[r.mecanismo].add(r.entidad_id);
    }
    return dias.map((dia) => {
      const d = porDia.get(dia);
      return { dia, etiqueta: ddmm(dia), A: d?.A.size ?? 0, B: d?.B.size ?? 0 };
    });
  }, [dias, diario]);

  const yMax = Math.max(1, ...series.map((s) => totales[s]));
  const conPuntos = dias.length <= 45;

  return (
    <Card className={`print:break-inside-avoid ${className}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Entidades que se movieron cada día</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <ChartContainer
          config={CONFIG}
          // A4 horizontal con 12 mm de margen: ~1030 px útiles, menos el
          // relleno de la tarjeta.
          className={
            paraImprimir ? "aspect-auto h-[180px] w-[960px] max-w-none" : "aspect-auto h-60 w-full"
          }
        >
          <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="etiqueta"
              tickLine={false}
              axisLine={false}
              minTickGap={16}
              tickMargin={6}
            />
            <YAxis
              domain={[0, yMax]}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={28}
            />
            <ChartTooltip
              cursor={{ strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return (
                  <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md space-y-1">
                    <div className="font-medium">{formatFechaNumerica(p.dia)}</div>
                    {series.map((s) => (
                      <div key={s} className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ background: `var(--color-${s})` }}
                        />
                        <span>
                          {CONFIG[s].label}: {p[s]} de {totales[s]} entidades
                        </span>
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            {series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
            {series.map((s) => (
              <Line
                key={s}
                dataKey={s}
                name={s}
                type="linear"
                stroke={`var(--color-${s})`}
                strokeWidth={2}
                dot={conPuntos ? { r: 3, strokeWidth: 0, fill: `var(--color-${s})` } : false}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ChartContainer>
        <p className="text-xs text-muted-foreground">
          Entidades que entraron o guardaron algo ese día. No mide cuánto trabajaron, solo si se
          movieron.
          {series.map((s) => ` ${CONFIG[s].label}: ${totales[s]} entidades en total.`).join("")}
        </p>
      </CardContent>
    </Card>
  );
}

// Hoja A4 horizontal con 12 mm de margen: 273 × 186 mm útiles (≈1030 × 700
// px). Descontando el relleno de la tarjeta, la columna de nombres (38 mm),
// título, leyenda y cabeceras quedan ≈830 × 520 px para las casillas.
const PDF_ANCHO_DIAS_PX = 830;
const PDF_ALTO_FILAS_PX = 520;

/** Calendario de uso: una fila por entidad, una columna por día. */
export function CalendarioUso<T extends UsoEntidadBase>({
  dias,
  diario,
  entidades,
  onSelectEntidad,
  paraImprimir = false,
  className = "",
  notaClic = true,
}: {
  dias: string[];
  diario: UsoDiarioRow[];
  entidades: T[];
  onSelectEntidad: (e: T) => void;
  /** PDF: a todo el ancho de la hoja, con el ancho de casilla calculado según
   *  los días del rango (sin cortar días) y nombres a 9 pt. */
  paraImprimir?: boolean;
  className?: string;
  /** "Clic en una fila…": no aplica cuando ya es el detalle de una entidad. */
  notaClic?: boolean;
}) {
  const porCasilla = useMemo(() => {
    const m = new Map<string, UsoDiarioRow>();
    for (const r of diario) m.set(`${r.entidad_id}|${r.fecha}`, r);
    return m;
  }, [diario]);

  // Pantalla: columnas de 1.25rem y scroll horizontal dentro de la tarjeta.
  // PDF: las columnas de día reparten todo el ancho útil; el alto de fila
  // sale del ancho de casilla, con tope para que las filas entren en la hoja
  // y piso para que el nombre a 9 pt no se pise.
  const anchoCasilla = PDF_ANCHO_DIAS_PX / Math.max(1, dias.length);
  const altoFila = Math.max(
    16,
    Math.min(28, anchoCasilla * 2, PDF_ALTO_FILAS_PX / Math.max(1, entidades.length)),
  );
  const estiloGrid = paraImprimir
    ? {
        gridTemplateColumns: `38mm repeat(${dias.length}, minmax(0, 1fr))`,
        gridTemplateRows: "auto auto",
        gridAutoRows: `${altoFila}px`,
      }
    : { gridTemplateColumns: `minmax(7rem, 12rem) repeat(${dias.length}, 1.25rem)` };
  // Con casillas angostas no entra cada número: se rotulan el 1 y los
  // múltiplos de 5 (sin el 30, que quedaría pegado al 1 siguiente).
  const rotular = (dia: string) => {
    const n = Number(dia.slice(8, 10));
    return !paraImprimir || anchoCasilla >= 14 || n === 1 || (n % 5 === 0 && n < 30);
  };

  return (
    <Card className={`print:break-inside-avoid ${className}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Calendario de uso por entidad</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Leyenda sin "oscura/clara" (en modo oscuro la casilla llena se ve
            clara) y sin separadores sueltos: cada ítem es muestra + texto y no
            se parte; en el PDF va en una sola línea. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground print:flex-nowrap">
          <span className="whitespace-nowrap">Cada casilla es un día.</span>
          <LeyendaItem tipo="guardo" texto="Casilla llena: guardó información" />
          <LeyendaItem tipo="entro" texto="Casilla tenue: entró sin guardar" />
          <LeyendaItem tipo="nada" texto="Casilla vacía: no entró" />
        </div>

        {/* El scroll horizontal vive aquí, no en la página. */}
        <div className="max-w-full overflow-x-auto pb-1">
          <div
            className={`grid gap-[2px] text-xs ${paraImprimir ? "w-full gap-px" : "w-max"}`}
            style={estiloGrid}
            role="table"
            aria-label="Calendario de uso por entidad"
          >
            {/* Fila de meses: el mes se marca sobre el primer día del rango y
                sobre cada día 1. */}
            <div className="sticky left-0 z-10 bg-card text-muted-foreground" aria-hidden="true" />
            {dias.map((dia, i) => (
              <div
                key={`m-${dia}`}
                aria-hidden="true"
                className="overflow-visible whitespace-nowrap text-[10px] font-semibold uppercase leading-4 text-foreground"
              >
                {i === 0 || dia.endsWith("-01") ? MESES[Number(dia.slice(5, 7)) - 1] : ""}
              </div>
            ))}
            <div
              className="sticky left-0 z-10 bg-card leading-5 text-muted-foreground"
              role="columnheader"
            >
              Día
            </div>
            {dias.map((dia) => {
              const finde = diaSemana(dia) === 0 || diaSemana(dia) === 6;
              const primero = dia.endsWith("-01");
              return (
                <div
                  key={dia}
                  role="columnheader"
                  title={formatFechaNumerica(dia)}
                  className={`overflow-visible whitespace-nowrap text-center tabular-nums leading-5 ${
                    paraImprimir ? "text-[8pt]" : ""
                  } ${finde ? "text-muted-foreground/50" : "text-muted-foreground"} ${
                    primero ? "font-semibold text-foreground" : ""
                  }`}
                >
                  {rotular(dia) ? Number(dia.slice(8, 10)) : ""}
                </div>
              );
            })}

            {entidades.map((e) => (
              <div
                key={e.entidad_id}
                role="row"
                className="contents cursor-pointer group"
                onClick={() => onSelectEntidad(e)}
              >
                <div
                  role="rowheader"
                  className={`sticky left-0 z-10 truncate bg-card pr-2 group-hover:underline ${
                    paraImprimir ? "self-center text-[9pt] leading-tight" : "leading-5"
                  }`}
                  title={e.entidad}
                >
                  {e.entidad}
                </div>
                {dias.map((dia) => {
                  const r = porCasilla.get(`${e.entidad_id}|${dia}`);
                  const tipo = !r ? "nada" : r.guardo ? "guardo" : "entro";
                  const detalle = !r
                    ? "No entró"
                    : r.guardo
                      ? `Guardó en: ${r.bloques ?? "—"}`
                      : "Solo entró";
                  const texto = `${ddmm(dia)} · ${e.entidad} · ${detalle}`;
                  return (
                    <div key={dia} role="cell" title={texto} aria-label={texto} className="p-px">
                      <Casilla tipo={tipo} llena={paraImprimir} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        {notaClic && (
          <p className="text-xs text-muted-foreground print:hidden">
            Clic en una fila para ver el detalle de la entidad.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];

function LeyendaItem({ tipo, texto }: { tipo: TipoCasilla; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="h-3.5 w-3.5 shrink-0">
        <Casilla tipo={tipo} />
      </span>
      {texto}
    </span>
  );
}

type TipoCasilla = "guardo" | "entro" | "nada";

/** `llena`: ocupa toda la celda (PDF, donde la celda ya tiene el tamaño
 *  calculado). Si no, cuadrada de hasta 1rem. */
export function Casilla({ tipo, llena = false }: { tipo: TipoCasilla; llena?: boolean }) {
  const cls =
    tipo === "guardo"
      ? "bg-primary"
      : tipo === "entro"
        ? "bg-primary/25"
        : "border border-border bg-transparent";
  const tam = llena ? "h-full w-full" : "aspect-square w-full max-w-4 min-w-1";
  return <span className={`block rounded-[3px] ${tam} ${cls}`} />;
}
