import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpLeft } from "lucide-react";
import RequestDemoSection from "@/components/RequestDemoSection";

type RequestOption = "demo" | "implementation";

const requestOptions: {
  id: RequestOption;
  title: string;
  description: string;
  action: string;
}[] = [
  {
    id: "demo",
    title: "Product Demo",
    description: "Request a demonstration of Academia HQ for your school.",
    action: "Request a Product Demo",
  },
  {
    id: "implementation",
    title: "Implementation",
    description: "Request assistance implementing Academia HQ at your school.",
    action: "Request Implementation Support",
  },
];

export default function SchoolVisitation() {
  const [selectedOption, setSelectedOption] = useState<RequestOption | null>(null);
  const optionRef = useRef<HTMLElement>(null);
  const formRef = useRef<HTMLElement>(null);
  const previousOption = useRef<RequestOption | null>(null);

  useEffect(() => {
    if (previousOption.current === selectedOption) return;
    previousOption.current = selectedOption;
    (selectedOption ? formRef.current : optionRef.current)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [selectedOption]);

  return (
    <div className="min-h-screen bg-[#F4F1E9] text-[#202724]">
      <header className="border-b border-[#D7D2C8]">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="Academia HQ home" className="shrink-0">
            <img
              src="/academia_logo.jpg"
              alt="Academia HQ"
              className="h-10 w-32 object-cover object-center sm:w-40"
            />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-[#68716C] transition-colors hover:text-[#202724]"
          >
            <ArrowUpLeft aria-hidden="true" className="h-4 w-4" />
            <span>Back to home</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <section ref={optionRef} className="scroll-mt-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C16A4B]">
            Academia HQ
          </p>
          <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            Request a School Visitation
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68716C] sm:text-base">
            Choose what you would like our team to discuss or demonstrate at your school.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {requestOptions.map((option) => {
              const selected = selectedOption === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  aria-controls={selectedOption ? "visitation-request-form" : undefined}
                  onClick={() => setSelectedOption(option.id)}
                  className={`flex min-h-40 flex-col items-start border bg-white p-5 text-left transition-colors sm:p-6 ${
                    selected
                      ? "border-[#C16A4B]"
                      : "border-[#D7D2C8] hover:border-[#C16A4B]"
                  }`}
                >
                  <span className="text-lg font-semibold">{option.title}</span>
                  <span className="mt-2 text-sm leading-6 text-[#68716C]">
                    {option.description}
                  </span>
                  <span className="mt-auto inline-flex items-center gap-2 pt-5 text-sm font-semibold text-[#C16A4B]">
                    {option.action}
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {selectedOption && (
          <section
            ref={formRef}
            id="visitation-request-form"
            aria-labelledby="selected-request-heading"
            className="mt-10 scroll-mt-8 border-t border-[#D7D2C8] pt-8"
          >
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C16A4B]">
                  School visit request
                </p>
                <h2
                  id="selected-request-heading"
                  className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl"
                >
                  {selectedOption === "demo" ? "Product Demo" : "Implementation"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOption(null)}
                className="self-start text-sm font-medium text-[#68716C] underline decoration-[#D7D2C8] underline-offset-4 transition-colors hover:text-[#202724] sm:self-auto"
              >
                Choose another option
              </button>
            </div>

            <RequestDemoSection
              key={selectedOption}
              mode={selectedOption}
            />
          </section>
        )}
      </main>
    </div>
  );
}
