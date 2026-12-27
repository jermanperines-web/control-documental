// node --test · No llama a la IA real: levanta un servidor local que imita la API de Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import { zipSync, strToU8 } from "fflate";
import { REGLAS } from "../reglas.js";
import { extraer, ErrorArchivo } from "../extraer.js";
import { armarResultado, esquema, instrucciones, costoUSD } from "../auditar.js";

const zip = (o) => Buffer.from(zipSync(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v]))));
const foto = new Uint8Array(500).fill(7);
const word = (cuerpo, extra = {}) => zip({ "word/document.xml": `<w:document><w:body>${cuerpo}</w:body></w:document>`, ...extra });
const PDF = Buffer.from("%PDF-1.7 prueba");

test("las reglas son coherentes con el estándar y con la pantalla", () => {
  const pub = (f) => fs.readFileSync(new URL(`../../public/js/${f}`, import.meta.url), "utf8");
  const codigos = new Set([...pub("estandar.js").matchAll(/^ {2}\["([ET]\d\d)"/gm)].map((m) => m[1]));
  assert.equal(codigos.size, 33);
  const lista = pub("auditor.js").match(/AUDITABLES = \[([\s\S]*?)\n\];/)[1];
  const pantalla = [...lista.matchAll(/\["(\w+)", "(\w+)", "([^"]+)"\]/g)].map((m) => m.slice(1));
  assert.deepEqual(pantalla.map((x) => x[0]).sort(), Object.keys(REGLAS).sort());
  for (const [t, c, n] of pantalla) assert.deepEqual([c, n], [REGLAS[t].codigo, REGLAS[t].nombre]);
  for (const [t, r] of Object.entries(REGLAS)) {
    assert.ok(codigos.has(r.codigo), t);
    assert.equal(new Set(r.puntos.map((x) => x.id)).size, r.puntos.length, `${t}: puntos repetidos`);
    for (const x of r.puntos) assert.ok(["ley", "mej"].includes(x.nivel) && x.nombre && x.falta && x.criterio, `${t}.${x.id}`);
  }
});

test("lo que Jerman pidió expresamente", () => {
  const ids = (t) => REGLAS[t].puntos.map((x) => x.id);
  for (const t of Object.keys(REGLAS)) if (t !== "E05R") assert.ok(ids(t).includes("firma_rl"), `${t}: firma del representante legal`);
  assert.ok(!ids("E04").includes("citas"), "la nómina no revisa citas legales");
  assert.ok(!ids("T05").includes("cambios"), "control de cambios opcional en la entrega del RIOHS");
  assert.ok(!ids("E05").includes("encabezado"), "el RIOHS no exige código ni versión");
  for (const [t, id] of [["E09", "revision_anual"], ["E10", "vigencia"], ["E15", "vigencia"]]) {
    assert.match(REGLAS[t].puntos.find((x) => x.id === id).criterio, /12 meses desde.*No cuentes por año calendario/, `${t}: vence al año de su fecha`);
  }
});

test("Word: encabezado, tablas, imágenes, entidades y texto borrado", async () => {
  const c = await extraer("a.docx", word(
    `<w:p><w:r><w:t>Se&#241;or &amp; Cía</w:t></w:r><w:del><w:r><w:t>BORRADO</w:t></w:r></w:del></w:p>
     <w:tbl><w:tr><w:tc><w:p><w:r><w:t>RUT</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r></w:p></w:tc></w:tr></w:tbl>`,
    { "word/header1.xml": `<w:hdr><w:p><w:r><w:t>Código: X-1 Página: </w:t></w:r><w:r><w:instrText> PAGE </w:instrText></w:r></w:p></w:hdr>`,
      "word/_rels/document.xml.rels": `<Relationships><Relationship Id="r1" Target="media/firma.png"/></Relationships>`, "word/media/firma.png": foto }));
  assert.match(c[0].text, /Código: X-1 Página: \[n° automático\]/);
  assert.match(c[0].text, /Señor & Cía/);
  assert.match(c[0].text, /\| RUT \| \[IMAGEN 1\] \|/);
  assert.doesNotMatch(c[0].text, /BORRADO/);
  assert.equal(c.filter((x) => x.type === "image").length, 1);
});

test("Excel: textos compartidos, fechas, ceros y hojas ocultas", async () => {
  const c = await extraer("m.xlsx", zip({
    "xl/workbook.xml": `<workbook><sheets><sheet name="IPER" sheetId="1" r:id="a"/><sheet name="Oculta" sheetId="2" state="hidden" r:id="b"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/><Relationship Id="b" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst><si><t>Peligro</t></si></sst>`,
    "xl/styles.xml": `<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" s="1"><v>46023</v></c><c r="C2"><v>0</v></c></row></sheetData></worksheet>`,
    "xl/worksheets/sheet2.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>nota</t></is></c></row></sheetData></worksheet>`,
  }));
  assert.match(c[0].text, /Fila 2 \| A2: Peligro \| B2: 2026-01-01 \| C2: 0/);
  assert.match(c[0].text, /HOJA "Oculta" \(oculta\)/);
});

test("archivos que no se pueden auditar", async () => {
  await assert.rejects(extraer("a.doc", Buffer.from("x")), ErrorArchivo);
  await assert.rejects(extraer("a.docx", Buffer.from("no es zip")), ErrorArchivo);
  await assert.rejects(extraer("a.png", Buffer.from("x")), ErrorArchivo);
  await assert.rejects(extraer("a.pdf", Buffer.alloc(0)), ErrorArchivo);
  assert.equal((await extraer("a.pdf", PDF))[0].source.media_type, "application/pdf");
});

test("un punto omitido, repetido con contradicción o inventado nunca queda como cumplido", () => {
  const regla = REGLAS.E15, [a, b, c] = regla.puntos.map((x) => x.id);
  const y = (id, estado) => ({ id, estado, detalle: "", cita: "", pagina: "" });
  const r = armarResultado(regla, { corresponde: true, puntos: [y(a, "cumple"), y(b, "cumple"), y(b, "no_cumple"), y("inventado", "no_cumple")] });
  assert.equal(r.puntos.length, regla.puntos.length);
  const e = Object.fromEntries(r.puntos.map((x) => [x.id, x.estado]));
  assert.deepEqual([e[a], e[b], e[c]], ["cumple", "por_confirmar", "por_confirmar"]);
  assert.equal(r.puntos[0].falta, regla.puntos[0].falta);
});

test("función completa contra una API imitada", async (t) => {
  let pedido, final = "end_turn", http_ = 200;
  const puntos = REGLAS.T06.puntos.map((x) => ({ id: x.id, estado: "cumple", detalle: "", cita: "", pagina: "1" }));
  const srv = http.createServer(async (req, res) => {
    let b = ""; for await (const x of req) b += x;
    pedido = { h: req.headers, b: JSON.parse(b) };
    if (http_ !== 200) { res.writeHead(http_, { "content-type": "application/json" }); return res.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "x" } })); }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const ev = (o) => res.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
    ev({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 10000, output_tokens: 1 } } });
    ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
    ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: JSON.stringify({ corresponde: true, documento_detectado: "EPP", empresa: "A", trabajador: "B", puntos, avisos: [] }) } });
    ev({ type: "content_block_stop", index: 0 });
    ev({ type: "message_delta", delta: { stop_reason: final }, usage: { output_tokens: 2000 } });
    ev({ type: "message_stop" });
    res.end();
  }).listen(0);
  await new Promise((ok) => srv.once("listening", ok));
  t.after(() => srv.close());
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${srv.address().port}`;
  process.env.ANTHROPIC_API_KEY = "clave-de-prueba";
  const { auditarDocumento } = await import("../index.js");
  const admin = { uid: "1", token: { email: "jermanperines@gmail.com" } };
  const data = { tipo: "T06", nombre: "epp.pdf", contratista: "Contratista A", archivo: PDF.toString("base64") };

  const r = await auditarDocumento.run({ auth: admin, data });
  assert.equal(r.codigo, "T06");
  assert.ok(r.puntos.every((x) => x.estado === "cumple"));
  assert.equal(r.costo_usd, costoUSD({ input_tokens: 10000, output_tokens: 2000 }));
  assert.match(pedido.h.authorization || pedido.h["x-api-key"], /clave-de-prueba$/);
  assert.equal(pedido.b.messages[0].content[0].type, "document");
  assert.deepEqual(pedido.b.output_config.format.schema, esquema(REGLAS.T06));
  assert.equal(pedido.b.system[0].text, instrucciones(REGLAS.T06));

  await assert.rejects(auditarDocumento.run({ auth: { uid: "2", token: { email: "otro@x.cl" } }, data }), { code: "permission-denied" });
  await assert.rejects(auditarDocumento.run({ data }), { code: "permission-denied" });
  await assert.rejects(auditarDocumento.run({ auth: admin, data: { ...data, tipo: "constructor" } }), { code: "invalid-argument" });
  final = "schema_enforcement_failed";
  await assert.rejects(auditarDocumento.run({ auth: admin, data }), { code: "failed-precondition" });
  http_ = 401;
  await assert.rejects(auditarDocumento.run({ auth: admin, data }), /clave de Claude/);
});
