import {
  Activity, Calendar, CircleDollarSign, Gift, MessageCircle, Package,
  Receipt, ScrollText, Target, Trophy, Users,
} from "lucide-react";
import { Logo } from "./Logo";

export const PAGES = [
  { name: "Patrons", icon: Users },
  { name: "Activity", icon: Activity },
  { name: "Revenue", icon: CircleDollarSign },
  { name: "Accounting", icon: Receipt },
  { name: "Rewards", icon: Gift },
  { name: "Fulfilment", icon: Package, badge: 23 },
  { name: "Scroll", icon: ScrollText },
  { name: "Picker", icon: Target },
  { name: "Events", icon: Calendar },
  { name: "Discord", icon: MessageCircle, badge: 14 },
  { name: "Landmarks", icon: Trophy, badge: 20 },
] as const;

export function Sidebar({ page, onPick, onLogo }: {
  page: string;
  onPick: (name: string) => void;
  onLogo?: () => void;
}) {
  return (
    <aside className="flex w-52 shrink-0 flex-col border-r border-line bg-card">
      <button onClick={onLogo} title="About Medici"
        className="flex items-center gap-3 px-4 pb-5 pt-5 text-left">
        <Logo />
        <div className="leading-tight">
          <div className="text-lg font-bold tracking-tight">Medici</div>
          <div className="text-[11px] italic text-ink-muted">Patron Master</div>
        </div>
      </button>
      <nav className="flex-1 space-y-0.5 px-2">
        {PAGES.map(({ name, icon: Icon, ...rest }) => {
          const active = page === name;
          const badge = "badge" in rest ? rest.badge : undefined;
          return (
            <button
              key={name}
              onClick={() => onPick(name)}
              className={
                "group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors " +
                (active
                  ? "bg-accent-soft font-semibold text-accent"
                  : "text-ink hover:bg-shell")
              }
            >
              <Icon size={17} strokeWidth={active ? 2.4 : 2} />
              <span className="flex-1 text-left">{name}</span>
              {badge ? (
                <span
                  className={
                    "rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold " +
                    (active
                      ? "bg-accent text-white"
                      : "bg-accent-soft text-accent")
                  }
                >
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
