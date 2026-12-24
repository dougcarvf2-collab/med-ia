import { encode } from "uqr";
import { connectWhatsAppServer, createPairCode, disconnectWhatsAppWeb } from "@/modules/atendimento/actions";
import { AutoRefresh } from "@/modules/atendimento/ui/auto-refresh";
import { formatPhone } from "@/modules/crm/schema";
import { QR_MINUTES, webOnline, type WebConnection } from "@/modules/whatsapp/web";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";

/** Sempre preto no branco, também no tema escuro: a câmera do celular precisa do contraste. */
function QrCode({ value }: { value: string }) {
  const { data, size } = encode(value, { border: 2 });
  const d = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="QR code para conectar o WhatsApp"
      shapeRendering="crispEdges"
      className="size-64 shrink-0 rounded-lg border"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

const PROBLEM: Partial<Record<WebConnection["state"], string>> = {
  encerrado: "O WhatsApp encerrou esta conexão. Gere um QR code novo para conectar de novo.",
  bloqueado: "O WhatsApp recusou este número. Abra o WhatsApp no celular para ver se há um aviso de bloqueio.",
  numero_em_uso: "Esse número já está conectado a outra clínica.",
};

/** Conexão pelo WhatsApp Web: QR code no próprio MED.IA; a extensão do Chrome fica como alternativa. */
export function WhatsAppWebCard({ web }: { web: WebConnection | null }) {
  const server = web?.mode === "servidor";
  const problem = server ? PROBLEM[web.state] : undefined;
  const paired = Boolean(web?.paired_at);
  const online = webOnline(web);
  const until = web?.qr_until ? Date.parse(web.qr_until) : 0;
  const waiting = server && !paired && !problem && until > Date.now();
  // O QR code costuma chegar em poucos segundos.
  const slow = waiting && !web.qr && until - Date.now() < (QR_MINUTES - 0.75) * 60_000;
  const extension = paired && !server;

  return (
    <Card id="whatsapp" className="scroll-mt-20">
      <CardHeader
        title="WhatsApp Web"
        action={
          online ? (
            <Badge tone="ok">Conectado{web?.phone ? ` · ${formatPhone(web.phone)}` : ""}</Badge>
          ) : (
            <Badge tone="wa">{waiting ? "Aguardando leitura" : paired && !problem ? "Fora do ar" : "Não conectado"}</Badge>
          )
        }
      />
      <CardContent>
        {(waiting || (server && paired && !online && !problem)) && <AutoRefresh seconds={3} />}
        {problem && (
          <Alert tone="err" role="status">
            {problem}
          </Alert>
        )}
        <p className="text-muted-foreground">
          Use o número da clínica como já usa hoje, sem conta na Meta. Leia o QR code uma vez com o celular: a conexão
          fica no servidor do MED.IA, e nenhum computador precisa ficar ligado.
        </p>

        {waiting ? (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {web.qr ? (
              <QrCode value={web.qr} />
            ) : (
              <div
                role="status"
                className="grid size-64 shrink-0 place-items-center rounded-lg border bg-muted/60 p-6 text-center text-muted-foreground"
              >
                {slow ? "O servidor ainda não respondeu. Se não aparecer em um minuto, avise o suporte." : "Gerando o QR code…"}
              </div>
            )}
            <ol className="flex list-decimal flex-col gap-2.5 pl-5 marker:font-semibold marker:text-primary">
              <li className="pl-1">No celular da clínica, abra o WhatsApp.</li>
              <li className="pl-1">
                Toque em <strong>Aparelhos conectados</strong> e em <strong>Conectar um aparelho</strong>.
              </li>
              <li className="pl-1">Aponte a câmera para o QR code. Ele muda sozinho a cada poucos segundos.</li>
              <li className="pl-1">Deixe o celular ligado e com internet por alguns minutos: as conversas chegam aos poucos.</li>
            </ol>
          </div>
        ) : (
          (!paired || problem) && (
            <Form action={connectWhatsAppServer} submit="Conectar com QR code">
              {null}
            </Form>
          )
        )}
        {server && paired && !online && !problem && (
          <Alert tone="err" role="status">
            A conexão com o WhatsApp caiu e está sendo refeita sozinha. As respostas ficam na fila e saem quando ela
            voltar.
          </Alert>
        )}

        <p className="text-xs text-muted-foreground">
          Este caminho não é oficial: o WhatsApp pode bloquear números que automatizam o uso, principalmente com envio em
          massa. As conversas individuais desse número aparecem para toda a equipe no MED.IA, inclusive as pessoais: ao ler o QR
          code entram as dos últimos 90 dias (até 50 mensagens de cada) e, depois, todas as novas. Grupos ficam de fora.
        </p>
        {(paired || waiting) && (
          <form action={disconnectWhatsAppWeb}>
            <Button variant="destructive" size="sm" type="submit">
              {waiting ? "Cancelar" : "Desconectar"}
            </Button>
          </form>
        )}

        {(!server || (!paired && !waiting)) && (
          <details open={extension} className="border-t pt-4">
            <summary className="font-medium marker:text-muted-foreground">Usar pela extensão do Chrome</summary>
            <div className="mt-4 flex flex-col gap-4">
              {extension && !online && (
                <Alert tone="err" role="status">
                  {web?.state === "numero_diferente"
                    ? "O número aberto no WhatsApp Web não é o que foi conectado. Abra o número certo ou gere um código novo para trocar."
                    : web?.state === "numero_em_uso"
                      ? "Esse número já está conectado a outra clínica."
                      : "Abra o WhatsApp Web no computador com a extensão para voltar a receber e enviar."}
                </Alert>
              )}
              <p className="text-muted-foreground">
                {extension
                  ? "A clínica está conectada pela extensão. Para usar o QR code e dispensar o computador ligado, desconecte primeiro."
                  : "Alternativa ao QR code: a conexão fica no Chrome de um computador da clínica, que precisa ficar aberto."}
              </p>
              <ol className="flex list-decimal flex-col gap-2.5 rounded-lg bg-muted/60 py-4 pr-4 pl-9 marker:font-semibold marker:text-primary">
                <li className="pl-1">
                  <a
                    href="/extensao/media-whatsapp.zip"
                    download
                    className="font-medium text-primary underline underline-offset-2"
                  >
                    Baixe a extensão
                  </a>{" "}
                  e descompacte em uma pasta que não será apagada.
                </li>
                <li className="pl-1">
                  No Chrome, abra <code className="font-mono text-[13px]">chrome://extensions</code>, ligue o &quot;Modo
                  do desenvolvedor&quot;, clique em &quot;Carregar sem compactação&quot; e escolha a pasta.
                </li>
                <li className="pl-1">Abra o WhatsApp Web e entre com o número da clínica (QR code no celular).</li>
                <li className="pl-1">Gere o código abaixo, clique no ícone do MED.IA no Chrome e digite o código.</li>
              </ol>
              <Form
                action={createPairCode}
                submit={extension ? "Gerar código para reconectar" : "Gerar código"}
                variant="secondary"
              >
                {null}
              </Form>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
