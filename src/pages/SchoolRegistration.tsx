import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import academiaLogo from "@/assets/academia-hq-logo.png";
import { toast } from "sonner";
import {
  Loader2, CheckCircle2, AlertCircle,
  XCircle, Clock, Search, ArrowLeft,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LEGAL_VERSION } from "@/lib/legalContent";
import { sendRequestNotificationEmail } from "@/lib/email";

// ── Status check helper ───────────────────────────────────────────────────────
const STATUS_CONFIG = {
  pending:  { label: "Under Review",  icon: Clock,        className: "border-[#C16A4B]/30 bg-[#F4F1E9] text-[#9F5038]" },
  approved: { label: "Approved",      icon: CheckCircle2, className: "border-[#D7D2C8] bg-[#F4F1E9] text-[#202724]" },
  rejected: { label: "Rejected",      icon: XCircle,      className: "border-[#D7D2C8] bg-white text-[#68716C]" },
};
const UUID_REFERENCE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface StatusResult {
  id: string;
  status: string;
  school_name: string;
  rejection_reason: string | null;
  requested_at: string;
  reviewed_at: string | null;
}

export default function SchoolRegistration() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"register" | "status">("register");
  const [step, setStep] = useState<"form" | "success">("form");
  const [loading, setLoading] = useState(false);

  // Registration form state
  const [formData, setFormData] = useState({
    email: "",
    school_name: "",
    contact_person: "",
    phone: "",
    address: "",
    website: "",
  });

  // The school must accept the Terms and Privacy Policy before it can submit
  const [acceptedLegal, setAcceptedLegal] = useState(false);

  // Status check state
  const [statusEmail, setStatusEmail] = useState("");
  const [statusReference, setStatusReference] = useState("");
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusResult, setStatusResult] = useState<StatusResult | null>(null);
  const [statusChecked, setStatusChecked] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (!formData.email.trim() || !formData.school_name.trim() || !formData.contact_person.trim()) {
        toast.error("Please fill in all required fields");
        setLoading(false);
        return;
      }

      if (!acceptedLegal) {
        toast.error("Please accept the Terms and Conditions and Privacy Policy to continue");
        setLoading(false);
        return;
      }

      const email    = formData.email.trim().toLowerCase();
      const schoolName     = formData.school_name.trim();
      const contactPerson  = formData.contact_person.trim();
      const requestId = crypto.randomUUID();

      // ── Step 1: Check for duplicate email directly via the DB client.
      // The RLS policy allows unauthenticated SELECT only by matching email in
      // auth.users, so an anonymous user can't read others' rows. We use the
      // service-role-equivalent path by relying on the edge function for this
      // only as a fallback — the primary duplicate check is here using maybeSingle()
      // which returns null (not an error) when no row exists.
      // The anon key can read rows where the RLS policy passes. Since the policy
      // for SELECT is "email = (auth.users where id = auth.uid())" and the user
      // is unauthenticated, auth.uid() is null → the SELECT RLS won't match.
      // BUT — there's also the super_admin policy. Neither applies here.
      // So we skip the client-side check and rely on the DB unique constraint / edge fn.

      // ── Step 2: Insert directly via the Supabase client (anon key).
      // RLS policy "Schools can insert their registration" has WITH CHECK (true),
      // meaning any caller — including unauthenticated — can INSERT. This avoids
      // calling the edge function entirely for the core submission, which was
      // causing FunctionsFetchError (CORS preflight failure when function is not
      // yet deployed or during cold starts on a brand-new Supabase project).
      const { error: insertError } = await (supabase as any)
        .from("school_registration_requests")
        .insert({
          id: requestId,
          email,
          school_name:    schoolName,
          contact_person: contactPerson,
          phone:   formData.phone?.trim()   || null,
          address: formData.address?.trim() || null,
          website: formData.website?.trim() || null,
          status: "pending",
          // Proof of consent — the database rejects registrations without these
          terms_accepted_at: new Date().toISOString(),
          legal_version: LEGAL_VERSION,
        });
        // NOTE: No .select() here — the SELECT RLS policies block unauthenticated
        // users from reading back rows. PostgREST translates .select() into an
        // INSERT...RETURNING clause, and a blocked RETURNING is reported by
        // PostgREST as "new row violates row-level security policy". We don't
        // need the returned ID for anything, so simply omit .select().

      if (insertError) {
        // PostgreSQL unique violation on email column
        if (insertError.code === "23505") {
          toast.error("A registration request with this email already exists. Use the 'Check Status' tab to see its current status.");
          setLoading(false);
          return;
        }
        console.error("Insert error:", insertError);
        toast.error(insertError.message || "Registration failed. Please try again.");
        setLoading(false);
        return;
      }

      try {
        const sent = await sendRequestNotificationEmail({
          requestType: "school_registration",
          requestId,
          schoolName,
          contactName: contactPerson,
          email,
          phone: formData.phone?.trim() || undefined,
          address: formData.address?.trim() || undefined,
          website: formData.website?.trim() || undefined,
          submittedAt: new Date().toISOString(),
        });
        if (!sent) {
          console.error("[SchoolRegistration] Admin request notification failed for:", requestId);
        }
      } catch (emailError) {
        console.error("[SchoolRegistration] Admin request notification threw:", emailError);
      }

      // This call remains dedicated to the registrant confirmation email.
      supabase.functions
        .invoke("handle-school-registration", {
          body: { ...formData, request_id: requestId, _notify_only: true },
        })
        .catch((err) => {
          // Silently swallow — registration already succeeded above.
          console.warn("[SchoolRegistration] Email notification invoke failed (non-critical):", err?.message);
        });

      toast.success("Registration submitted successfully! We'll review your application within 24–48 hours.");
      setAcceptedLegal(false);
      setStep("success");
    } catch (error: any) {
      console.error("Registration error:", error);
      toast.error(error.message || "An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };


  const handleStatusCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusEmail.trim()) return;
    const reference = statusReference.trim();
    if (!UUID_REFERENCE_PATTERN.test(reference)) {
      toast.error("Enter the full registration reference from your confirmation email.");
      return;
    }

    setStatusLoading(true);
    setStatusChecked(false);
    setStatusResult(null);

    try {
      const { data, error } = await (supabase as any).rpc(
        "lookup_school_registration_status",
        {
          p_email: statusEmail.trim(),
          p_reference: reference.toLowerCase(),
        },
      );

      if (error) throw error;
      setStatusResult(Array.isArray(data) ? data[0] ?? null : null);
      setStatusChecked(true);
    } catch (err: any) {
      console.error("[SchoolRegistration] Status lookup failed:", err);
      if (err?.code === "PGRST202") {
        toast.error("Status checking is not available yet. Please contact support.");
      } else {
        toast.error("Failed to check status. Please try again.");
      }
    } finally {
      setStatusLoading(false);
    }
  };

  // ── Success screen ────────────────────────────────────────────────────────
  if (step === "success") {
    return (
      <main className="min-h-screen bg-[#F4F1E9] px-4 py-8 text-[#202724] sm:px-6 sm:py-12">
        <div className="mx-auto w-full max-w-3xl">
          <div className="mb-8 flex items-center gap-3">
            <img src={academiaLogo} alt="Academia HQ" className="h-11 w-11 shrink-0 object-contain" />
            <div>
              <p className="font-semibold tracking-tight">Academia HQ</p>
              <p className="text-xs text-[#68716C]">School registration</p>
            </div>
          </div>
          <Card className="rounded-sm border-[#D7D2C8] bg-white shadow-none">
            <CardContent className="p-5 sm:p-8 lg:p-10">
              <div className="mb-7 flex items-start gap-4 border-b border-[#D7D2C8] pb-6">
                <CheckCircle2 className="mt-1 h-6 w-6 shrink-0 text-[#C16A4B]" />
                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C16A4B]">Application received</p>
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Registration submitted</h1>
                  <p className="mt-2 text-sm leading-6 text-[#68716C]">
                    Thank you for registering <strong className="text-[#202724]">{formData.school_name}</strong>. We’ve received your application.
                  </p>
                </div>
              </div>

              <div className="grid gap-7 sm:grid-cols-2">
                <section>
                  <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#68716C]">What happens next</h2>
                  <ol className="space-y-2 text-sm leading-5 text-[#202724]">
                    <li>01 <span className="ml-2">Our team reviews your application</span></li>
                    <li>02 <span className="ml-2">We email you with the decision</span></li>
                    <li>03 <span className="ml-2">Approved schools receive admin access</span></li>
                  </ol>
                </section>
                <div className="border-l-2 border-[#C16A4B] bg-[#F4F1E9]/70 p-4">
                  <div className="flex gap-3">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C16A4B]" />
                    <p className="text-sm leading-5 text-[#68716C]">
                      Review usually takes <strong className="text-[#202724]">24–48 hours</strong>. Updates will be sent to {formData.email}.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-col gap-3 border-t border-[#D7D2C8] pt-6 sm:flex-row">
                <Button
                  variant="outline"
                  onClick={() => { setStep("form"); setActiveTab("status"); setStatusEmail(formData.email); }}
                  className="min-h-11 w-full rounded-sm border-[#D7D2C8] bg-white text-[#202724] hover:bg-[#F4F1E9] sm:w-auto"
                >
                  <Search className="mr-2 h-4 w-4" />
                  Check application status
                </Button>
                <Button onClick={() => navigate("/")} className="min-h-11 w-full rounded-sm bg-[#202724] text-white hover:bg-[#171C20] sm:w-auto">
                  Return to Home
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#F4F1E9] px-4 py-5 text-[#202724] sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto w-full max-w-6xl">
        <header className="mb-8 flex items-center justify-between border-b border-[#D7D2C8] pb-4 sm:mb-10">
          <div className="flex min-w-0 items-center gap-3">
            <img src={academiaLogo} alt="Academia HQ" className="h-10 w-10 shrink-0 object-contain sm:h-12 sm:w-12" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight sm:text-base">Academia HQ</p>
              <p className="text-[10px] uppercase tracking-[0.16em] text-[#68716C]">School registration</p>
            </div>
          </div>
          <Link to="/" className="inline-flex shrink-0 items-center gap-1.5 py-2 pl-2 text-xs font-medium text-[#68716C] transition-colors hover:text-[#202724] sm:text-sm">
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back to home</span>
            <span className="sm:hidden">Home</span>
          </Link>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-12">
          <aside className="lg:sticky lg:top-8">
            <h1 className="max-w-xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-[2.75rem]">
            Register Your School
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-[#68716C] sm:text-base sm:leading-7">
              Tell us a little about your school. Our team will review your application and help you take the next step with Academia HQ.
            </p>
            <div className="mt-6 border-y border-[#D7D2C8] py-4 sm:mt-8">
              <div className="pr-3">
                <p className="text-xs font-semibold text-[#202724]">24–48 hours</p>
                <p className="mt-1 text-[11px] leading-4 text-[#68716C]">Typical review time</p>
              </div>
            </div>
          </aside>

          <section aria-label="School registration form" className="min-w-0">
            <Card className="rounded-sm border-[#D7D2C8] bg-white shadow-none">
              <CardHeader className="border-b border-[#D7D2C8] px-4 py-5 sm:px-6 lg:px-8">
                <div className="flex flex-col gap-1">
                  <CardDescription className="text-sm text-[#68716C]">Complete the details below to submit an application.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
                <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "register" | "status")}>
                  <TabsList className="mb-6 grid h-11 w-full grid-cols-2 rounded-sm bg-[#F4F1E9] p-1">
                    <TabsTrigger value="register" className="rounded-sm text-xs data-[state=active]:bg-white data-[state=active]:text-[#202724] data-[state=active]:shadow-none sm:text-sm">Register School</TabsTrigger>
                    <TabsTrigger value="status" className="rounded-sm text-xs data-[state=active]:bg-white data-[state=active]:text-[#202724] data-[state=active]:shadow-none sm:text-sm">Check Status</TabsTrigger>
                  </TabsList>

                  <TabsContent value="register">
                    <form onSubmit={handleSubmit} className="space-y-6">
                      <fieldset className="space-y-4">
                        <legend className="mb-3 w-full border-b border-[#D7D2C8] pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#68716C]">School information</legend>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="school_name">School Name <span className="text-[#C16A4B]">*</span></Label>
                            <Input id="school_name" name="school_name" value={formData.school_name} onChange={handleChange} placeholder="e.g., Excellent Academy" required className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm" />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="website">School Website (optional)</Label>
                            <Input id="website" name="website" type="url" value={formData.website} onChange={handleChange} placeholder="https://yourschool.com" className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm" />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="address">School Address</Label>
                            <Input id="address" name="address" value={formData.address} onChange={handleChange} placeholder="123 Education Street, Lagos" className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm" />
                          </div>
                        </div>
                      </fieldset>

                      <fieldset className="space-y-4">
                        <legend className="mb-3 w-full border-b border-[#D7D2C8] pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#68716C]">Primary contact</legend>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="contact_person">Contact Person <span className="text-[#C16A4B]">*</span></Label>
                            <Input id="contact_person" name="contact_person" value={formData.contact_person} onChange={handleChange} placeholder="e.g., John Doe" required className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm" />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="phone">Phone Number</Label>
                            <Input id="phone" name="phone" type="tel" value={formData.phone} onChange={handleChange} placeholder="+234-903-958-0317" className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm" />
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="email">Email Address <span className="text-[#C16A4B]">*</span></Label>
                            <Input id="email" name="email" type="email" value={formData.email} onChange={handleChange} placeholder="principal@school.com" required className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm" />
                            <p className="text-xs leading-5 text-[#68716C]">We’ll send application updates to this email.</p>
                          </div>
                        </div>
                      </fieldset>

                      <div className="border-l-2 border-[#C16A4B] bg-[#F4F1E9]/70 px-4 py-3 text-xs leading-5 text-[#68716C]">
                        Applications are reviewed by our team, usually within 24–48 hours. If approved, you’ll receive the information needed to set up your school.
                      </div>

                      <div className="flex items-start gap-3 border-t border-[#D7D2C8] pt-4">
                        <Checkbox
                          id="accept_legal"
                          checked={acceptedLegal}
                          onCheckedChange={(checked) => setAcceptedLegal(checked === true)}
                          aria-required="true"
                          className="mt-1"
                        />
                        <div className="space-y-1">
                          <Label htmlFor="accept_legal" className="cursor-pointer text-sm font-normal leading-6 text-[#202724]">
                            I have read and agree to the{" "}
                            <Link to="/terms-and-conditions" target="_blank" rel="noopener noreferrer" className="font-medium text-[#9F5038] underline underline-offset-2">Terms and Conditions</Link>
                            {" "}and the{" "}
                            <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-medium text-[#9F5038] underline underline-offset-2">Privacy Policy</Link>
                            {" "}on behalf of my school. <span className="text-[#C16A4B]">*</span>
                          </Label>
                          <p className="text-xs leading-5 text-[#68716C]">The documents open in a new tab, so your form stays here.</p>
                        </div>
                      </div>

                      <Button type="submit" disabled={loading || !acceptedLegal} className="min-h-12 w-full rounded-sm bg-[#202724] text-white hover:bg-[#171C20]" size="lg">
                        {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting…</> : "Submit Registration"}
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="status">
                    <form onSubmit={handleStatusCheck} className="space-y-5">
                      <div className="space-y-2">
                        <Label htmlFor="status-email">Email Address Used to Register</Label>
                        <Input
                          id="status-email"
                          type="email"
                          value={statusEmail}
                          onChange={e => setStatusEmail(e.target.value)}
                          placeholder="principal@school.com"
                          required
                          className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="status-reference">Registration Reference</Label>
                        <Input
                          id="status-reference"
                          type="text"
                          value={statusReference}
                          onChange={e => setStatusReference(e.target.value)}
                          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                          autoComplete="off"
                          required
                          className="min-h-11 rounded-sm border-[#D7D2C8] bg-white text-base focus-visible:ring-[#C16A4B] sm:text-sm"
                        />
                      </div>

                      <p className="text-sm leading-5 text-[#68716C]">
                        If your earlier confirmation did not include a reference, email{" "}
                        <a className="underline" href="mailto:support@academiahq.pro">support@academiahq.pro</a>{" "}
                        from your registered address and include your school name to request it.
                      </p>

                      <Button type="submit" disabled={statusLoading} className="min-h-12 w-full rounded-sm bg-[#202724] text-white hover:bg-[#171C20]">
                        {statusLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Checking…</> : <><Search className="mr-2 h-4 w-4" />Check Status</>}
                      </Button>
                    </form>

                    {statusChecked && (
                      <div className="mt-6 border-t border-[#D7D2C8] pt-5">
                        {statusResult ? (
                          <StatusCard result={statusResult} />
                        ) : (
                          <div className="border border-dashed border-[#D7D2C8] p-5 text-center">
                            <p className="text-sm text-[#68716C]">No registration found for this email address.</p>
                            <Button variant="link" size="sm" className="mt-1 text-[#9F5038]" onClick={() => setActiveTab("register")}>
                              Submit a new registration
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </main>
  );
}

// ── Status result card ────────────────────────────────────────────────────────
function StatusCard({ result }: { result: StatusResult }) {
  const cfg = STATUS_CONFIG[result.status as keyof typeof STATUS_CONFIG] ?? {
    label: result.status,
    icon: AlertCircle,
    className: "border-[#D7D2C8] bg-white text-[#68716C]",
  };
  const Icon = cfg.icon;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{result.school_name}</h3>
        <Badge variant="outline" className={`gap-1.5 font-medium ${cfg.className}`}>
          <Icon className="h-3 w-3" />
          {cfg.label}
        </Badge>
      </div>

      <div className="text-xs text-muted-foreground space-y-1">
        <p>Reference: {result.id.slice(0, 8).toUpperCase()}</p>
        <p>Submitted: {new Date(result.requested_at).toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" })}</p>
        {result.reviewed_at && (
          <p>Reviewed: {new Date(result.reviewed_at).toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" })}</p>
        )}
      </div>

      {result.status === "pending" && (
        <div className="flex gap-2 border-l-2 border-[#C16A4B] bg-[#F4F1E9]/70 p-3">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#C16A4B]" />
          <p className="text-sm text-[#68716C]">Your application is currently being reviewed. We’ll notify you by email once a decision is made.</p>
        </div>
      )}

      {result.status === "approved" && (
        <div className="flex gap-2 border-l-2 border-[#68716C] bg-[#F4F1E9]/70 p-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#68716C]" />
          <p className="text-sm text-[#202724]">Your school has been approved! Check your email for login credentials.</p>
        </div>
      )}

      {result.status === "rejected" && (
        <div className="flex gap-2 border-l-2 border-[#D7D2C8] bg-[#F4F1E9]/70 p-3">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#68716C]" />
          <div className="text-sm text-[#68716C]">
            <p className="mb-1 font-medium text-[#202724]">Application not approved.</p>
            {result.rejection_reason && <p>{result.rejection_reason}</p>}
            <p className="mt-1 text-xs opacity-80">Contact support if you believe this is an error.</p>
          </div>
        </div>
      )}

      {!Object.prototype.hasOwnProperty.call(STATUS_CONFIG, result.status) && (
        <p className="text-sm text-[#68716C]">
          Current status: {result.status}. Contact support if you need more information.
        </p>
      )}
    </div>
  );
}
