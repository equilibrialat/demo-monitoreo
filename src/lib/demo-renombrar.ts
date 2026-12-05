// DEMO: cambia en pantalla la palabra "SECO" por "Donante".
// Solo toca texto visible (nodos de texto y algunos atributos de ayuda). No toca valores
// internos: el valor de las opciones de listas, los datos de la base y las comparaciones
// del código siguen diciendo "SECO", así la app sigue funcionando igual.
const PATRON = /(?<![A-Za-z_])SECO(?![A-Za-z_])/g;
const ATRIBUTOS = ["title", "placeholder", "aria-label", "alt"];
const NO_TOCAR = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);

export function renombrarTexto(t: string): string {
  return t.replace(PATRON, "Donante");
}

function procesarNodo(nodo: Node) {
  if (nodo.nodeType === Node.TEXT_NODE) {
    const padre = nodo.parentElement;
    if (padre && NO_TOCAR.has(padre.tagName)) return;
    const v = nodo.nodeValue;
    if (v && v.includes("SECO")) {
      const n = renombrarTexto(v);
      if (n !== v) nodo.nodeValue = n;
    }
    return;
  }
  if (nodo.nodeType !== Node.ELEMENT_NODE) return;
  const el = nodo as Element;
  if (NO_TOCAR.has(el.tagName) && el.tagName !== "INPUT") return;
  for (const a of ATRIBUTOS) {
    const v = el.getAttribute(a);
    if (v && v.includes("SECO")) el.setAttribute(a, renombrarTexto(v));
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t = walker.nextNode();
  while (t) {
    procesarNodo(t);
    t = walker.nextNode();
  }
  el.querySelectorAll(ATRIBUTOS.map((a) => `[${a}*="SECO"]`).join(",")).forEach((x) => {
    for (const a of ATRIBUTOS) {
      const v = x.getAttribute(a);
      if (v && v.includes("SECO")) x.setAttribute(a, renombrarTexto(v));
    }
  });
}

export function iniciarRenombrado(): () => void {
  if (typeof document === "undefined") return () => {};
  procesarNodo(document.body);
  if (document.title.includes("SECO")) document.title = renombrarTexto(document.title);
  const obs = new MutationObserver((cambios) => {
    for (const c of cambios) {
      if (c.type === "characterData") procesarNodo(c.target);
      else if (c.type === "attributes") procesarNodo(c.target);
      else c.addedNodes.forEach(procesarNodo);
    }
    if (document.title.includes("SECO")) document.title = renombrarTexto(document.title);
  });
  obs.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATRIBUTOS,
  });
  const obsTitulo = new MutationObserver(() => {
    if (document.title.includes("SECO")) document.title = renombrarTexto(document.title);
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
    if (typeof ws.name === "string" && ws.name.includes("SECO")) ws.name = renombrarTexto(ws.name);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ws.eachRow({ includeEmpty: false }, (row: any) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      row.eachCell({ includeEmpty: false }, (cell: any) => {
        const v = cell.value;
        if (typeof v === "string") {
          if (v.includes("SECO")) cell.value = renombrarTexto(v);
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
    if (xml.includes("SECO")) archivos[nombre] = strToU8(renombrarTexto(xml));
  }
  return new Blob([zipSync(archivos)], { type: blob.type });
}
