import { UMBRALES_SEMAFORO } from "@/lib/semaforo";

/** Nota 15 (prueba 8-nov): qué significa cada color del semáforo de ejecución. */
export function LeyendaSemaforo({ className = "" }: { className?: string }) {
  const { verde, amarillo } = UMBRALES_SEMAFORO;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5f5e5a] ${className}`}>
      <span className="font-medium">Semáforo de ejecución (ejecutado ÷ presupuesto vigente):</span>
      <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-semaforo-verde" /> Verde: más de {verde} %</span>
      <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-semaforo-ambar" /> Ámbar: de {amarillo} % a {verde} %</span>
      <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-semaforo-rojo" /> Rojo: menos de {amarillo} %</span>
    </div>
  );
}
