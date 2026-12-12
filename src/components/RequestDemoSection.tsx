import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { sendImplementationConfirmationEmail } from "@/lib/email";
import {
  Building2, User, Phone, Mail, GraduationCap, Users, MapPin,
  MessageSquare, CheckCircle2, Loader2, ChevronDown, CalendarCheck,
  HeadphonesIcon, MonitorSmartphone, BookOpenCheck,
  BadgeCheck, ArrowRight, Sparkles,
} from "lucide-react";

// ─── Constants ──────────────────────────────────────────────────────────────

const SERVICES = [
  { id: "cbt",        label: "CBT Setup",                    icon: MonitorSmartphone },
  { id: "sms",        label: "School Management System",     icon: Building2         },
  { id: "results",    label: "Result Automation",            icon: BookOpenCheck     },
  { id: "fees",       label: "Fee Management",               icon: BadgeCheck        },
  { id: "full",       label: "Full School Digitization",     icon: Sparkles          },
  { id: "training",   label: "Staff Training",               icon: HeadphonesIcon    },
];

const SCHOOL_TYPES = [
  { label: "Primary/Secondary", value: "Academy" },
  { label: "College", value: "College" },
  { label: "University", value: "University" },
  { label: "Other", value: "Other" },
];

const STUDENT_RANGES = [
  "Under 100", "100 – 300", "300 – 600", "600 – 1,000",
  "1,000 – 3,000", "3,000+",
];

const spring = { type: "spring" as const, stiffness: 380, damping: 28 };

// ─── Form field wrapper ──────────────────────────────────────────────────────

function Field({
  label, required, error, children,
}: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-[#202724]">
        {label}
        {required && <span className="ml-1 text-[#C16A4B]">*</span>}
      </label>
      {children}
      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="text-xs text-red-500 font-medium"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

// Shared input class
const inputCls =
  "w-full rounded-sm border border-[#D7D2C8] bg-white px-4 py-3 text-sm text-[#202724] placeholder:text-[#68716C] " +
  "focus:outline-none focus:ring-2 focus:ring-[#C16A4B]/25 focus:border-[#C16A4B] transition-colors duration-150";

// ─── Main section ────────────────────────────────────────────────────────────

type RequestMode = "combined" | "demo" | "implementation";

export default function RequestDemoSection({
  mode = "combined",
}: {
  mode?: RequestMode;
}) {
  // Form state
  const [schoolName,   setSchoolName]   = useState("");
  const [contactName,  setContactName]  = useState("");
  const [phone,        setPhone]        = useState("");
  const [email,        setEmail]        = useState("");
  const [schoolType,   setSchoolType]   = useState("");
  const [studentCount, setStudentCount] = useState("");
  const [location,     setLocation]     = useState("");
  const [services,      setServices]      = useState<string[]>(() => mode === "demo" ? ["Product Demo"] : []);
  const [message,      setMessage]      = useState("");
  const [bookVisit,    setBookVisit]    = useState(mode !== "combined");

  const [errors,       setErrors]       = useState<Record<string, string>>({});
  const [submitting,   setSubmitting]   = useState(false);
  const [submitted,    setSubmitted]    = useState(false);
  const [submitError,  setSubmitError]  = useState("");

  const formRef = useRef<HTMLDivElement>(null);

  // ── Validation ─────────────────────────────────────────────────────────────

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!schoolName.trim())   e.schoolName   = "School name is required.";
    if (!contactName.trim())  e.contactName  = "Contact person is required.";
    if (!phone.trim())        e.phone        = "Phone number is required.";
    if (!email.trim())        e.email        = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                              e.email        = "Enter a valid email address.";
    if (!schoolType)          e.schoolType   = "Please select a school type.";
    if (!studentCount)        e.studentCount = "Please select student range.";
    if (!location.trim())     e.location     = "Location is required.";
    if (mode !== "demo" && services.length === 0) e.services = "Select at least one service.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  // ── Submit ──────────────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) {
      // Scroll to first error
      formRef.current?.querySelector("[data-error]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    const normalizedEmail = email.trim().toLowerCase();
    const requestServices = mode === "implementation"
      ? ["Implementation", ...services]
      : services;
    const requestBookVisit = mode === "combined" ? bookVisit : true;

    try {
      // 1. Server-side rate limit check
      const { data: allowed, error: rateLimitError } = await supabase.rpc("check_impl_request_rate_limit", {
        p_email: normalizedEmail,
      });
      if (rateLimitError) {
        console.error("[RequestDemo] Rate limit check failed:", rateLimitError);
        setSubmitError("We couldn't check recent requests for this email right now. Please try again shortly.");
        return;
      }
      if (allowed === false) {
        setSubmitError("A request using this email address was submitted in the past hour. Please try again later.");
        return;
      }
      if (allowed !== true) {
        console.error("[RequestDemo] Rate limit check returned no decision.");
        setSubmitError("We couldn't check recent requests for this email right now. Please try again shortly.");
        return;
      }

      // 2. Save to database
      const { error: insertErr } = await supabase
        .from("implementation_requests")
        .insert({
          school_name:    schoolName.trim(),
          contact_name:   contactName.trim(),
          phone:          phone.trim(),
          email:          normalizedEmail,
          school_type:    schoolType,
          student_count:  studentCount,
          location:       location.trim(),
          services_needed: requestServices,
          message:        message.trim() || null,
          book_visit:     requestBookVisit,
          status:         "New",
        });

      if (insertErr) throw insertErr;

      // 3. Send emails (fire and forget — don't block UX on email delivery)
      const payload = {
        schoolName:    schoolName.trim(),
        contactName:   contactName.trim(),
        phone:         phone.trim(),
        email:         normalizedEmail,
        schoolType,
        studentCount,
        location:      location.trim(),
        servicesNeeded: requestServices,
        message:       message.trim() || undefined,
        bookVisit: requestBookVisit,
      };

      // FIX: Notify super admins via a service-role edge function instead of
      // querying user_roles / get_user_emails_by_ids directly from the
      // browser. This form is filled out by anonymous site visitors (school
      // owners who aren't logged in), and both of those calls require the
      // caller to already be an authenticated admin — so they always
      // silently resolved to zero recipients and no notification was ever
      // sent. The edge function uses the service-role key, so it works
      // regardless of who (if anyone) is logged in.
      (async () => {
        try {
          const { error: notifyErr } = await supabase.functions.invoke(
            "notify-implementation-request",
            { body: payload },
          );
          if (notifyErr) {
            console.error("Implementation request notification failed:", notifyErr);
          }
        } catch (e) {
          console.error("Implementation request notification failed:", e);
        }
      })();
      // Confirmation to requester — await so errors surface in logs
      try {
        const sent = await sendImplementationConfirmationEmail({
          to:             normalizedEmail,
          contactName:    contactName.trim(),
          schoolName:     schoolName.trim(),
          servicesNeeded: requestServices,
        });
        if (!sent) {
          console.error("[RequestDemo] Confirmation email failed to send to:", normalizedEmail);
        }
      } catch (emailErr) {
        console.error("[RequestDemo] Confirmation email threw:", emailErr);
      }

      setSubmitted(true);
    } catch (err: any) {
      setSubmitError(err?.message ?? "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Toggle service ──────────────────────────────────────────────────────────

  function toggleService(id: string) {
    setServices(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
    if (errors.services) setErrors(prev => ({ ...prev, services: "" }));
  }

  // ── Success state ───────────────────────────────────────────────────────────

  if (submitted) {
    return (
      <section id="request-demo" className="border-t border-[#D7D2C8] bg-[#F4F1E9] py-16 sm:py-20">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...spring, delay: 0.1 }}
            className="mb-5 inline-flex h-12 w-12 items-center justify-center border border-[#C16A4B]/30 text-[#C16A4B]"
          >
            <CheckCircle2 className="h-6 w-6" />
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: 0.2 }}
            className="text-2xl font-semibold tracking-tight text-[#202724] sm:text-3xl"
          >
            Request Received!
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: 0.3 }}
            className="mt-4 text-base leading-7 text-[#68716C]"
          >
            Thank you. <strong className="text-[#202724]">Academia HQ</strong> will reach out to your school shortly.
            A confirmation has been sent to <strong className="text-[#C16A4B]">{email}</strong>.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: 0.4 }}
            className="mt-8 flex flex-wrap justify-center gap-4"
          >
            <a
              href="https://wa.me/2349039580317"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#202724] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#C16A4B]"
            >
              {/* WhatsApp icon inline SVG */}
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              Chat on WhatsApp
            </a>
            <button
              onClick={() => setSubmitted(false)}
              className="inline-flex items-center gap-2 border border-[#D7D2C8] bg-white px-5 py-3 text-sm font-semibold text-[#202724] transition-colors hover:bg-[#F4F1E9]"
            >
              Submit Another Request
            </button>
          </motion.div>
        </div>
      </section>
    );
  }

  // ── Form ────────────────────────────────────────────────────────────────────

  return (
    <section id="request-demo" className="border-t border-[#D7D2C8] bg-[#F4F1E9] py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

        {mode === "combined" && (
          <div className="mb-10 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C16A4B]">
              Demo and implementation
            </p>
            <motion.h2
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="mt-3 text-2xl font-semibold tracking-tight text-[#202724] sm:text-3xl"
            >
              Request a demo or implementation support.
            </motion.h2>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="mt-4 max-w-2xl text-sm leading-6 text-[#68716C] sm:text-base"
            >
              Request a demo, onboarding support, or full implementation guidance for your school.
              Our team will follow up about your request.
            </motion.p>
          </div>
        )}

        {/* ── Two-column layout ── */}
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)] lg:gap-10">

          {/* Left: Form */}
          <motion.div
            ref={formRef}
            initial={{ opacity: 0, x: -24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <form onSubmit={handleSubmit} noValidate>
              <div className="overflow-hidden border border-[#D7D2C8] bg-white">

                {/* Card header */}
                <div className="bg-[#202724] px-5 py-5 text-[#F4F1E9] sm:px-7">
                  <h3 className="text-base font-semibold">
                    {mode === "demo" ? "Product demo request" : "Implementation request"}
                  </h3>
                  <p className="mt-1 text-sm text-white/70">Fields marked * are required.</p>
                </div>

                <div className="space-y-6 px-4 py-5 sm:px-7 sm:py-7">

                  {/* Row 1: School name + Contact */}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="School Name" required error={errors.schoolName}>
                      <div className="relative" data-error={errors.schoolName || undefined}>
                        <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <input
                          type="text"
                          placeholder="e.g. Green Valley Academy"
                          value={schoolName}
                          onChange={e => { setSchoolName(e.target.value); if (errors.schoolName) setErrors(p => ({...p, schoolName: ""})); }}
                          className={`${inputCls} pl-10 ${errors.schoolName ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                        />
                      </div>
                    </Field>
                    <Field label="Contact Person" required error={errors.contactName}>
                      <div className="relative">
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Full name"
                          value={contactName}
                          onChange={e => { setContactName(e.target.value); if (errors.contactName) setErrors(p => ({...p, contactName: ""})); }}
                          className={`${inputCls} pl-10 ${errors.contactName ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                        />
                      </div>
                    </Field>
                  </div>

                  {/* Row 2: Phone + Email */}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Phone Number" required error={errors.phone}>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <input
                          type="tel"
                          placeholder="+234 800 000 0000"
                          value={phone}
                          onChange={e => { setPhone(e.target.value); if (errors.phone) setErrors(p => ({...p, phone: ""})); }}
                          className={`${inputCls} pl-10 ${errors.phone ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                        />
                      </div>
                    </Field>
                    <Field label="Email Address" required error={errors.email}>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <input
                          type="email"
                          placeholder="you@school.edu"
                          value={email}
                          onChange={e => { setEmail(e.target.value); if (errors.email) setErrors(p => ({...p, email: ""})); }}
                          className={`${inputCls} pl-10 ${errors.email ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                        />
                      </div>
                    </Field>
                  </div>

                  {/* Row 3: School Type + Students */}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="School Type" required error={errors.schoolType}>
                      <div className="relative">
                        <GraduationCap className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <select
                          value={schoolType}
                          onChange={e => { setSchoolType(e.target.value); if (errors.schoolType) setErrors(p => ({ ...p, schoolType: "" })); }}
                          className={`${inputCls} pl-10 pr-10 appearance-none cursor-pointer ${errors.schoolType ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                        >
                          <option value="">Select type…</option>
                          {SCHOOL_TYPES.map(type => (
                            <option key={type.value} value={type.value}>{type.label}</option>
                          ))}
                        </select>
                      </div>
                    </Field>
                    <Field label="Number of Students" required error={errors.studentCount}>
                      <div className="relative">
                        <Users className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                        <select
                          value={studentCount}
                          onChange={e => { setStudentCount(e.target.value); if (errors.studentCount) setErrors(p => ({...p, studentCount: ""})); }}
                          className={`${inputCls} pl-10 pr-10 appearance-none cursor-pointer ${errors.studentCount ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                        >
                          <option value="">Select range…</option>
                          {STUDENT_RANGES.map(r => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </div>
                    </Field>
                  </div>

                  {/* Location */}
                  <Field label="School Location" required error={errors.location}>
                    <div className="relative">
                      <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68716C] pointer-events-none" />
                      <input
                        type="text"
                        placeholder="City, State — e.g. Lagos, Lagos State"
                        value={location}
                        onChange={e => { setLocation(e.target.value); if (errors.location) setErrors(p => ({...p, location: ""})); }}
                        className={`${inputCls} pl-10 ${errors.location ? "border-red-300 focus:ring-red-200 focus:border-red-400" : ""}`}
                      />
                    </div>
                  </Field>

                  {/* Services needed */}
                  {mode !== "demo" && <Field label="Services Needed" required error={errors.services}>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {SERVICES.map(svc => {
                        const active = services.includes(svc.id);
                        return (
                          <motion.button
                            key={svc.id}
                            type="button"
                            onClick={() => toggleService(svc.id)}
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.97 }}
                            transition={spring}
                            className={`flex flex-col items-start gap-2 rounded-sm border p-3.5 text-left text-xs font-semibold transition-colors ${
                              active
                                ? "border-[#C16A4B] bg-[#F4F1E9] text-[#202724]"
                                : "border-[#D7D2C8] bg-white text-[#68716C] hover:border-[#C16A4B]"
                            }`}
                          >
                            <div className={`flex h-7 w-7 items-center justify-center ${active ? "bg-[#C16A4B]" : "bg-[#F4F1E9]"} transition-colors`}>
                              <svc.icon className={`h-3.5 w-3.5 ${active ? "text-white" : "text-[#68716C]"}`} />
                            </div>
                            {svc.label}
                            {active && (
                              <motion.div
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                className="ml-auto -mt-1"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#C16A4B]" />
                              </motion.div>
                            )}
                          </motion.button>
                        );
                      })}
                    </div>
                  </Field>}

                  {/* Message */}
                  <Field label="Message / Additional Information">
                    <div className="relative">
                      <MessageSquare className="absolute left-3.5 top-3.5 h-4 w-4 text-[#68716C] pointer-events-none" />
                      <textarea
                        rows={4}
                        placeholder="Tell us more about your school, challenges, or specific needs…"
                        value={message}
                        onChange={e => setMessage(e.target.value)}
                        className={`${inputCls} pl-10 resize-none`}
                      />
                    </div>
                  </Field>

                  {/* Book visit toggle */}
                  {mode === "combined" && <motion.label
                    whileHover={{ scale: 1.01 }}
                    className="flex cursor-pointer items-start gap-3 border border-[#D7D2C8] bg-white p-4 transition-colors hover:border-[#C16A4B]"
                  >
                    <div className="relative mt-0.5">
                      <input
                        type="checkbox"
                        checked={bookVisit}
                        onChange={e => setBookVisit(e.target.checked)}
                        className="sr-only"
                      />
                      <div className={`flex h-5 w-5 items-center justify-center border-2 transition-colors ${bookVisit ? "border-[#C16A4B] bg-[#C16A4B]" : "border-[#D7D2C8] bg-white"}`}>
                        {bookVisit && <CheckCircle2 className="h-3 w-3 text-white" />}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#202724]">
                        <CalendarCheck className="h-4 w-4 text-[#C16A4B]" />
                        Book a Physical School Visit
                      </div>
                      <p className="mt-0.5 text-xs text-[#68716C]">
                        Our team will schedule a physical visit to your school for hands-on setup and training.
                      </p>
                    </div>
                  </motion.label>}

                  {/* Error banner */}
                  <AnimatePresence>
                    {submitError && (
                      <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                      >
                        {submitError}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Submit button */}
                  <motion.button
                    type="submit"
                    disabled={submitting}
                    whileHover={{ y: submitting ? 0 : -1 }}
                    whileTap={{ scale: 0.98 }}
                    transition={spring}
                    className="flex min-h-12 w-full items-center justify-center gap-2 bg-[#C16A4B] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#A95438] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {submitting ? (
                      <><Loader2 className="h-4 w-4 animate-spin" /> Submitting…</>
                    ) : (
                      <>Submit Request <ArrowRight className="h-4 w-4" /></>
                    )}
                  </motion.button>

                  <p className="text-center text-xs leading-5 text-[#68716C]">
                    By submitting, you agree that Academia HQ may contact you about this request.
                  </p>
                </div>
              </div>
            </form>
          </motion.div>

          {/* Right: Info panel */}
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6 lg:sticky lg:top-24"
          >

            {/* What happens next */}
            <div className="border border-[#D7D2C8] bg-white p-5 sm:p-6">
              <h3 className="mb-5 text-base font-semibold text-[#202724]">What happens next?</h3>
              <ol className="space-y-5">
                {[
                  { step: "01", title: "Request Received",     desc: "We receive and review your details immediately." },
                  { step: "02", title: "Team Reaches Out",     desc: "Our team follows up to discuss the next steps." },
                  { step: "03", title: "School Onboarding",    desc: "We guide you through setup, training, and deployment." },
                  { step: "04", title: "Use the school portal", desc: "School staff and students can use their assigned portal." },
                ].map((item, i) => (
                  <motion.li
                    key={item.step}
                    initial={{ opacity: 0, x: 12 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ ...spring, delay: 0.2 + i * 0.08 }}
                    className="flex items-start gap-4"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#C16A4B]/40 text-xs font-semibold text-[#C16A4B]">
                      {item.step}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#202724]">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#68716C]">{item.desc}</p>
                    </div>
                  </motion.li>
                ))}
              </ol>
            </div>

            {/* Services overview */}
            <div className="border border-[#D7D2C8] bg-white p-5 sm:p-6">
              <h3 className="mb-4 text-base font-semibold text-[#202724]">Services we offer</h3>
              <ul className="space-y-3">
                {[
                  "Platform onboarding & initial setup",
                  "CBT deployment & exam configuration",
                  "Staff & teacher training",
                  "Data migration & student import",
                  "Physical school visit & setup",
                  "Ongoing technical support",
                ].map((item, i) => (
                  <motion.li
                    key={item}
                    initial={{ opacity: 0, x: 8 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ ...spring, delay: 0.15 + i * 0.06 }}
                    className="flex items-center gap-3 text-sm text-[#68716C]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C16A4B]" />
                    {item}
                  </motion.li>
                ))}
              </ul>
            </div>

            {/* WhatsApp CTA */}
            <motion.a
              href="https://wa.me/2349039580317"
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={spring}
              className="group flex items-center gap-4 border border-[#D7D2C8] bg-white p-5 transition-colors hover:border-[#C16A4B]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#25D366] text-white">
                <svg viewBox="0 0 24 24" className="h-6 w-6 fill-white"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#202724]">Prefer to chat directly?</p>
                <p className="mt-0.5 text-xs text-[#68716C]">Message Academia HQ on WhatsApp.</p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#C16A4B] transition-transform group-hover:translate-x-1" />
            </motion.a>

          </motion.div>
        </div>
      </div>
    </section>
  );
}
