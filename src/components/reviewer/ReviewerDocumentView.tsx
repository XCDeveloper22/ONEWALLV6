import { AlertTriangle, BookOpen, CheckCircle2, FileText, Lightbulb, ListChecks } from 'lucide-react';
import type { ReviewerOutput, SummaryOutput } from '../../types/reviewer';

interface ReviewerDocumentViewProps {
  material: ReviewerOutput | SummaryOutput;
}

export function ReviewerDocumentView({ material }: ReviewerDocumentViewProps) {
  const unclearNotes = material.unclearOrMissingNotes ?? [];

  if (material.kind === 'summary') {
    return (
      <article className="space-y-6 print:space-y-4">
        {/* Summary Header */}
        <header className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Study Summary · {material.style.replace(/-/g, ' ')}</span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#1C1014] dark:text-zinc-100 leading-tight">
            {material.title}
          </h2>
          <p className="text-sm sm:text-[15px] text-[#3E2A31] dark:text-zinc-200 leading-relaxed">
            {material.overview}
          </p>
          {material.sourceCoverageNote && (
            <p className="text-xs text-[#6F545D] dark:text-zinc-400 pt-2 border-t border-[#EFE2E6] dark:border-zinc-800">
              {material.sourceCoverageNote}
            </p>
          )}
        </header>

        {unclearNotes.length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-100 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>Source Clarity Notes</span>
            </div>
            <ul className="list-disc pl-5 space-y-1">
              {unclearNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Sections */}
        <div className="space-y-4">
          {material.sections.map((section, idx) => (
            <section
              key={`${section.heading}-${idx}`}
              className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                  {idx + 1}. {section.heading}
                </h3>
                {section.sourceReference && (
                  <span className="text-xs font-medium text-[#6F545D] dark:text-zinc-400">
                    {section.sourceReference}
                  </span>
                )}
              </div>

              {section.summary && (
                <p className="text-sm text-[#3E2A31] dark:text-zinc-200 leading-relaxed">
                  {section.summary}
                </p>
              )}

              {section.bullets.length > 0 && (
                <ul className="space-y-2 text-sm text-[#2D1D22] dark:text-zinc-200">
                  {section.bullets.map((bullet, bIdx) => (
                    <li key={bIdx} className="flex items-start gap-2.5 leading-relaxed">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 mt-2 shrink-0" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}

              {section.keyTerms && section.keyTerms.length > 0 && (
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {section.keyTerms.map((item, tIdx) => (
                    <div
                      key={tIdx}
                      className="p-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#EFE2E6] dark:border-zinc-800"
                    >
                      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {item.term}
                      </p>
                      <p className="text-xs text-[#3E2A31] dark:text-zinc-300 mt-1 leading-relaxed">
                        {item.definition}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>

        {/* Key Terms Glossary & Important Facts */}
        {material.keyTermsGlossary.length > 0 && (
          <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3">
            <h3 className="text-base font-bold text-[#1C1014] dark:text-zinc-100">
              Key Terms &amp; Definitions
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {material.keyTermsGlossary.map((entry, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#EFE2E6] dark:border-zinc-800"
                >
                  <dt className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                    {entry.term}
                  </dt>
                  <dd className="text-xs sm:text-sm text-[#4A353C] dark:text-zinc-300 mt-1 leading-relaxed">
                    {entry.definition}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {material.importantFacts.length > 0 && (
          <section className="p-5 sm:p-6 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/50 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Important Facts &amp; Concepts</span>
            </div>
            <ul className="space-y-1.5 text-sm text-[#1C1014] dark:text-zinc-200">
              {material.importantFacts.map((fact, idx) => (
                <li key={idx} className="flex items-start gap-2 leading-relaxed">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">•</span>
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    );
  }

  // Structured Study Reviewer
  return (
    <article className="space-y-6 print:space-y-4">
      <header className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          <span>Comprehensive Study Reviewer · {material.mainTopics.length} Topic{material.mainTopics.length === 1 ? '' : 's'}</span>
        </div>
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#1C1014] dark:text-zinc-100 leading-tight">
          {material.title}
        </h2>
        <p className="text-sm sm:text-[15px] text-[#3E2A31] dark:text-zinc-200 leading-relaxed">
          {material.introduction}
        </p>
        {material.sourceCoverageNote && (
          <p className="text-xs text-[#6F545D] dark:text-zinc-400 pt-2 border-t border-[#EFE2E6] dark:border-zinc-800">
            {material.sourceCoverageNote}
          </p>
        )}
      </header>

      {unclearNotes.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-100 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>Unreadable or Incomplete Material Notes</span>
          </div>
          <ul className="list-disc pl-5 space-y-1">
            {unclearNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Quick Topic Index */}
      {material.mainTopics.length > 2 && (
        <nav
          aria-label="Reviewer topic outline"
          className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 print:hidden"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-[#6F545D] dark:text-zinc-400 mb-2">
            Topic Outline
          </p>
          <div className="flex flex-wrap gap-2">
            {material.mainTopics.map((topic, idx) => (
              <a
                key={`toc-${idx}`}
                href={`#reviewer-topic-${idx}`}
                className="px-3 py-1.5 rounded-lg bg-[#FCF9FA] dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-[#E7D5DA] dark:border-zinc-700 text-xs font-medium text-[#1C1014] dark:text-zinc-200 transition-colors"
              >
                {idx + 1}. {topic.topicTitle}
              </a>
            ))}
          </div>
        </nav>
      )}

      {/* Detailed Topic Sections */}
      <div className="space-y-5">
        {material.mainTopics.map((topic, idx) => (
          <section
            id={`reviewer-topic-${idx}`}
            key={`${topic.topicTitle}-${idx}`}
            className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-4 break-inside-avoid"
          >
            <div className="pb-3 border-b border-[#EFE2E6] dark:border-zinc-800 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-serif text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                {idx + 1}. {topic.topicTitle}
              </h3>
              {topic.sourceReference && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {topic.sourceReference}
                </span>
              )}
            </div>

            {/* Detailed Explanation */}
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6F545D] dark:text-zinc-400">
                Detailed Explanation
              </h4>
              <p className="text-sm sm:text-[15px] text-[#2D1D22] dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                {topic.detailedExplanation}
              </p>
            </div>

            {/* Key Concepts */}
            {topic.keyConcepts.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#6F545D] dark:text-zinc-400">
                  Key Concepts
                </h4>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {topic.keyConcepts.map((concept, cIdx) => (
                    <li
                      key={cIdx}
                      className="flex items-start gap-2 p-2.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#EFE2E6] dark:border-zinc-800 text-sm text-[#1C1014] dark:text-zinc-200"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{concept}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Definitions & Important Terms */}
            {topic.definitions.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#6F545D] dark:text-zinc-400">
                  Important Terms &amp; Definitions
                </h4>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {topic.definitions.map((def, dIdx) => (
                    <div
                      key={dIdx}
                      className="p-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#EFE2E6] dark:border-zinc-800"
                    >
                      <dt className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {def.term}
                      </dt>
                      <dd className="text-xs sm:text-sm text-[#3E2A31] dark:text-zinc-300 mt-1 leading-relaxed">
                        {def.definition}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {/* Classifications / Lists */}
            {topic.classificationsOrLists.length > 0 && (
              <div className="space-y-2.5">
                {topic.classificationsOrLists.map((listBlock, lIdx) => (
                  <div
                    key={lIdx}
                    className="p-3.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/50 border border-[#EFE2E6] dark:border-zinc-800 space-y-1.5"
                  >
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#5C434B] dark:text-zinc-300">
                      {listBlock.title}
                    </h4>
                    <ul className="space-y-1 text-sm text-[#2D1D22] dark:text-zinc-200 list-disc pl-5">
                      {listBlock.items.map((item, iIdx) => (
                        <li key={iIdx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {/* Structured Comparison Tables */}
            {topic.tables.length > 0 && (
              <div className="space-y-3">
                {topic.tables.map((table, tbIdx) => (
                  <div key={tbIdx} className="space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#6F545D] dark:text-zinc-400">
                      {table.title}
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-[#E7D5DA] dark:border-zinc-800">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-[#FCF9FA] dark:bg-zinc-950 border-b border-[#E7D5DA] dark:border-zinc-800">
                            {table.headers.map((header, hIdx) => (
                              <th
                                key={hIdx}
                                className="px-3.5 py-2.5 font-bold text-[#1C1014] dark:text-zinc-100"
                              >
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFE2E6] dark:divide-zinc-800">
                          {table.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="bg-white dark:bg-zinc-900">
                              {row.map((cell, cellIdx) => (
                                <td
                                  key={cellIdx}
                                  className="px-3.5 py-2.5 text-[#3E2A31] dark:text-zinc-300 align-top"
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Examples & Important Facts */}
            {(topic.examplesFromMaterial.length > 0 || topic.importantFacts.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {topic.examplesFromMaterial.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/50 space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
                      Examples from Material
                    </h4>
                    <ul className="space-y-1 text-xs sm:text-sm text-[#1C1014] dark:text-zinc-200 list-disc pl-4">
                      {topic.examplesFromMaterial.map((ex, eIdx) => (
                        <li key={eIdx}>{ex}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {topic.importantFacts.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      Important Facts
                    </h4>
                    <ul className="space-y-1 text-xs sm:text-sm text-[#1C1014] dark:text-zinc-200 list-disc pl-4">
                      {topic.importantFacts.map((fact, fIdx) => (
                        <li key={fIdx}>{fact}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Key Points to Remember */}
            {topic.keyPointsToRemember.length > 0 && (
              <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Key Points to Remember</span>
                </div>
                <ul className="space-y-1 text-xs sm:text-sm text-[#1C1014] dark:text-zinc-200">
                  {topic.keyPointsToRemember.map((pt, pIdx) => (
                    <li key={pIdx} className="flex items-start gap-2">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Short Summary */}
            <div className="pt-2 border-t border-[#EFE2E6] dark:border-zinc-800 text-xs sm:text-sm text-[#4A353C] dark:text-zinc-300">
              <span className="font-bold text-[#1C1014] dark:text-zinc-100">Quick Recap: </span>
              {topic.shortSummary}
            </div>
          </section>
        ))}
      </div>

      {/* Overall Takeaways */}
      {material.overallKeyTakeaways.length > 0 && (
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3">
          <div className="flex items-center gap-2 text-base font-bold text-[#1C1014] dark:text-zinc-100">
            <ListChecks className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Overall Key Takeaways</span>
          </div>
          <ul className="space-y-2 text-sm text-[#2D1D22] dark:text-zinc-200">
            {material.overallKeyTakeaways.map((takeaway, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{takeaway}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
