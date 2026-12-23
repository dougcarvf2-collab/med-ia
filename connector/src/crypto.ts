import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/** Chaves tiradas de um segredo do servidor. Trocar o segredo invalida as sessões: basta ler o QR code de novo. */
const derive = (secret: string, label: string) => Buffer.from(hkdfSync("sha256", secret, "", label, 32));

/** Senha que o conector usa para falar com o site. O site calcula a mesma em src/modules/whatsapp/web.ts. */
export const workerToken = (serviceKey: string) =>
  derive(serviceKey, "media:whatsapp-conector:v1").toString("base64url");

/** Criptografa a sessão do WhatsApp antes de ir para o banco (AES-256-GCM). */
export class Vault {
  private key: Buffer;
  private idKey: Buffer;
  constructor(secret: string) {
    this.key = derive(secret, "media:whatsapp-sessao:v1");
    this.idKey = derive(secret, "media:whatsapp-sessao-id:v1");
  }
  /** Os identificadores do protocolo contêm telefones: no banco vai só um código. */
  id(org: string, kind: string, id: string) {
    return createHmac("sha256", this.idKey).update(`${org}\n${kind}\n${id}`).digest("base64url");
  }
  /** "place" (clínica, tipo e id) entra na conferência: um registro não serve no lugar de outro. */
  seal(place: string, text: string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.key, iv).setAAD(Buffer.from(place));
    const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
  }
  open(place: string, sealed: string) {
    const b = Buffer.from(sealed, "base64");
    const d = createDecipheriv("aes-256-gcm", this.key, b.subarray(0, 12)).setAAD(Buffer.from(place));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  }
}
