import { SourceIcon, type SourceIconName } from "./sourceIcons";
import {
  ArrowUpRight,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Cpu,
  FileText,
  History,
  List,
  LogOut,
  Play,
  Search,
  Share2,
  Shuffle,
  SquareTerminal,
  Star,
  ThumbsUp,
} from "lucide-react";

const icons = {
  external: ArrowUpRight,
  checks: CheckCheck,
  left: ChevronLeft,
  right: ChevronRight,
  clock: Clock,
  code: Code2,
  copy: Copy,
  cpu: Cpu,
  description: FileText,
  history: History,
  list: List,
  logOut: LogOut,
  play: Play,
  search: Search,
  share: Share2,
  shuffle: Shuffle,
  terminal: SquareTerminal,
  star: Star,
  like: ThumbsUp,
};
export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 16,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const sourceNames: Partial<Record<IconName, SourceIconName>> = {
    description: "memo",
    history: "history",
    checks: "cases",
    terminal: "terminal",
  };
  const sourceName = sourceNames[name];
  if (sourceName)
    return (
      <SourceIcon
        name={sourceName}
        width={size}
        height={size}
        className={className}
      />
    );
  const Component = icons[name];
  return (
    <Component
      size={size}
      strokeWidth={1.6}
      className={className}
      aria-hidden="true"
    />
  );
}
