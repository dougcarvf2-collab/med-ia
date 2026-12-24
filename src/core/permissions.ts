export type Role = "owner" | "admin" | "attendant";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Responsável",
  admin: "Administrador",
  attendant: "Atendente",
};

/** Mapa único de permissões. Novos módulos acrescentam linhas aqui, em um só lugar. */
const PERMISSIONS = {
  "dashboard:view": ["owner", "admin", "attendant"],
  "team:view": ["owner", "admin", "attendant"],
  "team:manage": ["owner", "admin"],
  "settings:edit": ["owner", "admin"],
  "crm:view": ["owner", "admin", "attendant"],
  "crm:edit": ["owner", "admin", "attendant"],
  "crm:delete": ["owner", "admin"],
  "inbox:view": ["owner", "admin", "attendant"],
  "inbox:reply": ["owner", "admin", "attendant"],
  "whatsapp:manage": ["owner", "admin"],
  "agenda:view": ["owner", "admin", "attendant"],
  "agenda:edit": ["owner", "admin", "attendant"],
  "campaigns:manage": ["owner", "admin"],
  "ai:manage": ["owner", "admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Quem pode atribuir qual papel: ninguém cria um "owner" pela tela de equipe. */
export function assignableRoles(actor: Role): Role[] {
  if (actor === "owner") return ["admin", "attendant"];
  if (actor === "admin") return ["attendant"];
  return [];
}

export const PLAN_SEATS = { start: 2, professional: 5 } as const;
export type Plan = keyof typeof PLAN_SEATS;
