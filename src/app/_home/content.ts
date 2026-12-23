import type { StaticImageData } from "next/image";
import type { IconName } from "@/shared/ui/icons";
import agenda from "./img/agenda.webp";
import atendimento from "./img/atendimento.webp";
import campanhas from "./img/campanhas.webp";
import contatos from "./img/contatos.webp";

export type Screen = {
  id: string;
  icon: IconName;
  label: string;
  title: string;
  text: string;
  image: StaticImageData;
  alt: string;
};

/** Imagens do próprio sistema, com contatos fictícios. */
export const SCREENS: Screen[] = [
  {
    id: "atendimento",
    icon: "chat",
    label: "Atendimento",
    title: "A equipe toda na mesma conversa",
    text: "Cada conversa do WhatsApp tem um responsável. O histórico fica salvo, mesmo quando muda quem atende.",
    image: atendimento,
    alt: "Tela de atendimento: lista de conversas à esquerda e a conversa com uma paciente à direita",
  },
  {
    id: "contatos",
    icon: "users",
    label: "Contatos",
    title: "Ninguém fica sem retorno",
    text: "Acompanhe cada pessoa por etapa, do primeiro contato à consulta, com etiquetas e origem.",
    image: contatos,
    alt: "Quadro de contatos em colunas: novo, em atendimento, agendado, paciente e inativo",
  },
  {
    id: "agenda",
    icon: "cal",
    label: "Agenda",
    title: "A semana inteira à vista",
    text: "Marque o horário a partir da ficha do contato e veja o que está confirmado e o que ainda espera resposta.",
    image: agenda,
    alt: "Agenda da semana com horários confirmados e aguardando confirmação",
  },
  {
    id: "campanhas",
    icon: "send",
    label: "Campanhas",
    title: "O recado certo para o grupo certo",
    text: "Avise sobre retornos e mudanças da clínica. Quem pede para não receber sai da lista sozinho.",
    image: campanhas,
    alt: "Lista de campanhas com situação e andamento dos envios",
  },
];

export const SOON: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "zap",
    title: "Automações prontas",
    text: "Mensagens para fora do horário, confirmação e retorno: é só ligar e usar.",
  },
  {
    icon: "inbox",
    title: "SDR IA administrativo",
    text: "Responde dúvidas de horário, endereço e convênio e passa para a equipe. Nunca trata de assunto clínico.",
  },
];

export const STEPS = [
  { title: "Criamos a conta da clínica", text: "A equipe MED.IA cadastra a clínica e convida o responsável." },
  { title: "Você conecta o WhatsApp", text: "O número da clínica passa a chegar direto na caixa de atendimento." },
  {
    title: "A equipe entra e atende",
    text: "Secretárias e médicos acompanham as mesmas conversas, contatos e horários.",
  },
];

export const TRUST: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "shield",
    title: "Cada clínica, seus dados",
    text: "Os dados de cada clínica ficam isolados. Só a equipe dela tem acesso.",
  },
  {
    icon: "team",
    title: "Cada pessoa, seu papel",
    text: "Responsável, administradores e atendentes têm permissões controladas no servidor.",
  },
  {
    icon: "alert",
    title: "Clínico fica com o médico",
    text: "O MED.IA cuida do atendimento administrativo. Não é prontuário e não faz diagnóstico nem orientação clínica.",
  },
];

export const PLANS = [
  {
    name: "Start",
    text: "Para o consultório que está organizando o atendimento.",
    items: ["Até 2 usuários", "Atendimento no WhatsApp", "Contatos, etiquetas e histórico"],
  },
  {
    name: "Professional",
    text: "Para a clínica com recepção e mais de um profissional.",
    items: ["Até 5 usuários", "Tudo do Start", "Distribuição de conversas entre a equipe"],
    featured: true,
  },
];

export type Testimonial = { quote: string; name: string; role: string; clinic: string; photo?: StaticImageData };

/**
 * Depoimentos REAIS, com autorização por escrito de quem deu. Enquanto a lista estiver vazia,
 * a seção não aparece na página. Não publicar exemplos nem textos inventados.
 */
export const TESTIMONIALS: Testimonial[] = [];
