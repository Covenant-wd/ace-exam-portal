
import { ReactNode, useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import academiaLogo from "@/assets/academia-hq-logo.png";
import { LogOut, Menu, School, Users, Briefcase, CreditCard, ClipboardList, ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

const links = [
  { to: "/super-admin", label: "Schools", icon: School, badgeKey: null },
  { to: "/super-admin/registration-requests", label: "Registration Requests", icon: ClipboardCheck, badgeKey: "registrations" },
  { to: "/super-admin/subscriptions", label: "Payment History", icon: CreditCard, badgeKey: null },
  { to: "/super-admin/users", label: "All Users", icon: Users, badgeKey: null },
  { to: "/super-admin/outreach-officers", label: "Outreach Officers", icon: Briefcase, badgeKey: null },
  { to: "/super-admin/implementation-requests", label: "Implementation Requests", icon: ClipboardList, badgeKey: null },
];

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  const { signOut, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);

  useEffect(() => {
    async function fetchPendingCount() {
      const { count } = await (supabase as any)
        .from("school_registration_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");

      if (count !== null) setPendingRegistrations(count);
    }

    fetchPendingCount();

    const interval = setInterval(fetchPendingCount, 60_000);
    return () => clearInterval(interval);
  }, []);

  const badgeCounts: Record<string, number> = {
    registrations: pendingRegistrations,
  };

  const activePage = links.find(link => link.to === location.pathname);

  const handleSignOut = async () => {
    await signOut();
    navigate("/super-admin/login");
  };

  return (
    <div className="flex h-screen min-h-0 [height:100dvh] overflow-hidden bg-[#F4F1E9] text-[#202724]">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-[#171C20]/55 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[272px] min-h-0 flex-col overflow-y-auto overscroll-y-auto touch-pan-y border-r border-white/10 bg-[#171C20] text-[#F4F1E9] transition-transform lg:static lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="shrink-0 border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-3">
            <img
              src={academiaLogo}
              alt="Academia HQ"
              className="h-12 w-12 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="font-semibold leading-tight tracking-tight">Academia HQ</p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-white/50">
                Platform office
              </p>
            </div>
          </div>
        </div>

        <nav
          aria-label="Super Admin"
          className="flex-1 space-y-1 px-3 py-5"
        >
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">
            Workspace
          </p>

          {links.map((link) => {
            const active = location.pathname === link.to;
            const badgeCount = link.badgeKey
              ? (badgeCounts[link.badgeKey] ?? 0)
              : 0;

            return (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 border-l-2 px-3 py-3 text-[13px] font-medium transition-colors",
                  active
                    ? "border-[#C16A4B] bg-white/[0.07] text-white"
                    : "border-transparent text-white/65 hover:border-white/20 hover:bg-white/[0.04] hover:text-white"
                )}
              >
                <link.icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-[#E29A7B]" : "text-white/45"
                  )}
                />

                <span className="flex-1">{link.label}</span>

                {badgeCount > 0 && (
                  <span className="min-w-5 border border-[#E29A7B]/40 px-1.5 py-0.5 text-center text-[10px] font-semibold tabular-nums text-[#F0B49A]">
                    {badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-4">
          <p className="mb-3 truncate text-xs text-white/55">
            {user?.email}
          </p>

          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start rounded-none text-white/70 hover:bg-white/[0.06] hover:text-white"
            onClick={handleSignOut}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden">
        <header className="flex min-h-[68px] shrink-0 items-center gap-4 border-b border-[#D7D2C8] bg-[#F4F1E9] px-4 sm:px-6 lg:px-9">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open navigation"
            className="shrink-0 rounded-none text-[#202724] hover:bg-[#E9E4DA] lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-[#68716C]">
              Academia HQ <span className="px-1 text-[#C16A4B]">/</span>{" "}
              {activePage?.label ?? "Platform"}
            </p>
          </div>

          <div className="hidden items-center border-l border-[#D7D2C8] pl-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#68716C] sm:flex">
            Super Admin
          </div>
        </header>

        <main className="min-w-0 min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-auto p-4 sm:p-6 lg:p-9">
          <div className="mx-auto w-full max-w-[1500px]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
