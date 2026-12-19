/**
 * SubscriptionGuard
 *
 * Wraps the main content area. If the school's subscription is "suspended",
 * renders a full-page block instead of the children.
 *
 * Integrated in DashboardLayout.tsx around the <main> tag.
 * Students, parents, super_admin, and outreach_officers bypass this guard.
 */

import type { ReactNode } from "react";
import { ShieldOff, MessageCircle, Phone } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { useAuth } from "@/lib/auth";

const BYPASS_ROLES = new Set([
  "super_admin",
  "outreach_officer",
  "student",
  "parent",
]);

export default function SubscriptionGuard({
  children,
}: {
  children: ReactNode;
}) {
  const { role } = useAuth();
  const { isSuspended, isLoading } = useSubscription();

  if (
    isLoading ||
    !role ||
    BYPASS_ROLES.has(role) ||
    !isSuspended
  ) {
    return <>{children}</>;
  }

  const subscriptionPath =
    role === "instructor"
      ? "/instructor/subscription"
      : "/admin/subscription";

  return (
    <div className="flex min-h-[65vh] flex-col items-center justify-center px-4 py-16 text-center">

      <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
        <ShieldOff className="h-9 w-9 text-red-600 dark:text-red-400" />
      </div>

      <h1 className="mb-2 text-2xl font-bold tracking-tight">
        Account Suspended
      </h1>

      <p className="mb-6 max-w-md text-sm leading-relaxed text-muted-foreground">
        Access to your school's portal has been temporarily disabled
        because its subscription requires attention. Contact the
        outreach officer assigned to your school for renewal assistance.
        If you cannot reach the officer, contact the Academia HQ administrator.
      </p>

      <div className="flex w-full max-w-sm flex-col gap-3 sm:flex-row">

        <a
          href={subscriptionPath}
          className="inline-flex flex-1 items-center justify-center border px-5 py-3 text-sm font-semibold hover:bg-accent"
        >
          Subscription Help
        </a>

        <a
          href="https://wa.me/2349039580317"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-2 bg-green-600 px-5 py-3 text-sm font-semibold text-white hover:bg-green-700"
        >
          <MessageCircle className="h-4 w-4" />
          WhatsApp Admin
        </a>

      </div>

      <a
        href="tel:+2349039580317"
        className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary underline underline-offset-4"
      >
        <Phone className="h-4 w-4" />
        Call 09039580317
      </a>

    </div>
  );
}
