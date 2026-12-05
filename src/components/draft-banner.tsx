import { RotateCcw, X } from "lucide-react";
import { formatFechaHora } from "@/lib/fecha";

export function DraftBanner({
  savedAt,
  onRestore,
  onDiscard,
}: {
  savedAt: number | null;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  if (!savedAt) return null;
  const when = formatFechaHora(new Date(savedAt).toISOString());
  return (
    <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2.5 flex items-start gap-3">
      <RotateCcw className="h-4 w-4 text-sky-700 mt-0.5 shrink-0" />
      <div className="flex-1 text-sm text-sky-900">
        Tenemos un <strong>borrador local</strong> sin enviar guardado el {when}.
        ¿Quieres restaurarlo?
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onRestore}
          className="h-8 px-3 rounded-md bg-sky-700 text-white text-xs font-medium hover:bg-sky-800"
        >
          Restaurar
        </button>
        <button
          onClick={onDiscard}
          className="h-8 px-2 rounded-md text-sky-900 text-xs inline-flex items-center gap-1 hover:bg-sky-100"
          aria-label="Descartar"
        >
          <X className="h-3.5 w-3.5" /> Descartar
        </button>
      </div>
    </div>
  );
}