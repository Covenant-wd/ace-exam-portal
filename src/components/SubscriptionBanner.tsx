/**
 * SubscriptionBanner
 *
 * Renders a contextual alert based on the school's subscription status.
 * Renders nothing when status is "active".
 *
 * Placed inside DashboardLayout's <main> area so every admin/instructor
 * page gets it automatically — no per-page code needed.
 */

import { Clock, AlertTriangle, XCircle } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";

export default function SubscriptionBanner() {
  const { status, subscription } = useSubscription();

  if (status === "active") return null;

  const expiryFmt = subscription?.expiryDate
    ? new Date(subscription.expiryDate).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  const daysAbs =
    subscription?.daysUntilExpiry != null
      ? Math.abs(subscription.daysUntilExpiry)
      : null;

  if (status === "grace") {
    return (
      <div className="mb-5 flex items-start gap-3 border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-700/60 dark:bg-amber-900/20">
        <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">
            Subscription requires attention
          </p>

          <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-400/80">
            {expiryFmt
              ? `Your subscription expired on ${expiryFmt}. You have ${daysAbs} grace day(s) left.`
              : "Your subscription has recently expired."}{" "}
            Contact your assigned outreach officer for renewal assistance.
          </p>
        </div>

        <a
          href="/admin/subscription"
          className="shrink-0 px-3 py-2 text-xs font-semibold text-amber-900 underline dark:text-amber-300"
        >
          Get Help
        </a>
      </div>
    );
  }

  if (status === "restricted") {
    return (
      <div className="mb-5 flex items-start gap-3 border border-orange-300 bg-orange-50 px-4 py-3 dark:border-orange-700/60 dark:bg-orange-900/20">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-orange-900 dark:text-orange-300">
            Subscription expired. Restricted access.
          </p>

          <p className="mt-0.5 text-xs text-orange-800/80 dark:text-orange-400/80">
            You can view existing data, but creating exams, adding students,
            and publishing results are disabled. Contact your assigned
            outreach officer to restore full access.
          </p>
        </div>

        <a
          href="/admin/subscription"
          className="shrink-0 px-3 py-2 text-xs font-semibold text-orange-900 underline dark:text-orange-300"
        >
          Get Help
        </a>
      </div>
    );
  }

  return (
    <div className="mb-5 flex items-start gap-3 border border-red-300 bg-red-50 px-4 py-3 dark:border-red-700/60 dark:bg-red-900/20">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-red-900 dark:text-red-300">
          Account suspended
        </p>

        <p className="mt-0.5 text-xs text-red-800/80 dark:text-red-400/80">
          Contact your assigned outreach officer or the Academia HQ
          administrator for assistance.
        </p>
      </div>

      <a
        href="/admin/subscription"
        className="shrink-0 px-3 py-2 text-xs font-semibold text-red-900 underline dark:text-red-300"
      >
        Get Help
      </a>
    </div>
  );
}
