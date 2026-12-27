// Función "auditarDocumento": recibe un documento, lo audita con Claude y devuelve el resultado.
// No guarda nada: ni el archivo ni el resultado. El hallazgo lo guarda la página, cuando el
// administrador lo aprueba. La clave de Claude vive en Secret Manager:
//   firebase functions:secrets:set ANTHROPIC_API_KEY
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import Anthropic from "@anthropic-ai/sdk";
import { REGLAS } from "./reglas.js";
import { ErrorArchivo } from "./extraer.js";
import { auditar, ErrorAuditoria } from "./auditar.js";

const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");
const ADMIN_EMAIL = "jermanperines@gmail.com"; // el mismo de firestore.rules

const texto = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const auditarDocumento = onCall(
  { region: "us-central1", secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 540, memory: "1GiB", concurrency: 4, maxInstances: 2 },
  async ({ auth, data }) => {
    if (auth?.token?.email?.toLowerCase() !== ADMIN_EMAIL) throw new HttpsError("permission-denied", "Solo el administrador puede auditar documentos.");
    const tipo = texto(data?.tipo, 10), nombre = texto(data?.nombre, 200), contratista = texto(data?.contratista, 200);
    if (!Object.hasOwn(REGLAS, tipo)) throw new HttpsError("invalid-argument", "Ese tipo de documento todavía no se puede auditar.");
    if (!nombre || !contratista || typeof data.archivo !== "string") throw new HttpsError("invalid-argument", "Falta el contratista o el archivo.");
    const personas = (Array.isArray(data.personas) ? data.personas : []).slice(0, 1000).map((x) => ({ nombre: texto(x?.nombre, 120), rut: texto(x?.rut, 20) }));
    const hoy = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", dateStyle: "long" }).format(new Date());
    // Más corto que el límite de la función, para alcanzar a responder con un error claro.
    const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value(), timeout: 500_000, maxRetries: 1 });
    try {
      const r = await auditar(client, { tipo, nombre, buffer: Buffer.from(data.archivo, "base64"), contratista, personas, hoy });
      logger.info("Auditoría lista", { tipo, costo_usd: r.costo_usd }); // sin datos del documento
      return r;
    } catch (e) {
      if (e instanceof ErrorArchivo || e instanceof ErrorAuditoria) throw new HttpsError("failed-precondition", e.message);
      logger.error("Falló la auditoría", { tipo, error: e?.name, status: e?.status, requestID: e?.requestID });
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new HttpsError("failed-precondition", "La clave de Claude no es válida o no tiene permiso.");
      if (e instanceof Anthropic.RateLimitError) throw new HttpsError("resource-exhausted", "Claude está recibiendo demasiadas consultas o se alcanzó tu límite de gasto. Espera un minuto y reintenta.");
      if (e instanceof Anthropic.BadRequestError) throw new HttpsError("failed-precondition", "Claude no pudo leer el archivo. Revisa que no tenga contraseña ni más de 600 páginas, y que la cuenta de Claude tenga saldo.");
      throw new HttpsError("unavailable", "No se pudo conectar con Claude. Reintenta en unos minutos.");
    }
  },
);
