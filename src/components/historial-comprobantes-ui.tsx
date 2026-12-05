import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EtiquetasFila } from "@/lib/comprobantes-historial";

// Piezas de UI del historial de comprobantes compartidas por las copias de
// Mec A (trimestral-financiero-mec-a.tsx) y Mec B (trimestral-financiero-b.tsx).
// Cada copia arma sus filas y sus filtros; acá solo va la presentación.

function fmtSoles(n: number) {
  return "S/ " + new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtDolares(n: number) {
  return "USD " + new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function etiquetaRemesa(r: string | null | undefined) {
  if (!r) return "sin remesa";
  return /^remesa/i.test(r.trim()) ? r : `Remesa ${r}`;
}

// Etiquetas informativas (color neutro): no son error ni alerta.
export function EtiquetasHistorial({ etiquetas }: { etiquetas: EtiquetasFila | undefined }) {
  if (!etiquetas?.partido && !etiquetas?.compartido) return null;
  const { partido, compartido } = etiquetas;
  const chip =
    "inline-block mt-1 mr-1 text-[10px] font-sans px-1.5 py-0.5 rounded border border-border bg-muted text-muted-foreground cursor-help whitespace-nowrap";
  return (
    <div>
      {partido && (
        <span
          className={chip}
          title={[
            `Pago partido en ${partido.de} partes (mismo comprobante, proveedor y producto).`,
            `Total del documento: ${fmtSoles(partido.totalSoles)}${partido.totalUsd != null ? ` · ${fmtDolares(partido.totalUsd)}` : ""}`,
            ...partido.partes.map((p, i) => {
              const monto = fmtSoles(Number(p.totalSoles ?? 0));
              return p.remesa !== undefined
                ? `Parte ${i + 1}: ${monto} · ${etiquetaRemesa(p.remesa)}`
                : `Parte ${i + 1}: ${monto}`;
            }),
          ].join("\n")}
        >
          Pago partido · parte {partido.parte} de {partido.de}
        </span>
      )}
      {compartido && (
        <span
          className={chip}
          title={[
            `Un solo comprobante cubre ${compartido.productos.length} productos.`,
            `Total sumado: ${fmtSoles(compartido.totalSoles)}${compartido.totalUsd != null ? ` · ${fmtDolares(compartido.totalUsd)}` : ""}`,
            "Productos:",
            ...compartido.productos.map((p) => `· ${p}`),
          ].join("\n")}
        >
          Comprobante compartido · cubre {compartido.productos.length} productos
        </span>
      )}
    </div>
  );
}

export type OpcionFiltro = { value: string; label: string };

// Buscador + clase de documento (+ remesa en Mec B) + limpiar.
export function FiltrosHistorial({
  busqueda,
  onBusqueda,
  clase,
  onClase,
  clases,
  remesa,
  onRemesa,
  remesas,
  activos,
  onLimpiar,
}: {
  busqueda: string;
  onBusqueda: (v: string) => void;
  clase: string;
  onClase: (v: string) => void;
  clases: OpcionFiltro[];
  // Solo Mec B.
  remesa?: string;
  onRemesa?: (v: string) => void;
  remesas?: OpcionFiltro[];
  activos: boolean;
  onLimpiar: () => void;
}) {
  const sel = "h-8 rounded-md border border-input bg-background px-2 text-xs";
  return (
    <div className="flex items-center gap-2 flex-wrap px-3 py-2 border-b border-border bg-background">
      <div className="relative">
        <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busqueda}
          onChange={(e) => onBusqueda(e.target.value)}
          placeholder="Buscar por N° o proveedor"
          className="h-8 w-56 pl-7 text-xs"
          aria-label="Buscar por número de comprobante o proveedor"
        />
      </div>
      <select value={clase} onChange={(e) => onClase(e.target.value)} className={sel} aria-label="Clase de documento">
        <option value="">Todas las clases de documento</option>
        {clases.map((c) => (
          <option key={c.value} value={c.value}>{c.label}</option>
        ))}
      </select>
      {remesas && onRemesa && (
        <select value={remesa ?? ""} onChange={(e) => onRemesa(e.target.value)} className={sel} aria-label="Remesa">
          <option value="">Todas las remesas</option>
          {remesas.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      )}
      <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={onLimpiar} disabled={!activos}>
        <X className="h-3.5 w-3.5 mr-1" /> Limpiar filtros
      </Button>
    </div>
  );
}
