// DEMO: capa de anonimización del texto visible.
// Cambia en pantalla y en las descargas los nombres que delatarían de dónde viene
// la plataforma: "SECO" → "Donante", los mecanismos → modalidades, los roles que
// la demo ya no tiene → "Monitoreo", y la marca del programa. Solo toca texto
// visible (nodos de texto y algunos atributos de ayuda). No toca valores internos:
// el valor de las opciones de listas, los datos de la base y las comparaciones del
// código siguen igual, así la app funciona como antes.
const B = "(?<![A-Za-zÁÉÍÓÚáéíóúÑñ_])"; // inicio de palabra
const E = "(?![A-Za-zÁÉÍÓÚáéíóúÑñ_])"; // fin de palabra
const r = (src: string, flags = "g") => new RegExp(src, flags);

const REGLAS: [RegExp, string][] = [
  // Marca y programa
  [r(`${B}(?:SeCompetitivo|SECOMPETITIVO|Secompetitivo)${E}`), "el programa"],
  [r(`(?:el )?equipo (?:de )?HELVETAS`, "gi"), "equipo del programa"],
  [r(`${B}(?:HELVETAS|Helvetas)${E}`), "equipo del programa"],
  // Mecanismos → modalidades
  // Concordancia: "mecanismo" es masculino y "modalidad" femenino
  [r(`${B}Todos los (?=[Mm]ecanismos${E})`), "Todas las "],
  [r(`${B}todos los (?=[Mm]ecanismos${E})`), "todas las "],
  [r(`${B}Ambos (?=[Mm]ecanismos${E})`), "Ambas "],
  [r(`${B}ambos (?=[Mm]ecanismos${E})`), "ambas "],
  [r(`${B}Los (?=[Mm]ecanismos${E})`), "Las "],
  [r(`${B}los (?=[Mm]ecanismos${E})`), "las "],
  [r(`${B}El (?=[Mm]ecanismo${E})`), "La "],
  [r(`${B}el (?=[Mm]ecanismo${E})`), "la "],
  [r(`${B}del (?=[Mm]ecanismo${E})`), "de la "],
  [r(`${B}al (?=[Mm]ecanismo${E})`), "a la "],
  [r(`${B}un (?=[Mm]ecanismo${E})`), "una "],
  [r(`${B}este (?=[Mm]ecanismo${E})`), "esta "],
  [r(`${B}(?:MEC|Mec)\\.(?! ?[AB]${E})`), "Mod."],
  [r(`${B}Mecanismos A y B${E}`), "Modalidades Institucional y Productiva"],
  [r(`${B}Mecanismo A${E}`), "Modalidad Institucional"],
  [r(`${B}Mecanismo B${E}`), "Modalidad Productiva"],
  [r(`${B}mecanismo A${E}`), "modalidad Institucional"],
  [r(`${B}mecanismo B${E}`), "modalidad Productiva"],
  [r(`${B}Mec\\.? ?A${E}`), "Mod. Institucional"],
  [r(`${B}Mec\\.? ?B${E}`), "Mod. Productiva"],
  [r(`${B}Mecanismos${E}`), "Modalidades"],
  [r(`${B}mecanismos${E}`), "modalidades"],
  [r(`${B}Mecanismo${E}`), "Modalidad"],
  [r(`${B}mecanismo${E}`), "modalidad"],
  // Roles que en la demo hace Monitoreo
  [r(`${B}Coordinador(?:a)? Regional(?: \\(CORE\\))?${E}`, "gi"), "Monitoreo"],
  [r(`${B}Coordinador(?:a)? de Cadenas(?: de Valor)?${E}`, "gi"), "Monitoreo"],
  [r(`${B}Coordinaci[oó]n de cadenas(?: de valor)?${E}`, "gi"), "Monitoreo"],
  [r(`${B}Coord\\. Cadenas${E}`), "Monitoreo"],
  [r(`${B}Asesora de Pol[ií]ticas P[uú]blicas${E}`, "gi"), "Monitoreo"],
  [r(`${B}Gestor(?:a)? (?:de )?Mec(?:anismo|\\.)? ?A${E}`, "gi"), "Monitoreo"],
  [r(`${B}Direcci[oó]n General${E}`), "Monitoreo"],
  [r(`${B}Responsable MEL${E}`), "Monitoreo"],
  [r(`${B}del CORE${E}`), "de Monitoreo"],
  [r(`${B}al CORE${E}`), "a Monitoreo"],
  [r(`${B}(?:el|la) CORE${E}`), "Monitoreo"],
  [r(`${B}CORE${E}`), "Monitoreo"],
  [r(`${B}MEL${E}`), "Monitoreo"],
  [r(`${B}Entidades Implementadoras${E}`), "Socios implementadores"],
  [r(`${B}entidades implementadoras${E}`), "socios implementadores"],
  [r(`${B}la entidad implementadora${E}`), "el socio implementador"],
  [r(`${B}entidad implementadora${E}`), "socio implementador"],
  [r(`${B}Entidad Implementadora${E}`), "Socio implementador"],
  [r(`${B}Entidad implementadora${E}`), "Socio implementador"],
  // Donante
  [r(`${B}Usuario SECO${E}`), "Donante"],
  [r(`${B}SECO${E}`), "Donante"],
  [r(`${B}CHF${E}`), "USD"],
];

// La prueba usa las mismas mayúsculas que las reglas: si la prueba encontrara algo
// que ninguna regla cambia, el observador volvería a tocar el mismo nodo sin fin
// (eso congelaba la pantalla Informes con "entidad implementadora" en minúscula).
const PRUEBAS = REGLAS.map(([re]) => new RegExp(re.source, re.flags.replace("g", "")));
const PRUEBA = { test: (t: string) => PRUEBAS.some((re) => re.test(t)) };
const ATRIBUTOS = ["title", "placeholder", "aria-label", "alt"];
const NO_TOCAR = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);

/** true si el texto tiene algo que la demo cambia. */
export function tieneRastro(t: string): boolean {
  return PRUEBA.test(t);
}

export function renombrarTexto(t: string): string {
  if (!t || !PRUEBA.test(t)) return t;
  let out = t;
  for (const [re, nuevo] of REGLAS) out = out.replace(re, nuevo);
  return out;
}

/** Cambia un atributo solo si el texto nuevo es distinto: escribir el mismo valor
 * dispara otra mutación y el observador entraría en un ciclo infinito. */
function renombrarAtributo(el: Element, a: string) {
  const v = el.getAttribute(a);
  if (!v || !tieneRastro(v)) return;
  const n = renombrarTexto(v);
  if (n !== v) el.setAttribute(a, n);
}

function procesarNodo(nodo: Node) {
  if (nodo.nodeType === Node.TEXT_NODE) {
    const padre = nodo.parentElement;
    if (padre && NO_TOCAR.has(padre.tagName)) return;
    const v = nodo.nodeValue;
    if (v && tieneRastro(v)) {
      const n = renombrarTexto(v);
      if (n !== v) nodo.nodeValue = n;
    }
    return;
  }
  if (nodo.nodeType !== Node.ELEMENT_NODE) return;
  const el = nodo as Element;
  if (NO_TOCAR.has(el.tagName) && el.tagName !== "INPUT") return;
  for (const a of ATRIBUTOS) renombrarAtributo(el, a);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t = walker.nextNode();
  while (t) {
    procesarNodo(t);
    t = walker.nextNode();
  }
  el.querySelectorAll(ATRIBUTOS.map((a) => `[${a}]`).join(",")).forEach((x) => {
    for (const a of ATRIBUTOS) renombrarAtributo(x, a);
  });
}

export function iniciarRenombrado(): () => void {
  if (typeof document === "undefined") return () => {};
  procesarNodo(document.body);
  if (tieneRastro(document.title)) document.title = renombrarTexto(document.title);
  const obs = new MutationObserver((cambios) => {
    for (const c of cambios) {
      if (c.type === "characterData") procesarNodo(c.target);
      else if (c.type === "attributes") procesarNodo(c.target);
      else c.addedNodes.forEach(procesarNodo);
    }
    if (tieneRastro(document.title)) document.title = renombrarTexto(document.title);
  });
  obs.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATRIBUTOS,
  });
  const obsTitulo = new MutationObserver(() => {
    if (tieneRastro(document.title)) document.title = renombrarTexto(document.title);
  });
  const head = document.querySelector("head");
  if (head) obsTitulo.observe(head, { subtree: true, childList: true, characterData: true });
  return () => {
    obs.disconnect();
    obsTitulo.disconnect();
  };
}

// ── Descargas ────────────────────────────────────────────────────────────────
// Mismo cambio en los archivos que se descargan (Excel, Word, PDF).

/** Recorre objetos y arreglos simples y cambia los textos. Deja intactas funciones y clases. */
export function renombrarProfundo<T>(x: T): T {
  if (typeof x === "string") return renombrarTexto(x) as unknown as T;
  if (Array.isArray(x)) return x.map((v) => renombrarProfundo(v)) as unknown as T;
  if (x && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) out[k] = renombrarProfundo(v);
    return out as T;
  }
  return x;
}

/** Libro de SheetJS (xlsx): celdas de texto y nombres de hojas. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function demoWb<W extends { SheetNames: string[]; Sheets: Record<string, any> }>(wb: W): W {
  const nuevosNombres: string[] = [];
  const nuevasHojas: Record<string, unknown> = {};
  for (const nombre of wb.SheetNames) {
    const hoja = wb.Sheets[nombre];
    for (const ref of Object.keys(hoja)) {
      if (ref.startsWith("!")) continue;
      const c = hoja[ref];
      if (c && typeof c.v === "string") {
        c.v = renombrarTexto(c.v);
        if (typeof c.w === "string") c.w = renombrarTexto(c.w);
      }
    }
    const n = renombrarTexto(nombre);
    nuevosNombres.push(n);
    nuevasHojas[n] = hoja;
  }
  wb.SheetNames = nuevosNombres;
  wb.Sheets = nuevasHojas;
  return wb;
}

/** Libro de ExcelJS: celdas de texto (también texto enriquecido) y nombres de hojas. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function demoExcelJS(wb: any): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  wb.eachSheet((ws: any) => {
    if (typeof ws.name === "string" && tieneRastro(ws.name)) ws.name = renombrarTexto(ws.name);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ws.eachRow({ includeEmpty: false }, (row: any) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      row.eachCell({ includeEmpty: false }, (cell: any) => {
        const v = cell.value;
        if (typeof v === "string") {
          if (tieneRastro(v)) cell.value = renombrarTexto(v);
        } else if (v && Array.isArray(v.richText)) {
          cell.value = {
            ...v,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            richText: v.richText.map((r: any) => ({ ...r, text: renombrarTexto(r.text ?? "") })),
          };
        }
      });
    });
  });
}

/** Documento Word ya generado: cambia el texto dentro del archivo. */
export async function demoDocxBlob(blob: Blob): Promise<Blob> {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const archivos = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  for (const nombre of Object.keys(archivos)) {
    if (!nombre.endsWith(".xml")) continue;
    const xml = strFromU8(archivos[nombre]);
    if (tieneRastro(xml)) archivos[nombre] = strToU8(renombrarTexto(xml));
  }
  return new Blob([zipSync(archivos)], { type: blob.type });
}
