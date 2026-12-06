// DEMO · Recorrido guiado por perfil (versión 2 de la demo).
// Panel flotante, sin librerías nuevas: pasos por perfil con "Ir a la pantalla",
// Anterior/Siguiente y cerrar. Se abre solo la primera vez por usuario; después
// queda el botón "Recorrido guiado" para volver a abrirlo. El progreso se guarda
// en localStorage (envuelto en try/catch: si no está disponible, solo no recuerda).
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Compass, X, ArrowLeft, ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import type { PerfilUsuario } from "@/lib/perfiles";

type Paso = { titulo: string; texto: string; ruta?: string };

// Ids fijos de las 4 entidades ficticias (scripts supabase/datos/1x y 2x)
const ENT_INSTITUTO = "c5a8a359-4efd-4104-95dc-ceaabdd6eda1";
const ENT_COOPERATIVA = "a8f85d3f-5259-4cbb-ba59-46f803eb036e";
const ENT_AGENCIA = "cccccccc-2026-4c00-8000-00000000000c";
const ENT_ASOCIACION = "dddddddd-2026-4d00-8000-00000000000d";

function pasosEntidad(entidadId: string | null): Paso[] {
  const inicio: Paso = {
    titulo: "Tu proyecto de un vistazo",
    texto:
      "Inicio resume el avance físico y financiero de tu proyecto. El avance acumulado es lo ejecutado más lo comprometido; el saldo es el presupuesto vigente menos ese avance.",
    ruta: "/dashboard/entidad",
  };
  const planificacion: Paso = {
    titulo: "Planificación",
    texto:
      "Aquí está el presupuesto por actividad y por recurso, en las tres fuentes: aporte del Donante, contrapartida monetaria y no monetaria.",
    ruta: "/dashboard/entidad/planificacion",
  };
  const tablero: Paso = {
    titulo: "Tablero de productos",
    texto:
      "Cada producto de tus contratos aparece según su estado: vencido, por vencer, en revisión, en plazo o pagado. El estado se calcula contra la fecha de hoy.",
    ruta: "/dashboard/entidad/kanban",
  };
  switch (entidadId) {
    case ENT_COOPERATIVA:
      return [
        inicio,
        {
          titulo: "Un informe observado",
          texto:
            "El informe trimestral técnico del 3.er trimestre está observado por el coordinador regional. Abre la observación, corrige lo pedido y vuelve a enviarlo.",
          ruta: "/dashboard/entidad/trimestral",
        },
        {
          titulo: "Remesas",
          texto:
            "En Mec B la ejecución es en soles y el USD sale del tipo de cambio de cada remesa. Hay dos remesas aprobadas y una enviada.",
          ruta: "/dashboard/entidad/remesas",
        },
        tablero,
        {
          titulo: "Una reasignación en curso",
          texto:
            "Pediste mover USD 9,000 del Resultado 1 al 2 para comprar secadores. El coordinador regional ya la visó; falta la no objeción del coordinador de cadenas.",
          ruta: "/dashboard/entidad/reasignaciones/historial",
        },
      ];
    case ENT_INSTITUTO:
      return [
        inicio,
        planificacion,
        {
          titulo: "Reporte mensual",
          texto:
            "Julio a setiembre están aprobados; octubre está enviado y espera la revisión de la cadena de visado.",
          ruta: "/dashboard/entidad/mensual",
        },
        tablero,
        {
          titulo: "Un ajuste aplicado directo",
          texto:
            "El ajuste de USD 1,500 entre recursos de operación se aplicó al enviarlo: los cambios dentro de una misma línea no necesitan cadena de visado.",
          ruta: "/dashboard/entidad/reasignaciones/historial",
        },
      ];
    case ENT_AGENCIA:
      return [
        {
          ...inicio,
          texto:
            "Este proyecto va atrasado: menos de 15 % del aporte del Donante ejecutado. Compara en Inicio su avance físico y financiero con lo planificado.",
        },
        {
          titulo: "Un mensual observado",
          texto:
            "El reporte de setiembre está observado: el avance físico no coincide con las listas de asistencia. Octubre todavía no se envía.",
          ruta: "/dashboard/entidad/mensual",
        },
        {
          titulo: "Un producto vencido",
          texto:
            "El primer producto del estudio de mercados venció el 15 de octubre sin presentarse. Así se ve un atraso en el tablero.",
          ruta: "/dashboard/entidad/kanban",
        },
        planificacion,
      ];
    case ENT_ASOCIACION:
      return [
        {
          ...inicio,
          texto:
            "Este proyecto va adelantado: más de 70 % del aporte del Donante ejecutado y todos sus informes aprobados.",
        },
        {
          titulo: "Remesas",
          texto: "Tres remesas aprobadas y la cuarta enviada, cada una con su tipo de cambio.",
          ruta: "/dashboard/entidad/remesas",
        },
        tablero,
        {
          titulo: "Pedir una reasignación",
          texto:
            "La asociación pidió mover USD 7,000 al equipo técnico de campo. Está enviada y espera el visado del coordinador regional.",
          ruta: "/dashboard/entidad/reasignaciones/historial",
        },
      ];
    default:
      return [inicio, planificacion, tablero];
  }
}

const PASOS: Record<Exclude<PerfilUsuario, "entidad_implementadora">, Paso[]> = {
  coordinador_regional: [
    {
      titulo: "Tu bandeja",
      texto: "Inicio muestra lo que espera tu revisión en las entidades de Mec B que acompañas.",
      ruta: "/dashboard/coordinador-regional",
    },
    {
      titulo: "Validar el mensual",
      texto:
        "Revisa los reportes mensuales. Puedes visarlos o dejar una observación para que la entidad corrija.",
      ruta: "/dashboard/coordinador-regional/mensual",
    },
    {
      titulo: "Aprobación de TDR",
      texto: "Hay dos TDR esperando tu visado, uno de cada asociación de Mec B.",
      ruta: "/dashboard/coordinador-regional/tdr",
    },
    {
      titulo: "Reasignaciones",
      texto:
        "La Asociación de Caficultores pide mover USD 7,000 entre resultados. Eres el primer paso de la cadena.",
      ruta: "/dashboard/coordinador-regional/reasignaciones",
    },
  ],
  coordinador_cadenas_valor: [
    {
      titulo: "Las cadenas de valor",
      texto: "Inicio resume el avance de las entidades de Mec B. Compara una adelantada con otra a ritmo normal.",
      ruta: "/dashboard/coordinador-cadenas",
    },
    {
      titulo: "Tu no objeción",
      texto:
        "La Cooperativa pide mover USD 9,000 para comprar secadores. El coordinador regional ya la visó; si das la no objeción, el presupuesto vigente cambia en sus pantallas.",
      ruta: "/dashboard/coordinador-cadenas/reasignaciones",
    },
    {
      titulo: "Avance de ejecución",
      texto: "Ejecución por entidad, resultado y fuente.",
      ruta: "/dashboard/coordinador-cadenas/avance",
    },
    {
      titulo: "Coherencia",
      texto: "Señales de datos que no cuadran entre lo planificado, lo reportado y lo ejecutado.",
      ruta: "/dashboard/coordinador-cadenas/coherencia",
    },
  ],
  asesora_politicas_publicas: [
    {
      titulo: "Las iniciativas de Mec A",
      texto: "Inicio y la lista de iniciativas comparan al Instituto, que va a ritmo normal, con la Agencia, que va atrasada.",
      ruta: "/dashboard/asesora/iniciativas",
    },
    {
      titulo: "Reporte mensual",
      texto: "El mensual de setiembre de la Agencia está observado; el de octubre del Instituto espera tu revisión.",
      ruta: "/dashboard/asesora/mensual",
    },
    {
      titulo: "Informes",
      texto: "Estado de todos los informes de las entidades que acompañas, en una sola vista.",
      ruta: "/dashboard/informes",
    },
  ],
  gestor_mecanismo_a: [
    {
      titulo: "Planificación de Mec A",
      texto: "Presupuesto y metas de las iniciativas de entidades públicas.",
      ruta: "/dashboard/gestor/planificacion",
    },
    {
      titulo: "Semestral",
      texto: "Plan contra ejecución por semestre, a partir de las metas trimestrales.",
      ruta: "/dashboard/gestor/semestral",
    },
  ],
  responsable_mel: [
    {
      titulo: "Panel MEL",
      texto: "Inicio reúne el avance de las cuatro entidades. Busca la diferencia entre la más atrasada y la más adelantada.",
      ruta: "/dashboard/mel",
    },
    {
      titulo: "Informes",
      texto: "Todos los informes de todas las entidades con su estado: aprobado, en revisión, observado o enviado.",
      ruta: "/dashboard/mel/informes",
    },
    {
      titulo: "Revisión de indicadores",
      texto:
        "Las contribuciones a los indicadores de programa están en todos los estados. Revisa una enviada y una observada.",
      ruta: "/dashboard/mel/indicadores-programa/revision",
    },
    {
      titulo: "Tablero de Indicadores",
      texto: "Avance consolidado de los indicadores del programa contra sus metas.",
      ruta: "/dashboard/indicadores",
    },
  ],
  responsable_administracion: [
    {
      titulo: "Validación trimestral",
      texto:
        "El financiero del 3.er trimestre de la Cooperativa y el de la Agencia esperan tu revisión.",
      ruta: "/dashboard/administracion/trimestral",
    },
    {
      titulo: "Desembolsos Mec B",
      texto: "Remesas de las dos entidades de Mec B; la Asociación tiene una cuarta remesa enviada.",
      ruta: "/dashboard/administracion/desembolsos",
    },
    {
      titulo: "Contratos vigentes",
      texto: "Todos los contratos de las cuatro entidades, con sus productos y montos.",
      ruta: "/dashboard/administracion/contratos-vigentes",
    },
  ],
  direccion_general: [
    {
      titulo: "Panel de dirección",
      texto: "Vista consolidada del programa: avance físico y financiero de las cuatro entidades.",
      ruta: "/dashboard/direccion",
    },
    {
      titulo: "Entidades",
      texto: "Compara entidades: una atrasada (Agencia), dos a ritmo normal y una adelantada (Asociación).",
      ruta: "/dashboard/direccion/entidades",
    },
    {
      titulo: "Informes",
      texto: "Estado de todos los informes de las entidades.",
      ruta: "/dashboard/informes",
    },
  ],
  usuario_seco: [
    {
      titulo: "Vista del Donante",
      texto:
        "Vista de solo lectura: avance del programa, informes aprobados y alertas. No puedes cambiar nada desde aquí.",
      ruta: "/dashboard/seco",
    },
  ],
  admin: [
    {
      titulo: "Usuarios",
      texto: "Cada perfil de la demo tiene su usuario @demo-monitoreo.test.",
      ruta: "/dashboard/admin/usuarios",
    },
    {
      titulo: "Uso de la plataforma",
      texto: "Quién entró y qué días.",
      ruta: "/dashboard/admin/uso",
    },
  ],
};

type Estado = { paso: number; abierto: boolean };

function leer(key: string): Estado | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Estado) : null;
  } catch {
    return null;
  }
}
function guardar(key: string, e: Estado) {
  try {
    window.localStorage.setItem(key, JSON.stringify(e));
  } catch {
    /* sin almacenamiento: el recorrido funciona igual, solo no recuerda */
  }
}

export function DemoRecorrido() {
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });

  const pasos = useMemo<Paso[]>(() => {
    if (!usuario) return [];
    if (usuario.perfil === "entidad_implementadora") return pasosEntidad(usuario.entidad_id);
    return PASOS[usuario.perfil] ?? [];
  }, [usuario]);

  const key = usuario ? `demo-recorrido:${usuario.id}` : "";
  const [estado, setEstado] = useState<Estado>({ paso: 0, abierto: false });

  useEffect(() => {
    if (!key) return;
    // primera vez con este usuario: se abre solo
    setEstado(leer(key) ?? { paso: 0, abierto: true });
  }, [key]);

  const actualizar = (e: Estado) => {
    setEstado(e);
    if (key) guardar(key, e);
  };

  if (!usuario || pasos.length === 0) return null;

  const i = Math.min(estado.paso, pasos.length - 1);
  const paso = pasos[i];
  const ultimo = i === pasos.length - 1;
  const enLaPantalla = paso.ruta ? pathname.replace(/\/$/, "") === paso.ruta : true;

  const irA = (ruta?: string) => {
    if (ruta) navigate({ to: ruta as never });
  };

  if (!estado.abierto) {
    return (
      <button
        type="button"
        onClick={() => actualizar({ paso: i, abierto: true })}
        className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-lg transition-colors hover:bg-accent"
      >
        <Compass className="h-4 w-4 text-primary" />
        Recorrido guiado
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Recorrido guiado"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-lg border border-border bg-card p-4 text-card-foreground shadow-xl"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Compass className="h-4 w-4 text-primary" />
          Recorrido guiado · paso {i + 1} de {pasos.length}
        </div>
        <button
          type="button"
          onClick={() => actualizar({ paso: i, abierto: false })}
          className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Cerrar el recorrido"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <h3 className="text-base font-semibold text-foreground">{paso.titulo}</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{paso.texto}</p>

      {paso.ruta && !enLaPantalla && (
        <button
          type="button"
          onClick={() => irA(paso.ruta)}
          className="mt-3 inline-flex w-full items-center justify-center rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Ir a esta pantalla
        </button>
      )}

      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          disabled={i === 0}
          onClick={() => {
            actualizar({ paso: i - 1, abierto: true });
            irA(pasos[i - 1].ruta);
          }}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Anterior
        </button>
        <div className="flex gap-1" aria-hidden="true">
          {pasos.map((_, n) => (
            <span key={n} className={`h-1.5 w-1.5 rounded-full ${n === i ? "bg-primary" : "bg-border"}`} />
          ))}
        </div>
        {ultimo ? (
          <button
            type="button"
            onClick={() => actualizar({ paso: 0, abierto: false })}
            className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
          >
            Terminar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              actualizar({ paso: i + 1, abierto: true });
              irA(pasos[i + 1].ruta);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
          >
            Siguiente
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
