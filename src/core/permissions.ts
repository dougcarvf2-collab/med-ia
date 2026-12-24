/** "admin" é o papel antigo de Administrador: continua valendo para quem já tem, até ser classificado pelo admin master. */
export type Role = "owner" | "admin" | "doctor" | "attendant";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Responsável",
  admin: "Administrador",
  doctor: "Médico",
  attendant: "Atendente",
};

/**
 * Mapa único de permissões. Novos módulos acrescentam linhas aqui, em um só lugar.
 * O médico vê só o que é dele (agenda, conversas e contatos): quem limita é o RLS, na migração 0013.
 */
const PERMISSIONS = {
  "dashboard:view": ["owner", "admin", "doctor", "attendant"],
  "team:view": ["owner", "admin", "attendant"],
  "team:manage": ["owner", "admin"],
  "settings:edit": ["owner", "admin"],
  "crm:view": ["owner", "admin", "doctor", "attendant"],
  "crm:edit": ["owner", "admin", "attendant"],
  "crm:delete": ["owner", "admin"],
  "inbox:view": ["owner", "admin", "doctor", "attendant"],
  "inbox:assign": ["owner", "admin", "attendant"],
  "inbox:reply": ["owner", "admin", "doctor", "attendant"],
  /** Apaga a conversa para toda a clínica, sem volta. */
  "inbox:delete": ["owner", "admin"],
  "whatsapp:manage": ["owner", "admin"],
  "agenda:view": ["owner", "admin", "doctor", "attendant"],
  "agenda:edit": ["owner", "admin", "attendant"],
  "campaigns:manage": ["owner", "admin"],
  "automations:manage": ["owner", "admin"],
  "ai:manage": ["owner", "admin"],
  /** LGPD: cópia dos dados do contato e prazo de guarda. A exclusão usa crm:delete. */
  "privacy:manage": ["owner", "admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Quem pode dar qual papel na tela de equipe. Só o Alpha põe outro responsável, nas clínicas da conta dele. */
export function assignableRoles(actor: Role, alpha = false): Role[] {
  if (alpha) return ["owner", "doctor", "attendant"];
  if (actor === "owner" || actor === "admin") return ["doctor", "attendant"];
  return [];
}

/** Quem pode remover ou gerar link de acesso para quem: só para quem está abaixo na hierarquia. */
export function managesRole(actor: Role, target: Role, alpha = false): boolean {
  return assignableRoles(actor, alpha).includes(target) || (target === "admin" && (alpha || actor === "owner"));
}

/** Os limites também valem no banco (migração 0013). `clinics`: quantas a conta pode ter ativas. */
export const PLANS = {
  start: { label: "Start", seats: 2, clinics: 1, ai: false },
  premium: { label: "Premium", seats: 5, clinics: 1, ai: true },
  alpha: { label: "Alpha", seats: 5, clinics: Infinity, ai: true },
} as const;
export type Plan = keyof typeof PLANS;
export const PLAN_KEYS = Object.keys(PLANS) as Plan[];
