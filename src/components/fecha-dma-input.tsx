import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { parseFechaLocal } from "@/lib/fecha";

// Input de fecha en dd/mm/aaaa, sin depender del idioma del navegador (el
// <input type="date"> pinta mm/dd/aaaa en un navegador en inglés). Recibe y
// devuelve 'YYYY-MM-DD' (columna `date`); mientras el texto esté incompleto o
// sea inválido devuelve "". Si hay texto que no es una fecha válida y completa
// (o pasa el máximo) muestra "Fecha incompleta o inválida" y lo avisa con
// `onInvalidoChange`, para que quien lo usa bloquee el guardado. Vacío es válido.

function aDma(iso: string): string {
  const d = parseFechaLocal(iso);
  if (!d) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/** 'dd/mm/aaaa' → 'YYYY-MM-DD', o null si no es una fecha real. */
export function dmaAIso(txt: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return parseFechaLocal(iso) ? iso : null;
}

/** Enmascara lo tecleado a dd/mm/aaaa (solo dígitos, barras automáticas). */
function enmascarar(v: string): string {
  const dig = v.replace(/\D/g, "").slice(0, 8);
  if (dig.length <= 2) return dig;
  if (dig.length <= 4) return `${dig.slice(0, 2)}/${dig.slice(2)}`;
  return `${dig.slice(0, 2)}/${dig.slice(2, 4)}/${dig.slice(4)}`;
}

export function FechaDmaInput({
  value,
  onChange,
  max,
  id,
  autoFocus,
  onInvalidoChange,
}: {
  /** 'YYYY-MM-DD' o "". */
  value: string;
  onChange: (iso: string) => void;
  /** 'YYYY-MM-DD' máximo permitido (inclusive). */
  max?: string;
  id?: string;
  autoFocus?: boolean;
  /** true mientras haya texto que no sea una fecha válida y completa. */
  onInvalidoChange?: (invalido: boolean) => void;
}) {
  const [txt, setTxt] = useState(() => aDma(value));
  // Último valor emitido: si `value` cambia desde afuera (p. ej. al abrir el
  // diálogo) se refleja; si es el eco de lo tecleado, no se pisa el texto.
  const emitido = useRef(value);
  useEffect(() => {
    if (value !== emitido.current) {
      emitido.current = value;
      setTxt(aDma(value));
    }
  }, [value]);

  const [tocado, setTocado] = useState(false);
  const iso = dmaAIso(txt);
  const completo = txt.length === 10;
  const pasaMax = !!iso && !!max && iso > max;
  const invalido = txt.trim() !== "" && (!iso || pasaMax);

  // Se avisa la validez (también cuando el texto cambia desde afuera). La
  // función va por ref para no re-disparar el efecto en cada render.
  const avisar = useRef(onInvalidoChange);
  avisar.current = onInvalidoChange;
  useEffect(() => {
    avisar.current?.(invalido);
  }, [invalido]);

  return (
    <div>
      <Input
        id={id}
        autoFocus={autoFocus}
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        value={txt}
        onBlur={() => setTocado(true)}
        onChange={(e) => {
          const t = enmascarar(e.target.value);
          setTxt(t);
          const v = dmaAIso(t);
          const salida = v && !(max && v > max) ? v : "";
          emitido.current = salida;
          onChange(salida);
        }}
      />
      {/* Mientras se escribe no se marca: solo al salir del campo o con los 10
          caracteres ya escritos. El bloqueo del guardado sí es inmediato. */}
      {invalido && !pasaMax && (tocado || completo) && (
        <p className="text-xs text-destructive mt-1">Fecha incompleta o inválida</p>
      )}
      {pasaMax && (
        <p className="text-xs text-destructive mt-1">
          La fecha no puede ser posterior a {aDma(max!)}.
        </p>
      )}
    </div>
  );
}
