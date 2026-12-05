import { useMemo, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  fisicoMostrable,
  useAvanceFisicoTarjetas,
  type AvanceFisicoTarjetaRow,
} from "@/lib/avance-fisico-tarjetas";

/**
 * Avance de ejecución · tarjetas de avance físico (hoja de pedidos, fila 39).
 *
 * Una tarjeta del total de la entidad y una por resultado, con su % y su
 * semáforo. Cambian con el selector Acumulado / trimestre de la vista.
 *
 * Fuente única: `v_avance_fisico_tarjetas` (lib/avance-fisico-tarjetas). Desde
 * P137 el avance no es en cascada: el resultado y la entidad promedian todas
 * sus actividades con meta. Nada se calcula aquí: el % y los conteos vienen de
 * la vista.
 *
 * Segunda vuelta (10-nov-2026): tarjetas compactas. En las de resultado va solo
 * el código ("R1") y el %; el nombre completo sale en un globito al pasar el
 * mouse o al tocar, porque ya está en la tabla.
 *
 * Pedidos del 11-nov-2026 (filas 48 a 50): título "AVANCE FÍSICO" a secas y,
 * en cada tarjeta, una línea de conteo (actividades · productos o resultados)
 * y una de cálculo, en lugar del texto largo anterior.
 */

const SEM_COLOR = {
  verde: "#16a34a",
  amarillo: "#d97706",
  rojo: "#dc2626",
  gris: "#9ca3af",
} as const;

/** Código del resultado con su nombre en un globito (mouse: al pasar; táctil: al tocar). */
function CodigoConNombre({ codigo, nombre }: { codigo: string; nombre: string | null }) {
  const [abierto, setAbierto] = useState(false);
  const conMouse = useRef(false);
  if (!nombre) return <span className="text-xs font-semibold text-foreground">{codigo}</span>;
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="text-xs font-semibold text-foreground underline decoration-dotted underline-offset-2"
          aria-label={`${codigo}: ver el nombre del resultado`}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            conMouse.current = true;
            setAbierto(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            conMouse.current = false;
            setAbierto(false);
          }}
          onClick={(e) => {
            // Con mouse ya lo abre el paso del puntero: el clic no lo cierra.
            if (conMouse.current) e.preventDefault();
          }}
        >
          {codigo}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-auto max-w-xs p-2 text-xs leading-snug"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <span className="font-medium">{codigo}</span> — {nombre}
      </PopoverContent>
    </Popover>
  );
}

/** "8 actividades", "1 Producto": singular cuando el conteo es 1. */
function contar(n: number, singular: string, plural: string) {
  return `${n} ${n === 1 ? singular : plural}`;
}

function Tarjeta({
  titulo,
  nivel,
  fila,
  trimestral,
}: {
  titulo: React.ReactNode;
  /** Nivel de la tarjeta: define el conteo de hijos y la línea de cálculo. */
  nivel: "entidad" | "resultado";
  fila: AvanceFisicoTarjetaRow | undefined;
  trimestral: boolean;
}) {
  const { pct, color } = fisicoMostrable(fila);
  const nMeta = Number(fila?.n_act_con_meta ?? 0);
  const nHijos = Number(fila?.n_hijos ?? 0);
  const hijos =
    nivel === "entidad" ? contar(nHijos, "Resultado", "Resultados") : contar(nHijos, "Producto", "Productos");
  const calculo =
    nivel === "entidad"
      ? "Promedio simple del avance de las actividades"
      : "Promedio simple del avance de las actividades de sus productos";
  return (
    <div className="min-w-[150px] max-w-[240px] flex-1 rounded-lg border border-border bg-card px-2.5 py-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate">{titulo}</span>
        {fila ? (
          <span className="text-base font-semibold tabular-nums leading-none text-foreground">
            {pct === null ? "—" : `${pct.toFixed(1)}%`}
          </span>
        ) : null}
        {/* Sin avance registrado el semáforo va en gris: nunca rojo por falta de dato. */}
        <span
          className="inline-block h-3 w-3 shrink-0 rounded-full"
          style={{ backgroundColor: SEM_COLOR[color ?? "gris"] }}
          role="img"
          aria-label="Semáforo"
        />
      </div>
      {fila ? null : (
        <div className="mt-0.5 text-[11px] font-medium text-muted-foreground">
          {trimestral ? "Sin reporte en el trimestre" : "Sin avance registrado"}
        </div>
      )}
      {fila ? (
        <p className="mt-1 text-[10px] font-medium leading-snug text-foreground">
          {contar(nMeta, "actividad", "actividades")} · {hijos}
        </p>
      ) : null}
      <p className={`${fila ? "" : "mt-1 "}text-[10px] leading-snug text-muted-foreground`}>{calculo}</p>
      {trimestral ? (
        <p className="text-[10px] leading-snug text-muted-foreground">Solo los meses del trimestre.</p>
      ) : null}
    </div>
  );
}

export function AvanceFisicoTarjetas({
  entidadId,
  periodo,
}: {
  entidadId: string | null;
  /** 'ACUMULADO' o el trimestre elegido en el selector de la vista ('2026-Q3'). */
  periodo: string;
}) {
  const { trimestral, filas, resultados, indice, isLoading, isError } = useAvanceFisicoTarjetas(
    entidadId,
    periodo,
  );

  // Resultados con tarjeta: los que la vista trae en cualquier corte, en el
  // orden de su código. Si en el corte elegido no hay fila, la tarjeta lo dice.
  const conTarjeta = useMemo(() => {
    const conFila = new Set(
      filas.filter((f) => f.nivel === "resultado" && f.resultado_id).map((f) => f.resultado_id!),
    );
    return resultados.filter((r) => conFila.has(r.id));
  }, [filas, resultados]);

  if (!entidadId) return null;

  return (
    <section aria-label="Avance físico" className="space-y-2">
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Avance físico
      </div>
      {isLoading ? (
        <div className="text-xs text-muted-foreground">Cargando…</div>
      ) : isError ? (
        <div className="text-xs text-red-700">No se pudo cargar el avance físico.</div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Tarjeta
            titulo={<span className="text-xs font-semibold text-foreground">Total de la entidad</span>}
            nivel="entidad"
            fila={indice.entidad}
            trimestral={trimestral}
          />
          {conTarjeta.map((r) => (
            <Tarjeta
              key={r.id}
              titulo={<CodigoConNombre codigo={r.codigo} nombre={r.descripcion} />}
              nivel="resultado"
              fila={indice.porResultadoId.get(r.id)}
              trimestral={trimestral}
            />
          ))}
        </div>
      )}
    </section>
  );
}
