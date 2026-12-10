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
      "Inicio te muestra primero lo que requiere tu atención, ordenado por gravedad. Debajo están las curvas de avance físico y financiero por resultado, de qué se compone tu presupuesto y lo ejecutado en cada trimestre.",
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
            "El informe trimestral técnico del 3.er trimestre está observado por Monitoreo. Abre la observación, corrige lo pedido y vuelve a enviarlo.",
          ruta: "/dashboard/entidad/trimestral",
        },
        {
          titulo: "Remesas",
          texto:
            "En la Modalidad Productiva la ejecución es en soles y el USD sale del tipo de cambio de cada remesa. Hay dos remesas aprobadas y una enviada.",
          ruta: "/dashboard/entidad/remesas",
        },
        tablero,
        {
          titulo: "Una reasignación en curso",
          texto:
            "Pediste mover USD 9,000 del Resultado 1 al 2 para comprar secadores. Está enviada y espera la no objeción de Monitoreo.",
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
            "Julio a diciembre están aprobados por Monitoreo. Con los tres meses del 4.º trimestre aprobados, ya puedes preparar el informe trimestral.",
          ruta: "/dashboard/entidad/mensual",
        },
        {
          titulo: "Informe trimestral con IA",
          texto:
            "Elige el 4.º trimestre y pulsa \"Propuesta de redacción IA\". La IA lee tus reportes mensuales y propone el texto de cada producto, con sus fuentes. Luego responde sus preguntas e incorpora las respuestas. Cuando termines todos los productos, arma el resumen ejecutivo. En el 3.er trimestre ves un informe ya trabajado con IA.",
          ruta: "/dashboard/entidad/trimestral",
        },
        tablero,
        {
          titulo: "Un ajuste aplicado directo",
          texto:
            "El ajuste de USD 1,500 entre recursos de operación se aplicó al enviarlo, porque los cambios dentro de una misma línea no necesitan no objeción.",
          ruta: "/dashboard/entidad/reasignaciones/historial",
        },
      ];
    case ENT_AGENCIA:
      return [
        {
          ...inicio,
          texto:
            "Este proyecto va atrasado, con menos de 15 % del aporte del Donante ejecutado. Compara en Inicio su avance físico y financiero con lo planificado.",
        },
        {
          titulo: "Un mensual observado",
          texto:
            "El reporte de setiembre está observado porque el avance físico no coincide con las listas de asistencia. Octubre todavía no se envía.",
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
            "Este proyecto va adelantado, con más de 70 % del aporte del Donante ejecutado y todos sus informes aprobados.",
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
            "La asociación pidió mover USD 7,000 al equipo técnico de campo. Está enviada y espera la no objeción de Monitoreo.",
          ruta: "/dashboard/entidad/reasignaciones/historial",
        },
      ];
    default:
      return [inicio, planificacion, tablero];
  }
}

// DEMO: la demo tiene cuatro perfiles (Socio implementador, Monitoreo,
// Administración y Donante). Los perfiles retirados no tienen recorrido.
const PASOS: Record<Exclude<PerfilUsuario, "entidad_implementadora">, Paso[]> = {
  coordinador_regional: [],
  coordinador_cadenas_valor: [],
  asesora_politicas_publicas: [],
  gestor_mecanismo_a: [],
  direccion_general: [],
  responsable_mel: [
    {
      titulo: "Panel de Monitoreo",
      texto:
        "Inicio muestra lo que requiere tu atención en todo el programa, las curvas de avance por modalidad y el cruce físico contra financiero. Filtra por modalidad, región o entidad y compara la Agencia (atrasada) con la Asociación (adelantada).",
      ruta: "/dashboard/mel",
    },
    {
      titulo: "Validar informes",
      texto:
        "Aquí validas los informes técnicos: mensual, trimestral, semestral y anual. El trimestral del 3.er trimestre del Instituto espera tu validación; ábrelo para ver el texto que propuso la IA, con sus fuentes.",
      ruta: "/dashboard/mel/informes",
    },
    {
      titulo: "Aprobación de TDR",
      texto: "Hay dos TDR esperando tu visado. Al visarlos, la entidad puede registrar el contrato.",
      ruta: "/dashboard/mel/tdr",
    },
    {
      titulo: "Reasignaciones",
      texto:
        "La Cooperativa pide mover USD 9,000 para comprar secadores y la Asociación USD 7,000 para su equipo de campo. Si das la no objeción, el presupuesto vigente cambia en sus pantallas.",
      ruta: "/dashboard/aprobacion/reasignaciones",
    },
    {
      titulo: "Ver como entidad",
      texto: "Abre cualquier entidad y recorre sus pantallas tal como las ve el socio, en lectura.",
      ruta: "/dashboard/ver-como-entidad",
    },
    {
      titulo: "Indicadores: 1. Fichas y entidades",
      texto:
        "Los indicadores siguen cuatro pasos. En el primero ves la ficha de cada uno y marcas qué entidades le reportan.",
      ruta: "/dashboard/mel/indicadores-programa/configurar",
    },
    {
      titulo: "Indicadores: 2. Contribuciones",
      texto:
        "Las entidades envían su valor con su sustento. Da la no objeción a una enviada o devuelve una con observación.",
      ruta: "/dashboard/mel/indicadores-programa/revision",
    },
    {
      titulo: "Indicadores: 3. Valor del programa",
      texto:
        "Suma lo validado del año, escribe una lectura corta y decide si el Donante lo ve. Es lo que aparece en sus metas.",
      ruta: "/dashboard/mel/indicadores-programa/consolidar",
    },
    {
      titulo: "Lo que ve el Donante",
      texto: "Aquí ves el semáforo de ejecución y escribes la narrativa por entidad que se publica en la vista del Donante.",
      ruta: "/dashboard/mel/semaforo-donante",
    },
  ],
  responsable_administracion: [
    {
      titulo: "Panel financiero",
      texto:
        "Inicio muestra el presupuesto y la ejecución del programa por fuente y por modalidad, las líneas sobregiradas y los pendientes de no objeción.",
      ruta: "/dashboard/administracion",
    },
    {
      titulo: "Informes",
      texto:
        "Aquí validas el trimestral financiero. El del 3.er trimestre de la Cooperativa y el de la Agencia esperan tu revisión.",
      ruta: "/dashboard/informes",
    },
    {
      titulo: "Desembolsos",
      texto:
        "Remesas de las dos entidades de la Modalidad Productiva; la Asociación tiene una cuarta remesa enviada.",
      ruta: "/dashboard/administracion/desembolsos",
    },
    {
      titulo: "Contratos vigentes",
      texto: "Todos los contratos de las cuatro entidades, con sus productos y montos.",
      ruta: "/dashboard/administracion/contratos-vigentes",
    },
    {
      titulo: "Bancos por entidad",
      texto: "Desde Entidades llegas a la conciliación bancaria y al auxiliar de bancos de cada socio.",
      ruta: "/dashboard/administracion/entidades",
    },
  ],
  usuario_seco: [
    {
      titulo: "Vista del Donante",
      texto:
        "Arriba ves cómo va tu aporte. Después puedes elegir una entidad para ver a qué objetivo del programa contribuye, y revisar las metas y los riesgos. Al final están las fichas por entidad. Todo es de solo lectura.",
      ruta: "/dashboard/donante",
    },
  ],
  admin: [
    {
      titulo: "Usuarios",
      texto: "La demo tiene cuatro perfiles: Socio implementador, Monitoreo, Administración y Donante.",
      ruta: "/dashboard/admin/usuarios",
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
