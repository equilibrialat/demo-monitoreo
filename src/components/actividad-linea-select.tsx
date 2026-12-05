import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  textoSaldoUsd,
  textoSobregiro,
  type ActividadConSaldo,
} from "@/lib/use-socios-entidad";

/**
 * FE-LOTE1-MECA — Selector de actividad de la captura: solo las actividades
 * con línea del socio (o de la fuente, en SECO), con su saldo disponible en
 * USD al lado. Primero las con saldo; luego las sobregiradas, en rojo.
 *
 * `fuera`: actividad ya elegida que no está en la lista (p. ej. la que trae
 * el TDR y el socio no tiene): se muestra marcada "sin línea para este socio".
 */
export function ActividadLineaSelect({
  actividades,
  value,
  onChange,
  disabled = false,
  placeholder,
  fuera,
  size = "md",
}: {
  actividades: ActividadConSaldo[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  /** Texto del campo vacío (p. ej. "Elige primero el socio"). */
  placeholder: string;
  fuera?: { id: string; codigo: string; descripcion: string } | null;
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const sel = actividades.find((a) => a.id === value) ?? null;
  const selFuera = !sel && fuera && fuera.id === value ? fuera : null;
  const conSaldo = actividades.filter((a) => !a.sobregirada);
  const sobregiradas = actividades.filter((a) => a.sobregirada);

  const triggerCls =
    size === "sm"
      ? "w-full h-8 rounded border border-border bg-background px-2 text-xs"
      : "w-full h-9 rounded-md border border-input bg-background px-3 text-sm";
  const texto = sel
    ? `${sel.codigo} · ${sel.descripcion}`
    : selFuera
      ? `${selFuera.codigo} · ${selFuera.descripcion}`
      : placeholder;

  const item = (a: ActividadConSaldo) => (
    <CommandItem
      key={a.id}
      value={`${a.codigo} ${a.descripcion} ${a.id}`}
      onSelect={() => {
        onChange(a.id);
        setOpen(false);
      }}
    >
      <Check
        className={cn("mr-2 h-3.5 w-3.5 shrink-0 self-start", value === a.id ? "opacity-100" : "opacity-0")}
      />
      <span className="font-mono text-xs self-start">{a.codigo}</span>
      <span className="text-muted-foreground ml-2 min-w-0 flex-1 whitespace-normal break-words">
        {a.descripcion}
      </span>
      <span
        className={cn(
          "ml-2 shrink-0 self-start text-xs tabular-nums",
          a.sobregirada ? "font-medium text-destructive" : "text-foreground",
        )}
      >
        {a.sobregirada && a.sobregiro != null ? textoSobregiro(a.sobregiro) : textoSaldoUsd(a.saldo)}
      </span>
    </CommandItem>
  );

  return (
    <div className="space-y-1">
      <Popover open={open} onOpenChange={(o) => !disabled && setOpen(o)}>
        <PopoverTrigger asChild>
          {/* REAS-F3b-5: en el campo, una sola línea con "…" y el texto
              completo como title; en las opciones, varias líneas. */}
          <button
            type="button"
            disabled={disabled}
            className={cn(
              triggerCls,
              "flex min-w-0 items-center justify-between text-left disabled:cursor-not-allowed disabled:opacity-60",
            )}
            title={sel || selFuera ? texto : undefined}
          >
            <span className={cn("min-w-0 flex-1 truncate", sel || selFuera ? "" : "text-muted-foreground")}>
              {texto}
            </span>
            {sel && (
              <span
                className={cn(
                  "ml-2 shrink-0 tabular-nums text-xs",
                  sel.sobregirada ? "font-medium text-destructive" : "text-muted-foreground",
                )}
              >
                {sel.sobregirada && sel.sobregiro != null ? textoSobregiro(sel.sobregiro) : textoSaldoUsd(sel.saldo)}
              </span>
            )}
            <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0 ml-2" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-[var(--radix-popover-trigger-width)] min-w-[320px]" align="start">
          <Command
            filter={(v, search) => {
              const s = search.toLowerCase().trim();
              if (!s) return 1;
              return v.toLowerCase().includes(s) ? 1 : 0;
            }}
          >
            <CommandInput placeholder="Escribe código o nombre…" />
            <CommandList>
              <CommandEmpty>Sin coincidencias.</CommandEmpty>
              {conSaldo.length > 0 && (
                <CommandGroup heading="Con saldo disponible">{conSaldo.map(item)}</CommandGroup>
              )}
              {sobregiradas.length > 0 && (
                <CommandGroup heading="Sobregiradas">{sobregiradas.map(item)}</CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {selFuera && (
        <div className="text-xs font-medium text-destructive">
          Sin línea para este socio en esta fuente: elige otra actividad o reasigna.
        </div>
      )}
    </div>
  );
}

/** Texto del campo de actividad vacío según lo que falte elegir. */
export function placeholderActividad({
  fuente,
  llevaSocio,
  socio,
  isLoading,
  isError,
  actividades,
}: {
  fuente: string | null | undefined;
  llevaSocio: boolean;
  socio: string | null | undefined;
  isLoading: boolean;
  isError?: boolean;
  actividades: ActividadConSaldo[] | null;
}): string {
  if (!fuente) return "Elige primero la fuente";
  if (llevaSocio && !socio) return "Elige primero el socio";
  if (isError) return "No se pudieron cargar las líneas";
  if (isLoading || !actividades) return "Cargando…";
  if (actividades.length === 0)
    return llevaSocio ? "Este socio no tiene líneas en esta fuente" : "Sin líneas en esta fuente";
  return "Buscar actividad (código o nombre)…";
}
