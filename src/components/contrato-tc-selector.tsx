import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  etiquetaOpcionRemesa,
  tcManualValido,
  VALOR_TC_MANUAL,
  type RemesaConSaldo,
  type SeleccionTc,
  type TcRemesaEnUso,
} from "@/lib/contrato-tc";

// Selector del TC de referencia de un contrato Mec B en soles. Lo comparten el
// formulario de registro/edición y el diálogo "Cambiar TC" del detalle.
//
// Opciones: las remesas de la entidad con saldo (v_saldo_remesa) y, al final,
// "Otro tipo de cambio" (TC manual con nota obligatoria). La remesa en uso
// (fn_tc_remesa_en_uso) lleva la marca "(en uso)"; si es la de respaldo (sin
// saldo) se agrega igual a la lista para que se pueda elegir.

export function opcionesRemesa(
  remesas: RemesaConSaldo[],
  enUso: TcRemesaEnUso | null | undefined,
): RemesaConSaldo[] {
  if (!enUso || remesas.some((r) => r.desembolso_id === enUso.desembolso_id)) return remesas;
  return [
    ...remesas,
    {
      desembolso_id: enUso.desembolso_id,
      num_remesa: enUso.num_remesa,
      fecha: null,
      tc_remesa: enUso.tc,
      saldo_usd: enUso.saldo_usd,
    },
  ];
}

export function ContratoTcSelector({
  remesas,
  enUso,
  value,
  onChange,
  cargando,
  idPrefix = "tc",
}: {
  remesas: RemesaConSaldo[];
  enUso: TcRemesaEnUso | null | undefined;
  value: SeleccionTc;
  onChange: (v: SeleccionTc) => void;
  cargando?: boolean;
  idPrefix?: string;
}) {
  const opciones = opcionesRemesa(remesas, enUso);
  const valorSelect =
    value.modo === "remesa" ? value.remesaId : value.modo === "manual" ? VALOR_TC_MANUAL : "";

  return (
    <div className="space-y-2">
      <Select
        value={valorSelect}
        onValueChange={(v) => {
          if (v === VALOR_TC_MANUAL) {
            onChange(
              value.modo === "manual" ? value : { modo: "manual", tc: "", nota: "" },
            );
          } else {
            onChange({ modo: "remesa", remesaId: v });
          }
        }}
      >
        <SelectTrigger id={`${idPrefix}-select`}>
          <SelectValue
            placeholder={
              cargando
                ? "Cargando remesas…"
                : opciones.length === 0
                  ? "Sin remesas con saldo: indica otro tipo de cambio"
                  : "Selecciona"
            }
          />
        </SelectTrigger>
        <SelectContent>
          {opciones.map((r) => (
            <SelectItem key={r.desembolso_id} value={r.desembolso_id}>
              {etiquetaOpcionRemesa(r, enUso?.desembolso_id === r.desembolso_id)}
            </SelectItem>
          ))}
          <SelectItem value={VALOR_TC_MANUAL}>Otro tipo de cambio</SelectItem>
        </SelectContent>
      </Select>

      {value.modo === "manual" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor={`${idPrefix}-manual`}
              className="text-xs font-medium text-muted-foreground mb-1 block"
            >
              Tipo de cambio<span className="text-destructive"> *</span>
            </label>
            <Input
              id={`${idPrefix}-manual`}
              type="text"
              inputMode="decimal"
              placeholder="3.4000"
              value={value.tc}
              onChange={(e) => {
                // Solo dígitos y un punto, hasta 4 decimales.
                const limpio = e.target.value.replace(/,/g, ".").replace(/[^\d.]/g, "");
                const [ent, ...resto] = limpio.split(".");
                const dec = resto.join("").slice(0, 4);
                onChange({ ...value, tc: resto.length > 0 ? `${ent}.${dec}` : ent });
              }}
            />
            {value.tc.trim() !== "" && !tcManualValido(value.tc) && (
              <p className="text-xs text-destructive mt-1">
                El tipo de cambio debe ser mayor que 0 (hasta 4 decimales).
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-nota`}
              className="text-xs font-medium text-muted-foreground mb-1 block"
            >
              ¿De dónde sale este TC?<span className="text-destructive"> *</span>
            </label>
            <Input
              id={`${idPrefix}-nota`}
              value={value.nota}
              onChange={(e) => onChange({ ...value, nota: e.target.value })}
              placeholder="Ej. TC pactado en el contrato"
            />
            {value.nota.trim() === "" && (
              <p className="text-xs text-muted-foreground mt-1">La nota es obligatoria.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
