// Build de navegador de ExcelJS (UMD minificado, sin dependencias de Node).
// Se importa SIEMPRE de forma dinámica, al descargar el Informe financiero
// trimestral (lib/informe-financiero-excel).
declare module "exceljs/dist/exceljs.min.js" {
  const ExcelJS: typeof import("exceljs");
  export default ExcelJS;
}
