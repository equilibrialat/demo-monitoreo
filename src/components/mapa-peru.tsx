/**
 * IND-09 — Mapa coropleta del Perú por departamento (reutilizable).
 *
 * Recibe datos con la misma forma que produce `contar()` del Tablero de Control
 * ({ name, value }[]) donde `name` es un nombre de departamento o región, y pinta
 * cada departamento según su valor (escala secuencial). Los nombres se normalizan
 * (mayúsculas, sin tildes, más alias de Lima/Callao) para calzar con la geometría.
 *
 * Geometría embebida en `@/lib/peru-departamentos` (sin dependencias externas ni
 * llamadas en runtime). Pensado para los cortes por región/departamento de los
 * dashboards de indicadores (impacto, capacitación, productos, etc.).
 */
import { useMemo, useRef, useState } from "react";
import { PERU_VIEWBOX, PERU_DEPARTAMENTOS } from "@/lib/peru-departamentos";

type Punto = { name: string; value: number };

function normalizar(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
}

/** Alias frecuentes hacia el id de departamento de la geometría. */
const ALIAS: Record<string, string> = {
  "LIMA METROPOLITANA": "LIMA",
  "LIMA PROVINCIAS": "LIMA",
  "PROVINCIA DE LIMA": "LIMA",
  "LIMA REGION": "LIMA",
  "PROV. CONST. DEL CALLAO": "CALLAO",
  "PROVINCIA CONSTITUCIONAL DEL CALLAO": "CALLAO",
};

function idDepto(nombre: string): string {
  const n = normalizar(nombre);
  return ALIAS[n] ?? n;
}

type RGB = [number, number, number];
const LIGHT: RGB = [232, 240, 224];
const DARK: RGB = [46, 111, 64];
const SIN_DATO = "#eef2f6";

function mezcla(a: RGB, b: RGB, t: number): string {
  const c = (i: number) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${c(0)}, ${c(1)}, ${c(2)})`;
}

const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });

export function MapaPeru({
  data,
  titulo,
  unidad,
}: {
  data: Punto[];
  titulo?: string;
  unidad?: string;
}) {
  const contRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);

  const valores = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data) {
      const id = idDepto(d.name);
      m.set(id, (m.get(id) ?? 0) + d.value);
    }
    return m;
  }, [data]);

  const [min, max] = useMemo(() => {
    const vs = [...valores.values()];
    return vs.length ? [Math.min(...vs), Math.max(...vs)] : [0, 0];
  }, [valores]);

  const color = (v: number | undefined) => {
    if (v === undefined) return SIN_DATO;
    const t = max > min ? (v - min) / (max - min) : 1;
    return mezcla(LIGHT, DARK, 0.15 + 0.85 * t);
  };

  const move = (id: string) => (e: React.MouseEvent) => {
    const r = contRef.current?.getBoundingClientRect();
    if (!r) return;
    setHover({ id, x: e.clientX - r.left, y: e.clientY - r.top });
  };

  const hovDep = hover ? PERU_DEPARTAMENTOS.find((d) => d.id === hover.id) : null;
  const hovVal = hover ? valores.get(hover.id) : undefined;

  return (
    <div ref={contRef} className="relative" onMouseLeave={() => setHover(null)}>
      {titulo && <div className="mb-2 text-sm font-medium">{titulo}</div>}
      <svg
        viewBox={PERU_VIEWBOX}
        className="mx-auto block h-auto w-full max-w-[380px]"
        role="img"
        aria-label={titulo ?? "Mapa del Perú por departamento"}
      >
        {PERU_DEPARTAMENTOS.map((dep) => {
          const v = valores.get(dep.id);
          return (
            <path
              key={dep.id}
              d={dep.d}
              fill={color(v)}
              stroke="#ffffff"
              strokeWidth={0.6}
              onMouseMove={move(dep.id)}
              className="cursor-default transition-opacity hover:opacity-80"
            />
          );
        })}
      </svg>

      {hovDep && (
        <div
          className="pointer-events-none absolute z-20 whitespace-nowrap rounded bg-foreground px-2 py-1 text-[11px] text-background shadow"
          style={{ left: hover!.x + 10, top: hover!.y + 10 }}
        >
          <div className="font-medium">{hovDep.nombre}</div>
          <div>
            {hovVal !== undefined ? nf.format(hovVal) : "sin dato"}
            {unidad && hovVal !== undefined ? ` ${unidad}` : ""}
          </div>
        </div>
      )}

      {/* Leyenda de escala */}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[10px] text-muted-foreground">
        <span className="tabular-nums">{nf.format(min)}</span>
        <span
          className="h-2 w-24 rounded-full"
          style={{ background: `linear-gradient(to right, ${mezcla(LIGHT, DARK, 0.15)}, ${mezcla(LIGHT, DARK, 1)})` }}
        />
        <span className="tabular-nums">{nf.format(max)}</span>
        <span className="ml-2 inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: SIN_DATO }} /> sin dato
        </span>
      </div>
    </div>
  );
}
