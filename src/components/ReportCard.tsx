// ReportCard.tsx
// Full Nigerian-style WAEC report card component.
// Renders a print-ready A4 card with:
//   - School branding header
//   - Student info grid
//   - Attendance summary
//   - Academic table (CAT scores → grade → remark)
//   - Psychomotor & Affective trait ratings (1–6 checkboxes)
//   - Comments & signature boxes
//   - Grading key
//   - Print button (window.print())
//
// The existing call site in Grades.tsx passes { grades, studentName, term }
// — those props still work. All new props are optional so nothing breaks.

import { useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RawGrade {
  subject_name: string;
  category_name: string;
  category_max_score: number;
  score: number | null;
}

function numericScore(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export interface PsychomotorData {
  verbal_fluency?:  number | null;
  handwriting?:     number | null;
  sports?:          number | null;
  games?:           number | null;
  musical_skills?:  number | null;
}

export interface AffectiveData {
  punctuality?:         number | null;
  neatness?:            number | null;
  politeness?:          number | null;
  honesty?:             number | null;
  cooperation?:         number | null;
  relationship?:        number | null;
  leadership?:          number | null;
  emotional_stability?: number | null;
  health?:              number | null;
  attitude_to_work?:    number | null;
  attentiveness?:       number | null;
  reliability?:         number | null;
  initiative?:          number | null;
}

export interface ReportCardProps {
  grades:                RawGrade[];
  studentName?:          string;
  admissionNumber?:      string;
  className?:            string;
  gender?:               string;
  age?:                  string | number;
  term?:                 string | null;
  session?:              string | null;
  schoolName?:           string;
  schoolLogoUrl?:        string;
  schoolAddress?:        string;
  schoolContact?:        string;
  timesSchoolOpened?:    number;
  timesPresent?:         number;
  timesAbsent?:          number;
  timesPunctual?:        number;
  classPosition?:        number | null;
  totalStudents?:        number | null;
  classTeacherComment?:  string;
  principalComment?:     string;
  reopeningDate?:        string | null;
  psychomotor?:          PsychomotorData;
  affective?:            AffectiveData;
  // Retained for compatibility with existing callers; the comparison chart is removed.
  classAverages?:        Record<string, number>;
  // Whether to show the Print button (hide on student/parent view if desired)
  showPrintButton?:      boolean;
}

// ─── Grade computation ────────────────────────────────────────────────────────

export function getGrade(pct: number): {
  grade: string; remark: string;
  bg: string; text: string; border: string;
} {
  if (pct >= 80) return { grade: "A1", remark: "Excellent",  bg: "#d1fae5", text: "#065f46", border: "#6ee7b7" };
  if (pct >= 75) return { grade: "B2", remark: "Very Good",  bg: "#dcfce7", text: "#166534", border: "#86efac" };
  if (pct >= 65) return { grade: "B3", remark: "Good",       bg: "#d1fae5", text: "#065f46", border: "#6ee7b7" };
  if (pct >= 60) return { grade: "C4", remark: "Credit",     bg: "#dbeafe", text: "#1e40af", border: "#93c5fd" };
  if (pct >= 55) return { grade: "C5", remark: "Credit",     bg: "#dbeafe", text: "#1d4ed8", border: "#93c5fd" };
  if (pct >= 50) return { grade: "C6", remark: "Credit",     bg: "#e0f2fe", text: "#0369a1", border: "#7dd3fc" };
  if (pct >= 45) return { grade: "D7", remark: "Pass",       bg: "#fef9c3", text: "#854d0e", border: "#fde047" };
  if (pct >= 40) return { grade: "E8", remark: "Weak Pass",  bg: "#ffedd5", text: "#9a3412", border: "#fdba74" };
  return              { grade: "F9", remark: "Fail",        bg: "#fee2e2", text: "#991b1b", border: "#fca5a5" };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function RatingCheckboxes({ value }: { value?: number | null }) {
  return (
    <div className="report-card-rating" style={{ display: "flex", gap: 3 }}>
      {[1, 2, 3, 4, 5, 6].map(n => (
        <div key={n} style={{
          width: 16, height: 16, border: "1.5px solid #6b7280",
          borderRadius: 3, display: "flex", alignItems: "center", justifyContent: "center",
          backgroundColor: value === n ? "#1e3a5f" : "white",
          flexShrink: 0,
        }} className="report-card-rating-box">
          {value === n && (
            <svg viewBox="0 0 10 10" width="9" height="9">
              <polyline points="1.5,5 4,7.5 8.5,2" stroke="white" strokeWidth="1.8"
                fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
      ))}
    </div>
  );
}

function InfoCell({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <td style={{ border: "1px solid #cbd5e1", padding: "4px 8px", verticalAlign: "top" }}>
      <div style={{ fontSize: 9, color: "#64748b", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#0f172a", marginTop: 1 }}>{value || "—"}</div>
    </td>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ReportCard({
  grades,
  studentName,
  admissionNumber,
  className,
  gender,
  age,
  term,
  session,
  schoolName,
  schoolLogoUrl,
  schoolAddress,
  schoolContact,
  timesSchoolOpened,
  timesPresent,
  timesAbsent,
  timesPunctual,
  classPosition,
  totalStudents,
  classTeacherComment,
  principalComment,
  reopeningDate,
  psychomotor,
  affective,
  showPrintButton = true,
}: ReportCardProps) {
  const printRef = useRef<HTMLDivElement>(null);

  // ── Build academic table data ──────────────────────────────────
  const subjectMap = new Map<string, Map<string, { score: number | null; maxScore: number }>>();
  const categorySet = new Map<string, number>();

  grades.forEach(g => {
    if (!subjectMap.has(g.subject_name)) subjectMap.set(g.subject_name, new Map());
    subjectMap.get(g.subject_name)!.set(g.category_name, {
      score: numericScore(g.score),
      maxScore: g.category_max_score,
    });
    if (!categorySet.has(g.category_name)) categorySet.set(g.category_name, g.category_max_score);
  });

  const categories = Array.from(categorySet.entries());
  const subjectNames = Array.from(subjectMap.keys()).sort();
  const totalObtainable = categories.reduce((s, [, m]) => s + m, 0);

  // Build per-subject and per-category totals from the same score values.
  const categoryTotals = new Map(categories.map(([name]) => [name, 0]));
  const subjectTotals = subjectNames.map(name => {
    const catMap = subjectMap.get(name)!;
    let total = 0;
    catMap.forEach((v, categoryName) => {
      const score = v.score ?? 0;
      total += score;
      categoryTotals.set(categoryName, (categoryTotals.get(categoryName) ?? 0) + score);
    });
    return total;
  });

  // Overall percentage
  const grandTotal = subjectTotals.reduce((s, total) => s + total, 0);
  const categoryTotalScores = categories.map(([name]) => categoryTotals.get(name) ?? 0);
  const maxPossible = subjectNames.length * totalObtainable;
  const overallPct = maxPossible > 0 ? ((grandTotal / maxPossible) * 100).toFixed(1) : "0.0";
  const overallGrade = getGrade(Number(overallPct));

  const handlePrint = () => window.print();

  if (grades.length === 0) {
    return (
      <div className="text-center py-10 text-muted-foreground">
        <p>No grades recorded yet for this student.</p>
      </div>
    );
  }

  // ── Shared cell style ──────────────────────────────────────────
  const td: React.CSSProperties = {
    border: "1px solid #cbd5e1",
    padding: "4px 6px",
    textAlign: "center",
    fontSize: 10,
  };
  const th: React.CSSProperties = {
    ...td,
    backgroundColor: "#1e3a5f",
    color: "white",
    fontWeight: 700,
    fontSize: 9,
    textTransform: "uppercase" as const,
    letterSpacing: "0.04em",
  };

  const psychomotorFields: Array<{ key: keyof PsychomotorData; label: string }> = [
    { key: "verbal_fluency",  label: "Verbal Fluency" },
    { key: "handwriting",     label: "Handwriting"    },
    { key: "sports",          label: "Sports"         },
    { key: "games",           label: "Games"          },
    { key: "musical_skills",  label: "Musical Skills" },
  ];

  const affectiveFields: Array<{ key: keyof AffectiveData; label: string }> = [
    { key: "punctuality",         label: "Punctuality"          },
    { key: "neatness",            label: "Neatness"             },
    { key: "politeness",          label: "Politeness"           },
    { key: "honesty",             label: "Honesty"              },
    { key: "cooperation",         label: "Co-operation"         },
    { key: "relationship",        label: "Relationship"         },
    { key: "leadership",          label: "Leadership Ability"   },
    { key: "emotional_stability", label: "Emotional Stability"  },
    { key: "health",              label: "Health"               },
    { key: "attitude_to_work",    label: "Attitude to Work"     },
    { key: "attentiveness",       label: "Attentiveness"        },
    { key: "reliability",         label: "Reliability"          },
    { key: "initiative",          label: "Initiative"           },
  ];

  const maxRows = Math.max(psychomotorFields.length, affectiveFields.length);

  // ── The actual visual card markup, built once and reused for both the
  //    on-screen preview (which may sit inside a transformed/clipped Dialog)
  //    and the print copy (portaled straight to <body> so it isn't affected
  //    by any ancestor's `transform` or `overflow` — see note below). ──────
  const cardMarkup = (
        <div className="report-card-sheet" style={{
          fontFamily: "'Segoe UI', Arial, sans-serif",
          backgroundColor: "white",
          color: "#0f172a",
          maxWidth: 760,
          margin: "0 auto",
          border: "2px solid #1e3a5f",
          borderRadius: 6,
          overflow: "hidden",
        }}>

          {/* ── HEADER ─────────────────────────────────────────── */}
          <div style={{
            background: "linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            gap: 16,
          }}>
            {schoolLogoUrl && (
              <img src={schoolLogoUrl} alt="School logo"
                style={{ width: 64, height: 64, objectFit: "contain", borderRadius: 8, background: "white", padding: 3 }} />
            )}
            <div style={{ flex: 1, textAlign: "center" }}>
              <div style={{ color: "white", fontSize: 18, fontWeight: 800, letterSpacing: "0.02em" }}>
                {schoolName || "SCHOOL NAME"}
              </div>
              {schoolAddress && (
                <div style={{ color: "#bfdbfe", fontSize: 9, marginTop: 2 }}>{schoolAddress}</div>
              )}
              {schoolContact && (
                <div style={{ color: "#bfdbfe", fontSize: 9 }}>Contact: {schoolContact}</div>
              )}
              <div style={{
                color: "white", fontSize: 11, fontWeight: 700, marginTop: 6,
                textTransform: "uppercase", letterSpacing: "0.1em",
                borderTop: "1px solid rgba(255,255,255,0.3)", paddingTop: 5,
              }}>
                End of Term Academic Report
              </div>
            </div>
          </div>

          <div style={{ padding: "12px 16px" }}>

            {/* ── STUDENT INFO GRID ──────────────────────────────── */}
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}>
              <tbody>
                <tr>
                  <InfoCell label="Name of Student" value={studentName} />
                  <InfoCell label="Admission No." value={admissionNumber} />
                  <InfoCell label="Class" value={className} />
                  <InfoCell label="Session" value={session} />
                </tr>
                <tr>
                  <InfoCell label="Term" value={term} />
                  <InfoCell label="Sex" value={gender} />
                  <InfoCell label="Age" value={age ? `${age} yrs` : undefined} />
                  <InfoCell label="Overall Percentage" value={`${overallPct}%`} />
                </tr>
                <tr>
                  <InfoCell
                    label="Class Position"
                    value={classPosition && totalStudents ? `${classPosition} / ${totalStudents}` : classPosition ?? undefined}
                  />
                  <td colSpan={3} style={{ border: "1px solid #cbd5e1", padding: "4px 8px" }}>
                    <div style={{ fontSize: 9, color: "#64748b", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>Grading Scale</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
                      {[
                        { g: "A1", r: "≥80% Excellent" }, { g: "B2", r: "75–79% V.Good" },
                        { g: "B3", r: "65–74% Good" },    { g: "C4", r: "60–64% Credit" },
                        { g: "C5", r: "55–59% Credit" },  { g: "C6", r: "50–54% Credit" },
                        { g: "D7", r: "45–49% Pass" },    { g: "E8", r: "40–44% W.Pass" },
                        { g: "F9", r: "<40% Fail" },
                      ].map(k => (
                        <span key={k.g} style={{ fontSize: 8, background: "#f1f5f9", borderRadius: 3, padding: "1px 4px", color: "#334155" }}>
                          <strong>{k.g}</strong>: {k.r}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* ── ATTENDANCE ─────────────────────────────────────── */}
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: "left" }} colSpan={4}>Attendance Record</th>
                </tr>
                <tr>
                  {["Times School Opened", "Times Present", "Times Absent", "Times Punctual"].map(h => (
                    <th key={h} style={{ ...th, background: "#334155" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {[timesSchoolOpened, timesPresent, timesAbsent, timesPunctual].map((v, i) => (
                    <td key={i} style={{ ...td, fontWeight: 700, fontSize: 13 }}>{v ?? "—"}</td>
                  ))}
                </tr>
              </tbody>
            </table>

            {/* ── ACADEMIC TABLE ─────────────────────────────────── */}
            <table className="report-card-academic-table" style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}>
              <colgroup>
                <col className="report-card-subject-column" />
                {categories.map(([name]) => <col key={name} className="report-card-category-column" />)}
                <col className="report-card-total-column" />
                <col className="report-card-percentage-column" />
                <col className="report-card-grade-column" />
                <col className="report-card-remark-column" />
              </colgroup>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: "left", minWidth: 130 }}>Subject</th>
                  {categories.map(([name, max]) => (
                    <th key={name} style={{ ...th, minWidth: 52 }}>
                      <div>{name}</div>
                      <div style={{ fontWeight: 400, opacity: 0.8, fontSize: 8 }}>({max})</div>
                    </th>
                  ))}
                  <th style={{ ...th, minWidth: 52 }}>Total<div style={{ fontWeight: 400, fontSize: 8, opacity: 0.8 }}>({totalObtainable})</div></th>
                  <th style={{ ...th, minWidth: 44 }}>%</th>
                  <th style={{ ...th, minWidth: 36 }}>Grade</th>
                  <th style={{ ...th, minWidth: 72 }}>Remark</th>
                </tr>
              </thead>
              <tbody>
                {subjectNames.map((subjectName, idx) => {
                  const catMap = subjectMap.get(subjectName)!;
                  let totalScore = 0;
                  const catScores = categories.map(([catName]) => {
                    const entry = catMap.get(catName);
                    const sc = entry?.score ?? null;
                    if (sc !== null) totalScore += sc;
                    return { catName, sc };
                  });
                  const pct = totalObtainable > 0 ? Math.round((totalScore / totalObtainable) * 100) : 0;
                  const { grade, remark, bg, text, border } = getGrade(pct);
                  const rowBg = idx % 2 === 0 ? "white" : "#f8fafc";

                  return (
                    <tr key={subjectName} style={{ backgroundColor: rowBg }}>
                      <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{subjectName}</td>
                      {catScores.map(({ catName, sc }) => (
                        <td key={catName} style={td}>{sc !== null ? sc : "—"}</td>
                      ))}
                      <td style={{ ...td, fontWeight: 700, color: "#1e3a5f" }}>{totalScore}</td>
                      <td style={{ ...td, fontWeight: 600 }}>{pct}%</td>
                      <td style={{ ...td }}>
                        <span style={{
                          display: "inline-block", borderRadius: 4,
                          padding: "1px 6px", fontSize: 10, fontWeight: 700,
                          backgroundColor: bg, color: text, border: `1px solid ${border}`,
                        }}>{grade}</span>
                      </td>
                      <td style={{ ...td, color: text, fontWeight: 600 }}>{remark}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ backgroundColor: "#f1f5f9" }}>
                  <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>TOTAL</td>
                  {categoryTotalScores.map((total, idx) => (
                    <td key={categories[idx][0]} style={{ ...td, fontWeight: 700 }}>{total}</td>
                  ))}
                  <td style={{ ...td, fontWeight: 700, color: "#1e3a5f" }}>{grandTotal}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{overallPct}%</td>
                  <td style={td}>
                    <span style={{
                      display: "inline-block", borderRadius: 4,
                      padding: "1px 6px", fontSize: 10, fontWeight: 700,
                      backgroundColor: overallGrade.bg,
                      color: overallGrade.text,
                      border: `1px solid ${overallGrade.border}`,
                    }}>{overallGrade.grade}</span>
                  </td>
                  <td style={{ ...td, color: overallGrade.text, fontWeight: 600 }}>{overallGrade.remark}</td>
                </tr>
              </tfoot>
            </table>

            {/* ── PSYCHOMOTOR + AFFECTIVE TRAITS (side-by-side) ──── */}
            <table className="report-card-traits-table" style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: "left", width: "50%" }} colSpan={2}>Psychomotor Skills</th>
                  <th style={{ ...th, textAlign: "left", width: "50%" }} colSpan={2}>Affective Traits</th>
                </tr>
                <tr>
                  <th style={{ ...th, background: "#334155", textAlign: "left" }}>Skill</th>
                  <th style={{ ...th, background: "#334155" }}>Rating (1–6)</th>
                  <th style={{ ...th, background: "#334155", textAlign: "left" }}>Trait</th>
                  <th style={{ ...th, background: "#334155" }}>Rating (1–6)</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: maxRows }).map((_, i) => {
                  const pm = psychomotorFields[i];
                  const af = affectiveFields[i];
                  const rowBg = i % 2 === 0 ? "white" : "#f8fafc";
                  return (
                    <tr key={i} style={{ backgroundColor: rowBg }}>
                      <td style={{ ...td, textAlign: "left" }}>{pm ? pm.label : ""}</td>
                      <td style={{ ...td }}>
                        {pm ? <RatingCheckboxes value={psychomotor?.[pm.key]} /> : ""}
                      </td>
                      <td style={{ ...td, textAlign: "left" }}>{af ? af.label : ""}</td>
                      <td style={{ ...td }}>
                        {af ? <RatingCheckboxes value={affective?.[af.key]} /> : ""}
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <td colSpan={4} style={{ ...td, textAlign: "left", backgroundColor: "#f8fafc" }}>
                    <span style={{ fontSize: 8, color: "#64748b" }}>
                      <strong>Grading Key:</strong>&nbsp;
                      6 = Excellent &nbsp;|&nbsp; 5 = Very Good &nbsp;|&nbsp; 4 = Good &nbsp;|&nbsp;
                      3 = Average &nbsp;|&nbsp; 2 = Below Average &nbsp;|&nbsp; 1 = Unsatisfactory
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* ── COMMENTS + SIGNATURES ──────────────────────────── */}
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12 }}>
              <tbody>
                <tr>
                  <td style={{ border: "1px solid #cbd5e1", padding: 8, width: "50%", verticalAlign: "top" }}>
                    <div style={{ fontSize: 9, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 4 }}>
                      Class Teacher's Comment
                    </div>
                    <div style={{ fontSize: 11, minHeight: 28, color: "#0f172a" }}>
                      {classTeacherComment || <span style={{ color: "#94a3b8", fontStyle: "italic" }}>—</span>}
                    </div>
                    <div style={{ marginTop: 16, borderTop: "1px solid #cbd5e1", paddingTop: 4, fontSize: 9, color: "#64748b" }}>
                      Signature: ____________________
                    </div>
                  </td>
                  <td style={{ border: "1px solid #cbd5e1", padding: 8, verticalAlign: "top" }}>
                    <div style={{ fontSize: 9, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 4 }}>
                      Principal's Comment
                    </div>
                    <div style={{ fontSize: 11, minHeight: 28, color: "#0f172a" }}>
                      {principalComment || <span style={{ color: "#94a3b8", fontStyle: "italic" }}>—</span>}
                    </div>
                    <div style={{ marginTop: 16, borderTop: "1px solid #cbd5e1", paddingTop: 4, fontSize: 9, color: "#64748b" }}>
                      Signature: ____________________
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* ── FOOTER ─────────────────────────────────────────── */}
            <div style={{
              marginTop: 10,
              background: "#f1f5f9",
              borderRadius: 4,
              padding: "6px 12px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: 9,
              color: "#475569",
            }}>
              <span>
                <strong>Next Term Begins:</strong>{" "}
                {reopeningDate
                  ? new Date(reopeningDate).toLocaleDateString("en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric" })
                  : "To be announced"}
              </span>
              <span style={{ color: "#94a3b8" }}>
                Fees are payable on or before the first day of each term.
              </span>
            </div>

          </div>
        </div>
  );

  return (
    <>
      {/* ── Print button (hidden during print) ─────────────────── */}
      {showPrintButton && (
        <div className="flex justify-end mb-4 print:hidden">
          <Button onClick={handlePrint} className="gap-2">
            <Printer className="h-4 w-4" />
            Print / Save as PDF
          </Button>
        </div>
      )}

      {/* Print styles travel with the component. */}
      <style>{`
        #report-card-print-root { display: none; }
        @page { size: A4 portrait; margin: 10mm; }
        @media print {
          html, body {
            width: auto !important;
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          body > * { display: none !important; }
          body > #report-card-print-root { display: block !important; }
          #report-card-print-root {
            position: static !important;
            width: auto !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
          }
          #report-card-print-root .report-card-sheet {
            box-sizing: border-box !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 auto !important;
            border-width: 1px !important;
            border-radius: 0 !important;
            overflow: visible !important;
          }
          #report-card-print-root .report-card-sheet > div:first-child {
            padding: 8px 12px !important;
          }
          #report-card-print-root .report-card-sheet > div:nth-child(2) {
            padding: 6px 8px !important;
          }
          #report-card-print-root .report-card-sheet table {
            margin-bottom: 5px !important;
          }
          #report-card-print-root .report-card-academic-table {
            width: 100% !important;
            table-layout: fixed !important;
          }
          #report-card-print-root .report-card-academic-table .report-card-subject-column { width: 20%; }
          #report-card-print-root .report-card-academic-table .report-card-total-column { width: 9%; }
          #report-card-print-root .report-card-academic-table .report-card-percentage-column { width: 7%; }
          #report-card-print-root .report-card-academic-table .report-card-grade-column { width: 8%; }
          #report-card-print-root .report-card-academic-table .report-card-remark-column { width: 12%; }
          #report-card-print-root .report-card-academic-table thead { display: table-header-group; }
          #report-card-print-root .report-card-academic-table tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          #report-card-print-root .report-card-academic-table th,
          #report-card-print-root .report-card-academic-table td {
            min-width: 0 !important;
            padding: 2px 3px !important;
            font-size: 8px !important;
            overflow-wrap: anywhere;
          }
          #report-card-print-root .report-card-traits-table {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          #report-card-print-root .report-card-traits-table th,
          #report-card-print-root .report-card-traits-table td {
            padding: 2px 3px !important;
            font-size: 8px !important;
          }
          #report-card-print-root .report-card-rating { gap: 2px !important; }
          #report-card-print-root .report-card-rating-box {
            width: 11px !important;
            height: 11px !important;
            border-width: 1px !important;
          }
          #report-card-print-root .report-card-rating-box svg {
            width: 7px;
            height: 7px;
          }
        }
      `}</style>

      {/* On-screen preview — renders wherever the caller placed <ReportCard />
          (e.g. inside the admin preview Dialog). Hidden during print since
          the portal copy below is what actually gets printed. */}
      <div className="print:hidden" ref={printRef}>
        {cardMarkup}
      </div>

      {/* Print-only copy, portaled to <body> to avoid clipping in dialog ancestors. */}
      {typeof document !== "undefined" &&
        createPortal(
          <div id="report-card-print-root">{cardMarkup}</div>,
          document.body,
        )}
    </>
  );
}
