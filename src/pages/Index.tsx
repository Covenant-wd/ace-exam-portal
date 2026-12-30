import { useEffect, useRef, useState, createContext, useContext } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  ArrowRight,
  ChevronRight,
  Loader2,
  Menu,
  MessageCircle,
  Moon,
  School,
  Search,
  Sun,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

type Theme = "dark" | "light";
const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({
  theme: "light",
  toggle: () => {},
});

function useTheme() {
  return useContext(ThemeContext);
}

interface SchoolItem {
  id: string;
  name: string;
  slug: string;
  logo_url: string;
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`inline-flex h-10 w-10 items-center justify-center border transition-colors ${
        isDark
          ? "border-white/20 text-white hover:bg-white/10"
          : "border-[#D7D2C8] text-[#202724] hover:bg-[#E9E4DA]"
      }`}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

function SchoolFinder() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SchoolItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState<SchoolItem | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (
        dropRef.current &&
        !dropRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setFocused(false);
      }
    };

    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      const { data } = await supabase
        .from("schools")
        .select("id, name, slug, logo_url")
        .ilike("name", `%${trimmed}%`)
        .order("name")
        .limit(6);
      setSuggestions((data as SchoolItem[]) || []);
      setSearching(false);
    }, 220);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  const showDrop = focused && query.trim().length > 0;
  const fieldStyle = isDark
    ? "border-white/20 bg-[#202724] text-[#F4F1E9] placeholder:text-white/45 focus:border-[#E29A7B]"
    : "border-[#D7D2C8] bg-white text-[#202724] placeholder:text-[#68716C] focus:border-[#C16A4B]";

  return (
    <div className="relative mx-auto max-w-2xl">
      <div className="relative">
        <Search
          aria-hidden="true"
          className={`pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 ${
            isDark ? "text-white/50" : "text-[#68716C]"
          }`}
        />
        <input
          ref={inputRef}
          type="search"
          autoComplete="off"
          spellCheck={false}
          aria-label="Search for your school"
          aria-expanded={showDrop}
          aria-controls="school-search-results"
          placeholder="Enter your school name"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(null);
          }}
          onFocus={() => setFocused(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setFocused(false);
              inputRef.current?.blur();
            }
          }}
          className={`h-14 w-full border py-3 pl-11 pr-12 text-base outline-none transition-colors focus:ring-2 focus:ring-[#C16A4B]/20 ${fieldStyle}`}
        />
        {searching && (
          <Loader2
            aria-label="Searching"
            className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#C16A4B]"
          />
        )}
      </div>

      <AnimatePresence>
        {showDrop && (
          <motion.div
            ref={dropRef}
            id="school-search-results"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className={`absolute z-30 mt-1 w-full border ${
              isDark
                ? "border-white/15 bg-[#171C20] text-[#F4F1E9]"
                : "border-[#D7D2C8] bg-white text-[#202724]"
            }`}
          >
            {suggestions.length === 0 && !searching ? (
              <p className={`px-4 py-5 text-sm ${isDark ? "text-white/65" : "text-[#68716C]"}`}>
                No schools found for “{query}”.
              </p>
            ) : (
              <ul>
                {suggestions.map((school) => (
                  <li key={school.id}>
                    <Link
                      to={`/school/${school.slug}`}
                      onClick={() => {
                        setSelected(school);
                        setQuery(school.name);
                        setSuggestions([]);
                        setFocused(false);
                      }}
                      className={`flex items-center gap-3 border-b px-4 py-3 last:border-b-0 ${
                        isDark
                          ? "border-white/10 hover:bg-white/5"
                          : "border-[#D7D2C8] hover:bg-[#F4F1E9]"
                      }`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-[#D7D2C8] bg-white">
                        {school.logo_url ? (
                          <img
                            src={school.logo_url}
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <School
                            aria-hidden="true"
                            className="h-4 w-4 text-[#C16A4B]"
                          />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {school.name}
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[#68716C]"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {selected && (
        <Link
          to={`/school/${selected.slug}`}
          className={`mt-3 flex items-center justify-between gap-3 border px-4 py-3 text-sm ${
            isDark
              ? "border-white/20 text-[#F4F1E9] hover:bg-white/5"
              : "border-[#D7D2C8] text-[#202724] hover:bg-white"
          }`}
        >
          <span className="truncate">{selected.name}</span>
          <span className="inline-flex shrink-0 items-center gap-2 font-semibold text-[#C16A4B]">
            Open portal <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </span>
        </Link>
      )}
    </div>
  );
}

const features = [
  {
    title: "CBT examinations",
    description:
      "Create timed objective and theory exams, manage submissions and publish results.",
  },
  {
    title: "Student records",
    description:
      "Enroll students, assign classes and maintain profiles throughout their school journey.",
  },
  {
    title: "Attendance and timetables",
    description:
      "Plan weekly lessons and record daily attendance by class.",
  },
  {
    title: "Grades and report cards",
    description:
      "Record subject grades and produce printable student report cards.",
  },
  {
    title: "Fees and receipts",
    description:
      "Set fee types, record payments and track outstanding balances.",
  },
  {
    title: "School announcements",
    description:
      "Share notices with the whole school or selected classes.",
  },
  {
    title: "Role-based access",
    description:
      "Give administrators, instructors, students and parents access to the tools they need.",
  },
  {
    title: "School dashboards",
    description:
      "Review academic, attendance and fee information from school dashboards.",
  },
  {
    title: "School portals",
    description:
      "Each school has its own branded portal and login address.",
  },
];

function HomePage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const { user, role, loading } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const whatsappLink = "https://wa.me/2349039580317";

  if (loading) {
    return (
      <div
        className={`flex min-h-screen items-center justify-center ${
          isDark ? "bg-[#171C20]" : "bg-[#F4F1E9]"
        }`}
      >
        <Loader2
          aria-label="Loading"
          className="h-7 w-7 animate-spin text-[#C16A4B]"
        />
      </div>
    );
  }

  if (user) {
    if (role === "super_admin") return <Navigate to="/super-admin" replace />;
    if (role === "outreach_officer") return <Navigate to="/outreach" replace />;
    if (role === "admin") return <Navigate to="/admin" replace />;
    if (role === "instructor") return <Navigate to="/instructor" replace />;
    if (role === "parent") return <Navigate to="/parent" replace />;
    if (role === "student") return <Navigate to="/student" replace />;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F1E9]">
        <Loader2 aria-label="Loading" className="h-7 w-7 animate-spin text-[#C16A4B]" />
      </div>
    );
  }

  const pageBg = isDark ? "bg-[#171C20]" : "bg-[#F4F1E9]";
  const text = isDark ? "text-[#F4F1E9]" : "text-[#202724]";
  const muted = isDark ? "text-white/65" : "text-[#68716C]";
  const border = isDark ? "border-white/15" : "border-[#D7D2C8]";
  const quietBg = isDark ? "bg-[#202724]" : "bg-[#EEEAE1]";
  const linkStyle = isDark
    ? "text-white/75 hover:text-white"
    : "text-[#202724] hover:text-[#C16A4B]";

  return (
    <div
      className={`min-h-screen overflow-x-hidden ${pageBg} ${text}`}
      style={{ fontFamily: "'Inter', 'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <header className={`sticky top-0 z-40 border-b ${border} ${pageBg}/95 backdrop-blur`}>
        <nav aria-label="Main navigation">
          <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <Link to="/" aria-label="Academia HQ home" className="shrink-0">
              <img
                src="/academia_logo.jpg"
                alt="Academia HQ"
                className="h-10 w-32 object-cover object-center sm:w-40"
              />
            </Link>

            <div className="hidden items-center gap-7 md:flex">
              <a href="#schools" className={`text-sm transition-colors ${linkStyle}`}>
                Find your school
              </a>
              <a href="#features" className={`text-sm transition-colors ${linkStyle}`}>
                Platform
              </a>
              <Link to="/register" className={`text-sm transition-colors ${linkStyle}`}>
                Register your school
              </Link>
              <ThemeToggle />
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#202724] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C16A4B]"
              >
                <MessageCircle aria-hidden="true" className="h-4 w-4" />
                Contact us
              </a>
            </div>

            <div className="flex items-center gap-2 md:hidden">
              <ThemeToggle />
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Contact Academia HQ on WhatsApp"
                className={`inline-flex h-10 w-10 items-center justify-center border ${border} ${linkStyle}`}
              >
                <MessageCircle aria-hidden="true" className="h-4 w-4" />
              </a>
              <button
                type="button"
                aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-navigation"
                onClick={() => setMobileMenuOpen((open) => !open)}
                className={`inline-flex h-10 w-10 items-center justify-center border ${border} ${linkStyle}`}
              >
                {mobileMenuOpen ? (
                  <X aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Menu aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                id="mobile-navigation"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className={`overflow-hidden border-t md:hidden ${border}`}
              >
                <div className="mx-auto flex max-w-7xl flex-col px-4 py-2 sm:px-6">
                  <a
                    href="#schools"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`border-b py-3 text-sm ${border} ${linkStyle}`}
                  >
                    Find your school
                  </a>
                  <a
                    href="#features"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`border-b py-3 text-sm ${border} ${linkStyle}`}
                  >
                    Platform
                  </a>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`py-3 text-sm ${linkStyle}`}
                  >
                    Register your school
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>
      </header>

      <main>
        <section className={`border-b ${border}`}>
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_0.95fr] lg:gap-16 lg:px-8 lg:py-20">
            <div className="max-w-2xl">
              <p className="mb-5 text-xs font-semibold uppercase tracking-[0.18em] text-[#C16A4B]">
                Academia HQ · School Management System
              </p>
              <h1 className="max-w-xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.6rem]">
                Manage Your School Smarter.
              </h1>
              <p className={`mt-5 max-w-xl text-base leading-7 sm:text-lg ${muted}`}>
                Bring CBT exams, student records, attendance, grades, fees and timetables into one portal for your school community.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="#schools"
                  className="inline-flex min-h-12 items-center gap-2 bg-[#202724] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#C16A4B]"
                >
                  Find your school
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </a>
                <Link
                  to="/register"
                  className={`inline-flex min-h-12 items-center border px-5 py-3 text-sm font-semibold transition-colors ${
                    isDark
                      ? "border-white/25 text-[#F4F1E9] hover:bg-white/5"
                      : "border-[#D7D2C8] text-[#202724] hover:bg-white"
                  }`}
                >
                  Register your school
                </Link>
              </div>
            </div>

            <figure className="min-w-0">
              <img
                src="/students-hero.png"
                alt="Students working together on a computer"
                className="aspect-[4/3] w-full object-cover"
                loading="eager"
              />
            </figure>
          </div>
        </section>

        <section id="schools" className={`scroll-mt-20 border-b ${border} ${quietBg}`}>
          <div className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 md:grid-cols-[0.8fr_1.2fr] md:items-center lg:px-8 lg:py-16">
            <div>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                Find your school
              </h2>
              <p className={`mt-2 max-w-md text-sm leading-6 ${muted}`}>
                Type your school's name to find its portal.
              </p>
            </div>
            <SchoolFinder />
          </div>
        </section>

        <section id="features" className={`scroll-mt-20 border-b ${border}`}>
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="mb-8 grid gap-3 md:grid-cols-[0.8fr_1.2fr] md:items-end">
              <div>
                <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                  Available tools for daily school operations
                </h2>
              </div>
              <p className={`max-w-xl text-sm leading-6 ${muted}`}>
                School teams manage administration and academics, while students and parents access the information relevant to them.
              </p>
            </div>
            <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((feature, index) => (
                <article key={feature.title} className={`border-t py-5 ${border}`}>
                  <p className="text-xs font-semibold tabular-nums text-[#C16A4B]">
                    {String(index + 1).padStart(2, "0")}
                  </p>
                  <h3 className="mt-3 text-base font-semibold">{feature.title}</h3>
                  <p className={`mt-2 text-sm leading-6 ${muted}`}>{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className={`${quietBg} border-b ${border}`}>
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="mb-8 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C16A4B]">
                Getting started
              </p>
            </div>
            <ol className="grid gap-8 md:grid-cols-3">
              {[
                {
                  title: "Submit an application",
                  description:
                    "Share your school details through the registration form. Applications are typically reviewed within 24–48 hours.",
                },
                {
                  title: "Set up your portal",
                  description:
                    "After review, the school portal is created and a school administrator is assigned.",
                },
                {
                  title: "Configure school tools",
                  description:
                    "The administrator adds classes, subjects, staff and students, then configures the school’s academic workflow.",
                },
              ].map((step, index) => (
                <li key={step.title} className={`border-t pt-4 ${border}`}>
                  <p className="text-sm font-semibold text-[#C16A4B]">
                    {String(index + 1).padStart(2, "0")}
                  </p>
                  <h3 className="mt-3 text-base font-semibold">{step.title}</h3>
                  <p className={`mt-2 text-sm leading-6 ${muted}`}>{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`border-b ${border}`}>
          <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-12 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8 lg:py-14">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">School not listed?</h2>
              <p className={`mt-2 max-w-xl text-sm leading-6 ${muted}`}>
                Submit a registration application for your school to be reviewed.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                to="/register"
                className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 bg-[#C16A4B] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#A95438]"
              >
                Register your school
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link
                to="/school-visitation"
                className={`inline-flex min-h-12 shrink-0 items-center justify-center border px-5 py-3 text-sm font-semibold transition-colors ${
                  isDark
                    ? "border-white/25 text-[#F4F1E9] hover:bg-white/5"
                    : "border-[#D7D2C8] text-[#202724] hover:bg-white"
                }`}
              >
                Request a School Visitation
              </Link>
            </div>
          </div>
        </section>

      </main>

      <footer className={`border-t ${border}`}>
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <Link to="/" aria-label="Academia HQ home" className="shrink-0">
            <img
              src="/academia_logo.jpg"
              alt="Academia HQ"
              className="h-9 w-32 object-cover object-center"
            />
          </Link>
          <p className={`text-sm ${muted}`}>
            CBT, student records, grades, fees, attendance and timetables.
          </p>
          <div className="flex items-center gap-4 text-sm">
            <Link
              to="/privacy-policy"
              className={`transition-colors ${linkStyle}`}
            >
              Privacy
            </Link>
            <Link
              to="/terms-and-conditions"
              className={`transition-colors ${linkStyle}`}
            >
              Terms
            </Link>
            <span className={muted}>© {new Date().getFullYear()}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function Index() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return (localStorage.getItem("academiahq-theme") as Theme) || "light";
    } catch {
      return "light";
    }
  });

  const toggle = () => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("academiahq-theme", next);
      } catch {
        // Theme still updates for this session when storage is unavailable.
      }
      return next;
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      <HomePage />
    </ThemeContext.Provider>
  );
}
