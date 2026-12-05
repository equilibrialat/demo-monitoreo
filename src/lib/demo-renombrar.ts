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
