
import { ArrowLeft, MessageCircle, Phone, UserRound } from "lucide-react";
import { Link } from "react-router-dom";

const ADMIN_PHONE = "09039580317";

export default function SubscriptionHelp() {
  return (
    <main className="min-h-screen bg-background px-4 py-10 text-foreground sm:py-16">
      <div className="mx-auto w-full max-w-2xl">

        <Link
          to="/admin"
          className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to school portal
        </Link>

        <div className="border-b pb-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-primary">
            Academia HQ
          </p>

          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Subscription Assistance
          </h1>

          <p className="mt-3 max-w-xl leading-7 text-muted-foreground">
            To renew your school's subscription or restore restricted access,
            please contact the Academia HQ outreach officer assigned to your
            school. The officer will guide you through the renewal process
            and payment confirmation.
          </p>
        </div>

        <section className="border-b py-7">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-muted">
              <UserRound className="h-5 w-5" />
            </div>

            <div>
              <h2 className="font-semibold">
                Your assigned outreach officer
              </h2>

              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Contact the outreach officer assigned to your school for
                subscription renewal instructions and payment confirmation.
              </p>
            </div>
          </div>
        </section>

        <section className="py-7">
          <h2 className="font-semibold">
            Need help from the administrator?
          </h2>

          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            If you cannot reach your assigned outreach officer, contact
            the Academia HQ administrator on WhatsApp or by phone.
          </p>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <a
              href="https://wa.me/2349039580317"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 bg-green-600 px-5 py-3 text-sm font-semibold text-white hover:bg-green-700"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp {ADMIN_PHONE}
            </a>

            <a
              href="tel:+2349039580317"
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 border px-5 py-3 text-sm font-semibold hover:bg-accent"
            >
              <Phone className="h-4 w-4" />
              Call {ADMIN_PHONE}
            </a>
          </div>
        </section>

        <p className="border-t pt-5 text-xs leading-5 text-muted-foreground">
          Please have your school's name and registered administrator
          details ready when contacting the team. Your school data
          remains in the system while subscription access is being reviewed.
        </p>
      </div>
    </main>
  );
}
