// Módulo compartido de "Productos de conocimiento" (GC-MENSUAL / MEC-B-09).
// Constantes de catálogo (decisión cerrada: no tablas catálogo), tipos, helpers
// puros de validación/payload y el cuerpo del formulario de 9 campos, reusado
// por el mensual (captura por actividad) y el trimestral (alta de omitidos).
import type { Dispatch, SetStateAction } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { HelpCircle } from "lucide-react";

export const PC_CLASIFICACIONES: { value: string; ayuda: string }[] = [
  {
    value: "Sistematización y aprendizaje",
    ayuda:
      "Documentar experiencias, resultados, lecciones aprendidas, innovaciones, buenas prácticas o modelos. Ej.: sistematizaciones, casos de éxito, buenas prácticas, lecciones aprendidas, sistematización de pilotos.",
  },
  {
    value: "Herramienta o documento técnico",
    ayuda:
      "Transferir conocimiento o facilitar su aplicación. Ej.: manuales, guías, protocolos, metodologías, modelos, normas, planes, material educativo, herramientas digitales, módulos de capacitación.",
  },
  {
    value: "Evidencia e insumos técnicos",
    ayuda:
      "Sustentar diseño, implementación, seguimiento o evaluación; base para decisiones. Ej.: diagnósticos, estudios, investigaciones, líneas de base, evaluaciones, informes técnicos, análisis especializados.",
  },
];
export const PC_ESTADOS = ["En elaboración", "Finalizado", "Publicado", "Otros"] as const;
export const PC_CONTRIBUCIONES = [
  "Productividad", "Competitividad", "Desarrollo productivo", "Innovación",
  "Ciencia, tecnología e innovación (CTI)", "Asociatividad", "Acceso a mercados",
  "Gobernanza", "Sostenibilidad ambiental", "Digitalización", "Inclusión económica",
  "Política pública", "Fortalecimiento de capacidades", "Otros",
] as const;
export const PC_CANALES = [
  "Página web institucional", "Página web del programa", "Repositorio institucional",
  "Evento o seminario", "Publicación impresa", "Redes sociales", "Otro",
] as const;

// Columnas que ambos consumen de la tabla producto_conocimiento.
export const PC_SELECT_COLS =
  "id, actividad_id, nombre, clasificacion, estado, contribucion_principal, fecha_culminacion, url, publicable, canal_publicacion, observaciones, resumen_breve, periodo_registro, autoria, publico_destinatario";

export type ProductoConocimiento = {
  id: string;
  actividad_id: string;
  nombre: string;
  clasificacion: string | null;
  estado: string | null;
  contribucion_principal: string | null;
  fecha_culminacion: string | null;
  url: string | null;
  publicable: boolean | null;
  canal_publicacion: string | null;
  observaciones: string | null;
  resumen_breve: string | null;
  periodo_registro: string | null;
  autoria: string | null;
  publico_destinatario: string | null;
};
export type PCForm = {
  id: string | null;
  nombre: string;
  clasificacion: string;
  estado: string;
  contribucion_principal: string;
  fecha_culminacion: string;
  url: string;
  publicable: "si" | "no" | "";
  canal_publicacion: string;
  observaciones: string;
  resumen_breve: string;
  autoria: string;
  publico_destinatario: string;
};

// Tope del "Resumen breve" (formato de Monitoreo, 24-oct). Igual al CHECK de la BD.
export const PC_RESUMEN_BREVE_MAX = 300;
export const EMPTY_PC_FORM: PCForm = {
  id: null, nombre: "", clasificacion: "", estado: "", contribucion_principal: "",
  fecha_culminacion: "", url: "", publicable: "", canal_publicacion: "", observaciones: "", resumen_breve: "",
  autoria: "", publico_destinatario: "",
};

// A18 / R6: el enlace es obligatorio solo con estado "Finalizado" o "Publicado".
// Se compara igual que el CHECK chk_pc_enlace_si_finalizado de la BD:
// lower(btrim(estado)) contra estos valores normalizados.
export const PC_ESTADOS_EXIGEN_ENLACE: readonly string[] = ["finalizado", "publicado"];
export function pcEnlaceObligatorio(estado: string | null | undefined): boolean {
  return PC_ESTADOS_EXIGEN_ENLACE.includes((estado ?? "").trim().toLowerCase());
}

// Mensaje de UI cuando la BD rechaza el guardado por chk_pc_enlace_si_finalizado
// (SQLSTATE 23514). Devuelve null si el error es de otro tipo.
export const PC_MSG_ENLACE_FINALIZADO =
  "Para marcar el producto como Finalizado o Publicado, agrega el enlace al documento.";
export function pcErrorEnlaceFinalizado(e: unknown): string | null {
  return (e as { code?: string } | null)?.code === "23514" ? PC_MSG_ENLACE_FINALIZADO : null;
}

// Leyenda de lectura (pantalla y Word) para productos sin enlace.
export const PC_ENLACE_PENDIENTE = "Enlace pendiente";

// Celda de lectura del enlace (mensual y trimestral): link si existe; con url
// nula o en blanco, "Enlace pendiente" en gris (nunca un <a> vacío).
export function PCEnlaceCell({ url }: { url: string | null }) {
  const u = url?.trim();
  if (!u) return <span className="text-muted-foreground">{PC_ENLACE_PENDIENTE}</span>;
  return (
    <a href={u} target="_blank" rel="noopener noreferrer" className="text-primary underline break-all">
      Ver enlace
    </a>
  );
}

// Registro persistido → estado del formulario (modo edición).
export function productoToForm(p: ProductoConocimiento): PCForm {
  return {
    id: p.id,
    nombre: p.nombre ?? "",
    clasificacion: p.clasificacion ?? "",
    estado: p.estado ?? "",
    contribucion_principal: p.contribucion_principal ?? "",
    fecha_culminacion: p.fecha_culminacion ?? "",
    url: p.url ?? "",
    publicable: p.publicable === true ? "si" : p.publicable === false ? "no" : "",
    canal_publicacion: p.canal_publicacion ?? "",
    observaciones: p.observaciones ?? "",
    resumen_breve: p.resumen_breve ?? "",
    autoria: p.autoria ?? "",
    publico_destinatario: p.publico_destinatario ?? "",
  };
}

// Validación de UI (mismos mensajes en mensual y trimestral). Devuelve el mensaje
// de error o null si es válido.
export function validatePCForm(form: PCForm): string | null {
  if (!form.clasificacion) return "Selecciona la clasificación del producto";
  if (!form.nombre.trim()) return "Ingresa el nombre del producto";
  // Fila 183: resumen breve, público destinatario y autoría son obligatorios en
  // todo guardado (alta o edición); los registros anteriores no se tocan.
  if (!form.resumen_breve.trim()) return "Ingresa el resumen breve";
  if (form.resumen_breve.trim().length > PC_RESUMEN_BREVE_MAX) {
    return `El resumen breve admite hasta ${PC_RESUMEN_BREVE_MAX} caracteres`;
  }
  if (!form.contribucion_principal) return "Selecciona la contribución principal";
  if (!form.publico_destinatario.trim()) return "Ingresa el público destinatario";
  if (!form.autoria.trim()) return "Ingresa la autoría/coautoría";
  if (!form.estado) return "Selecciona el estado del producto";
  if (pcEnlaceObligatorio(form.estado) && !form.url.trim()) return PC_MSG_ENLACE_FINALIZADO;
  if (form.estado !== "En elaboración" && !form.fecha_culminacion) {
    return "La fecha de culminación es obligatoria cuando el estado no es 'En elaboración'";
  }
  return null;
}

// Campos del producto normalizados para INSERT/UPDATE (sin actividad_id,
// periodo_registro, updated_at ni is_demo — los agrega cada pantalla).
export function pcFormToBase(form: PCForm) {
  const publicable = form.publicable === "si" ? true : form.publicable === "no" ? false : null;
  const canal = publicable === true ? (form.canal_publicacion || null) : null;
  return {
    nombre: form.nombre.trim(),
    clasificacion: form.clasificacion,
    estado: form.estado,
    contribucion_principal: form.contribucion_principal,
    fecha_culminacion: form.fecha_culminacion || null,
    // Vacío o en blanco → null (nunca ""); la BD exige enlace solo al finalizar.
    url: form.url.trim() || null,
    publicable,
    canal_publicacion: canal,
    observaciones: form.observaciones.trim() || null,
    resumen_breve: form.resumen_breve.trim() || null,
    autoria: form.autoria.trim() || null,
    publico_destinatario: form.publico_destinatario.trim() || null,
  };
}

// Cuerpo del formulario (sin el dialog ni los botones, que pone
// cada pantalla). El autocomplete de nombre lo alimenta el caller.
export function ProductoConocimientoFormFields({
  form, setForm, sugerencias, showSug, setShowSug, onPickSugerencia,
}: {
  form: PCForm;
  setForm: Dispatch<SetStateAction<PCForm>>;
  sugerencias: ProductoConocimiento[];
  showSug: boolean;
  setShowSug: (v: boolean) => void;
  onPickSugerencia: (p: ProductoConocimiento) => void;
}) {
  const ayudaClasif = PC_CLASIFICACIONES.find((c) => c.value === form.clasificacion)?.ayuda;
  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-3">
        {/* 1. Clasificación */}
        <div>
          <label className="text-xs font-medium flex items-center gap-1">
            Clasificación del producto <span className="text-red-600">*</span>
            <Tooltip>
              <TooltipTrigger asChild><HelpCircle className="h-3 w-3 opacity-60" /></TooltipTrigger>
              <TooltipContent className="max-w-sm space-y-1">
                {PC_CLASIFICACIONES.map((c) => (
                  <p key={c.value}><strong>{c.value}:</strong> {c.ayuda}</p>
                ))}
              </TooltipContent>
            </Tooltip>
          </label>
          <Select value={form.clasificacion} onValueChange={(v) => setForm((f) => ({ ...f, clasificacion: v }))}>
            <SelectTrigger><SelectValue placeholder="Selecciona una clasificación" /></SelectTrigger>
            <SelectContent>
              {PC_CLASIFICACIONES.map((c) => <SelectItem key={c.value} value={c.value}>{c.value}</SelectItem>)}
            </SelectContent>
          </Select>
          {ayudaClasif && <p className="mt-1 text-[11px] italic text-muted-foreground">{ayudaClasif}</p>}
        </div>

        {/* 2. Nombre con autocomplete */}
        <div className="relative">
          <label className="text-xs font-medium">Nombre del producto <span className="text-red-600">*</span></label>
          <Input
            value={form.nombre}
            placeholder="Nombre del producto"
            onChange={(e) => { setForm((f) => ({ ...f, nombre: e.target.value })); setShowSug(true); }}
            onFocus={() => setShowSug(true)}
          />
          {showSug && sugerencias.length > 0 && (
            <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-md">
              {sugerencias.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="block w-full px-2 py-1.5 text-left text-xs hover:bg-muted"
                  onClick={() => onPickSugerencia(p)}
                >
                  {p.nombre?.trim() ? p.nombre : "(sin nombre, complétalo)"}
                  <span className="text-muted-foreground"> · {p.estado ?? "—"}</span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-1 text-[11px] text-muted-foreground">
            Si el nombre coincide con un producto ya registrado de esta actividad, se actualiza en lugar de duplicar.
          </p>
        </div>

        {/* Resumen breve (obligatorio, máx. 300) */}
        <div>
          <label className="text-xs font-medium">Resumen breve <span className="text-red-600">*</span></label>
          <Textarea
            rows={3}
            maxLength={PC_RESUMEN_BREVE_MAX}
            value={form.resumen_breve}
            placeholder="De qué trata el producto, en pocas líneas"
            onChange={(e) => setForm((f) => ({ ...f, resumen_breve: e.target.value }))}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {form.resumen_breve.length} de {PC_RESUMEN_BREVE_MAX} caracteres
          </p>
        </div>

        {/* 4. Contribución principal */}
        <div>
          <label className="text-xs font-medium">Contribución principal <span className="text-red-600">*</span></label>
          <Select value={form.contribucion_principal} onValueChange={(v) => setForm((f) => ({ ...f, contribucion_principal: v }))}>
            <SelectTrigger><SelectValue placeholder="Selecciona la contribución" /></SelectTrigger>
            <SelectContent>
              {PC_CONTRIBUCIONES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* Público destinatario */}
        <div>
          <label className="text-xs font-medium">Público destinatario <span className="text-red-600">*</span></label>
          <Input value={form.publico_destinatario}
            onChange={(e) => setForm((f) => ({ ...f, publico_destinatario: e.target.value }))} />
        </div>

        {/* Autoría/Coautoría */}
        <div>
          <label className="text-xs font-medium">Autoría/Coautoría <span className="text-red-600">*</span></label>
          <Input value={form.autoria}
            onChange={(e) => setForm((f) => ({ ...f, autoria: e.target.value }))} />
        </div>

        {/* 3. Estado */}
        <div>
          <label className="text-xs font-medium">Estado del producto <span className="text-red-600">*</span></label>
          <Select value={form.estado} onValueChange={(v) => setForm((f) => ({ ...f, estado: v }))}>
            <SelectTrigger><SelectValue placeholder="Selecciona el estado" /></SelectTrigger>
            <SelectContent>
              {PC_ESTADOS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* 5. Fecha de culminación */}
        <div>
          <label className="text-xs font-medium">
            Fecha de culminación {form.estado && form.estado !== "En elaboración" && <span className="text-red-600">*</span>}
          </label>
          <Input type="date" value={form.fecha_culminacion}
            onChange={(e) => setForm((f) => ({ ...f, fecha_culminacion: e.target.value }))} />
          {form.estado === "En elaboración" && (
            <p className="mt-1 text-[11px] text-muted-foreground">Opcional mientras el estado sea "En elaboración".</p>
          )}
        </div>

        {/* 6. Enlace */}
        <div>
          <label className="text-xs font-medium">
            {pcEnlaceObligatorio(form.estado)
              ? <>Enlace de acceso al producto <span className="text-red-600">*</span></>
              : "Enlace (obligatorio al finalizar o publicar)"}
          </label>
          <Input value={form.url} placeholder="https://…"
            onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Enlace permanente en Google Drive, OneDrive, SharePoint, Dropbox o repositorio institucional. Debe permitir ver y descargar. No uses enlaces temporales ni de transferencia (por ejemplo, WeTransfer).
          </p>
        </div>

        {/* 7. ¿Se prevé su publicación? */}
        <div>
          <label className="text-xs font-medium">¿Se prevé su publicación?</label>
          <Select
            value={form.publicable}
            onValueChange={(v) => setForm((f) => ({
              ...f,
              publicable: v as PCForm["publicable"],
              canal_publicacion: v === "si" ? f.canal_publicacion : "",
            }))}
          >
            <SelectTrigger><SelectValue placeholder="Sin responder" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="si">Sí</SelectItem>
              <SelectItem value="no">No</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* 8. Canal de publicación (solo si publicable = Sí) */}
        {form.publicable === "si" && (
          <div>
            <label className="text-xs font-medium">Canal de publicación</label>
            <Select value={form.canal_publicacion} onValueChange={(v) => setForm((f) => ({ ...f, canal_publicacion: v }))}>
              <SelectTrigger><SelectValue placeholder="Selecciona el canal" /></SelectTrigger>
              <SelectContent>
                {PC_CANALES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* 9. Observaciones */}
        <div>
          <label className="text-xs font-medium">Observaciones (opcional)</label>
          <Textarea rows={3} value={form.observaciones}
            onChange={(e) => setForm((f) => ({ ...f, observaciones: e.target.value }))} />
        </div>
      </div>
    </TooltipProvider>
  );
}
