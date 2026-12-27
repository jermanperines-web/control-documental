// Convierte el archivo subido en contenido que la IA puede leer.
// - PDF: va tal cual (la IA ve el texto y la imagen de cada página, incluidas las firmas).
// - Word: texto del cuerpo, tablas, encabezados y pies (ahí van código, versión y página) y las
//   imágenes, porque una firma suele venir como imagen.
// - Excel: todas las hojas con su encabezado de impresión, celda por celda.
// Nunca recorta en silencio: si el documento es demasiado grande, avisa.
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { XMLParser } from "fast-xml-parser";

export class ErrorArchivo extends Error {}

export const MAX_BYTES = 20 * 1024 * 1024;
const MAX_TEXTO = 1_500_000; // caracteres
const MAX_IMAGENES = 40;
const MAX_BYTES_IMAGENES = 18 * 1024 * 1024;
const TIPO_IMAGEN = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

export async function extraer(nombre, buffer) {
  if (!buffer.length) throw new ErrorArchivo("El archivo está vacío.");
  if (buffer.length > MAX_BYTES) throw new ErrorArchivo("El archivo pesa más de 20 MB. Redúcelo o divídelo.");
  const ext = path.extname(nombre).slice(1).toLowerCase();
  // El PDF puede traer algunos bytes antes de su firma.
  if (buffer.subarray(0, 1024).includes("%PDF-")) {
    return [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: buffer.toString("base64") } }];
  }
  if (ext === "docx" || ext === "docm") return leerWord(buffer);
  if (ext === "xlsx" || ext === "xlsm") return leerExcel(buffer);
  if (ext === "doc" || ext === "xls") throw new ErrorArchivo(`El formato .${ext} es antiguo. Ábrelo y guárdalo como PDF, .docx o .xlsx.`);
  throw new ErrorArchivo("Solo se pueden auditar archivos PDF, Word (.docx) o Excel (.xlsx).");
}

// Junta las imágenes del documento: cada una deja una marca [IMAGEN n] en el texto.
function album() {
  const vistas = new Map(), bloques = [];
  let bytes = 0;
  return {
    bloques,
    marca(clave, ext, datos) {
      if (vistas.has(clave)) return vistas.get(clave);
      let m;
      if (!datos) m = "[imagen no disponible]";
      else if (!TIPO_IMAGEN[ext]) m = `[imagen en formato .${ext}, no se puede ver]`;
      else if (datos.length < 400) m = ""; // adornos de 1 píxel
      else if (bloques.length / 2 >= MAX_IMAGENES || bytes + datos.length > MAX_BYTES_IMAGENES) m = "[imagen no incluida por cantidad o tamaño]";
      else {
        const n = bloques.length / 2 + 1;
        bytes += datos.length;
        bloques.push({ type: "text", text: `IMAGEN ${n}:` },
          { type: "image", source: { type: "base64", media_type: TIPO_IMAGEN[ext], data: Buffer.from(datos).toString("base64") } });
        m = `[IMAGEN ${n}]`;
      }
      vistas.set(clave, m);
      return m;
    },
  };
}

function armar(texto, imagenes) {
  if (texto.length > MAX_TEXTO) throw new ErrorArchivo("El documento es demasiado largo para auditarlo de una vez. Divídelo.");
  if (!texto.trim() && !imagenes.length) throw new ErrorArchivo("El documento no tiene contenido que se pueda leer.");
  return [{ type: "text", text: `<documento>\n${texto}\n</documento>` }, ...imagenes];
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodificar = (s) => String(s ?? "").replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (m, h, d, n) => {
  if (n) return ENT[n.toLowerCase()];
  const c = h ? parseInt(h, 16) : Number(d);
  return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : "";
});

// ---------------- Word ----------------
const xml = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: "", trimValues: false, parseTagValue: false, processEntities: false });
const tag = (n) => Object.keys(n).find((k) => k !== ":@");
const attr = (n, k) => n[":@"]?.[k];

function leerWord(buffer) {
  let zip;
  try { zip = unzipSync(buffer); } catch { throw new ErrorArchivo("No se pudo abrir el Word. Puede estar dañado o tener contraseña."); }
  if (!zip["word/document.xml"]) throw new ErrorArchivo("El archivo no es un Word válido.");
  const fotos = album();

  const leerParte = (ruta) => {
    const rels = {};
    const rRuta = `word/_rels/${path.posix.basename(ruta)}.rels`;
    if (zip[rRuta]) for (const m of strFromU8(zip[rRuta]).matchAll(/<Relationship\b[^>]*>/g)) {
      rels[/\bId="([^"]+)"/.exec(m[0])?.[1]] = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    }
    const foto = (id) => {
      const t = rels[id];
      if (!t) return "";
      const r = t.startsWith("/") ? t.slice(1) : path.posix.join("word", t);
      return fotos.marca(r, path.posix.extname(r).slice(1).toLowerCase(), zip[r]);
    };
    const hijos = (ns) => (ns || []).map(leer).join("");
    const leer = (n) => {
      const t = tag(n), c = n[t];
      switch (t) {
        case "w:t": return decodificar((c || []).map((x) => x["#text"] ?? "").join(""));
        case "w:tab": return " ";
        case "w:br": case "w:cr": return "\n";
        case "w:p": return hijos(c) + "\n";
        case "w:tr": return "| " + c.filter((x) => tag(x) === "w:tc").map((x) => hijos(x["w:tc"]).trim().replace(/\n+/g, " / ")).join(" | ") + " |\n";
        case "w:tbl": return "\n" + hijos(c) + "\n";
        case "w:instrText": { // campos automáticos: el número de página se calcula al abrir
          const i = (c || []).map((x) => x["#text"] ?? "").join("").trim();
          return /^(PAGE|NUMPAGES)\b/.test(i) ? "[n° automático] " : "";
        }
        case "w:fldSimple": return /^\s*(PAGE|NUMPAGES)\b/.test(attr(n, "w:instr") || "") ? "[n° automático] " : hijos(c);
        case "a:blip": return foto(attr(n, "r:embed"));
        case "v:imagedata": return foto(attr(n, "r:id"));
        case "o:signatureline": return "[línea de firma digital]";
        case "w:del": case "w:moveFrom": case "mc:Fallback": case "w:pPr": case "w:rPr": case "w:sectPr": case "#text": return "";
        default: return Array.isArray(c) ? hijos(c) : "";
      }
    };
    return leer({ raiz: xml.parse(strFromU8(zip[ruta])) }).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  };

  const partes = Object.keys(zip);
  const unicos = (re) => [...new Set(partes.filter((r) => re.test(r)).sort().map(leerParte).filter(Boolean))].join("\n---\n");
  const texto = [
    `ENCABEZADO DE PÁGINA:\n${unicos(/^word\/header\d*\.xml$/) || "(sin encabezado)"}`,
    `CUERPO:\n${leerParte("word/document.xml")}`,
    `PIE DE PÁGINA:\n${unicos(/^word\/footer\d*\.xml$/) || "(sin pie)"}`,
    partes.some((r) => r.startsWith("_xmlsignatures/")) ? "El archivo trae una firma digital de Office." : "",
  ].filter(Boolean).join("\n\n");
  return armar(texto, fotos.bloques);
}

// ---------------- Excel ----------------
// Lector propio y no una librería: las que hay fallan con matrices reales (dibujos incompletos).
const xls = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true, trimValues: false, parseTagValue: false, parseAttributeValue: false, processEntities: false,
  isArray: (n) => ["sheet", "Relationship", "si", "r", "xf", "numFmt", "row", "c", "twoCellAnchor", "oneCellAnchor"].includes(n),
});
const nodoTexto = (t) => decodificar(t != null && typeof t === "object" ? t["#text"] : t);
const textoRico = (x) => (x?.r ? x.r.map((r) => nodoTexto(r.t)).join("") : nodoTexto(x?.t));
const esFormatoFecha = (id, codigo) => (id >= 14 && id <= 17) || id === 22
  || /[dy]/i.test((codigo || "").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ""));

function leerExcel(buffer) {
  let zip;
  try { zip = unzipSync(buffer); } catch { throw new ErrorArchivo("No se pudo abrir el Excel. Puede estar dañado o tener contraseña."); }
  if (!zip["xl/workbook.xml"]) throw new ErrorArchivo("El archivo no es un Excel válido.");
  const leer = (r) => (zip[r] ? xls.parse(strFromU8(zip[r])) : null);
  // Relaciones de una parte: id -> { tipo, ruta dentro del zip }
  const relaciones = (ruta) => {
    const dir = path.posix.dirname(ruta), m = {};
    for (const r of leer(`${dir}/_rels/${path.posix.basename(ruta)}.rels`)?.Relationships?.Relationship || []) {
      const t = r["@Target"] || "";
      m[r["@Id"]] = { tipo: (r["@Type"] || "").split("/").pop(), ruta: t.startsWith("/") ? t.slice(1) : path.posix.join(dir, t) };
    }
    return m;
  };
  const libro = leer("xl/workbook.xml").workbook, relLibro = relaciones("xl/workbook.xml");
  const compartidos = (leer("xl/sharedStrings.xml")?.sst?.si || []).map(textoRico);
  const est = leer("xl/styles.xml")?.styleSheet;
  const formatos = Object.fromEntries((est?.numFmts?.numFmt || []).map((f) => [f["@numFmtId"], f["@formatCode"]]));
  const esFecha = (est?.cellXfs?.xf || []).map((x) => esFormatoFecha(Number(x["@numFmtId"]), formatos[x["@numFmtId"]]));
  const base = ["1", "true"].includes(libro.workbookPr?.["@date1904"]) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);

  const valor = (c) => {
    const v = nodoTexto(c.v);
    if (c["@t"] === "s") return compartidos[Number(v)] ?? "";
    if (c["@t"] === "inlineStr") return textoRico(c.is);
    if (c["@t"] === "b") return v === "1" ? "Sí" : "No";
    const numero = !c["@t"] || c["@t"] === "n";
    if (numero && esFecha[Number(c["@s"] || 0)] && Number(v) >= 1) return new Date(base + Math.floor(Number(v)) * 864e5).toISOString().slice(0, 10);
    return v;
  };

  const fotos = album(), hojas = [];
  for (const s of libro.sheets?.sheet || []) {
    const ruta = relLibro[s["@id"]]?.ruta, hoja = leer(ruta)?.worksheet;
    if (!hoja) continue;
    const filas = [];
    (hoja.sheetData?.row || []).forEach((f, i) => {
      const cs = (f.c || []).map((c) => [c["@r"] || "", valor(c).replace(/\s+/g, " ").trim()]).filter(([, v]) => v).map(([r, v]) => (r ? `${r}: ${v}` : v));
      if (cs.length) filas.push(`Fila ${f["@r"] || i + 1} | ${cs.join(" | ")}`);
    });
    for (const { tipo, ruta: dib } of Object.values(relaciones(ruta))) {
      if (tipo !== "drawing" || !zip[dib]) continue;
      const rel = relaciones(dib), d = leer(dib).wsDr || {};
      for (const a of [...(d.twoCellAnchor || []), ...(d.oneCellAnchor || [])]) {
        const id = /"@embed":"([^"]+)"/.exec(JSON.stringify(a))?.[1], r = rel[id]?.ruta;
        const marca = r && fotos.marca(r, path.posix.extname(r).slice(1).toLowerCase(), zip[r]);
        if (marca) filas.push(`${marca} cerca de la fila ${Number(nodoTexto(a.from?.row)) + 1}`);
      }
    }
    const hf = hoja.headerFooter || {};
    const imp = [["Encabezado de impresión", hf.oddHeader], ["Pie de impresión", hf.oddFooter]].filter(([, v]) => nodoTexto(v)).map(([k, v]) => `${k}: ${nodoTexto(v)} (&P = n° de página automático)`);
    const oculta = s["@state"] && s["@state"] !== "visible" ? " (oculta)" : "";
    if (filas.length || imp.length) hojas.push([`=== HOJA "${decodificar(s["@name"])}"${oculta} ===`, ...imp, ...filas].join("\n"));
  }
  return armar(hojas.join("\n\n"), fotos.bloques);
}
