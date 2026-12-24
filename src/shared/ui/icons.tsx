import {
  Bot,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  EllipsisVertical,
  Clock,
  House,
  Inbox,
  type LucideIcon,
  Menu,
  MessageCircle,
  MessageCircleMore,
  MessagesSquare,
  Plus,
  Search,
  Send,
  Settings,
  SquareKanban,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserX,
  Users,
  Zap,
} from "lucide-react";

/** Ícones do sistema (Lucide, traço 1.75), pelo nome usado nas telas. */
const ICONS = {
  home: House,
  bot: Bot,
  users: Users,
  chat: MessageCircle,
  chats: MessagesSquare,
  board: SquareKanban,
  cal: CalendarDays,
  clock: Clock,
  zap: Zap,
  team: UserPlus,
  gear: Settings,
  shield: ShieldCheck,
  search: Search,
  menu: Menu,
  plus: Plus,
  left: ChevronLeft,
  right: ChevronRight,
  check: Check,
  alert: CircleAlert,
  more: EllipsisVertical,
  absent: UserX,
  inbox: Inbox,
  send: Send,
  trash: Trash2,
  wa: MessageCircleMore,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  const Svg = ICONS[name];
  return <Svg size={size} strokeWidth={1.75} className={className} aria-hidden="true" focusable="false" />;
}
