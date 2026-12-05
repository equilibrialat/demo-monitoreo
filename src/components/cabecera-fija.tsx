import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Pedido 121 (mensual) y fila 139 (informe trimestral): cabecera que se queda fija bajo la barra superior de la app.
// No se usa `position: sticky`: el <main> del layout tiene desplazamiento
// propio (overflow-auto) aunque quien se desplaza es la ventana, y con eso
// sticky ni se pega al bajar ni respeta su lugar al cargar (tapaba el aviso de
// reporte observado). Aquí la cabecera ocupa su sitio normal en el flujo y solo
// pasa a `fixed` cuando ese sitio sube por encima de la barra superior; un
// hueco del mismo alto evita que el contenido salte.
const ALTO_BARRA_APP = 56; // h-14 de la barra superior en los tres layouts
export function CabeceraFija({
  children,
  huecoClassName = "-mx-6",
  className = "flex flex-wrap items-end justify-between gap-3 px-6 py-3",
  margenFijo = 0,
}: {
  children: ReactNode;
  /** Clases del hueco que guarda el sitio (por defecto sangra el p-6 del mensual). */
  huecoClassName?: string;
  /** Clases de la barra (disposición y relleno). */
  className?: string;
  /** Aire lateral, en px, que se agrega solo mientras está fija (para pantallas
   *  cuyo contenedor no trae relleno propio). */
  margenFijo?: number;
}) {
  const huecoRef = useRef<HTMLDivElement>(null);
  const barraRef = useRef<HTMLDivElement>(null);
  const [fija, setFija] = useState<{ left: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const hueco = huecoRef.current;
    const barra = barraRef.current;
    if (!hueco || !barra) return;
    let raf = 0;
    const medir = () => {
      raf = 0;
      const r = hueco.getBoundingClientRect();
      const alto = barra.offsetHeight;
      // Límite inferior: el final del reporte (en la bandeja del revisor hay
      // más contenido debajo y la cabecera no debe seguir sobre él).
      const fin = hueco.parentElement?.getBoundingClientRect().bottom ?? Infinity;
      const pegar = r.width > 0 && r.top < ALTO_BARRA_APP && fin > ALTO_BARRA_APP + alto;
      setFija((prev) => {
        if (!pegar) return prev === null ? prev : null;
        const next = { left: Math.round(r.left), width: Math.round(r.width), height: alto };
        return prev && prev.left === next.left && prev.width === next.width && prev.height === next.height
          ? prev
          : next;
      });
    };
    const pedir = () => { if (!raf) raf = requestAnimationFrame(medir); };
    medir();
    // Captura: cubre el desplazamiento de la ventana y el de cualquier contenedor.
    window.addEventListener("scroll", pedir, { capture: true, passive: true });
    window.addEventListener("resize", pedir);
    const ro = new ResizeObserver(pedir);
    ro.observe(hueco);
    ro.observe(barra);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", pedir, { capture: true });
      window.removeEventListener("resize", pedir);
      ro.disconnect();
    };
  }, []);
  return (
    <div ref={huecoRef} className={huecoClassName} style={fija ? { height: fija.height } : undefined}>
      <div
        ref={barraRef}
        className={cn(className, fija && "z-20 border-b bg-background shadow-sm")}
        style={
          fija
            ? {
                position: "fixed",
                top: ALTO_BARRA_APP,
                left: fija.left - margenFijo,
                width: fija.width + 2 * margenFijo,
                paddingLeft: margenFijo || undefined,
                paddingRight: margenFijo || undefined,
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}
