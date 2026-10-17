/**
 * Learn, opened from the header (owner, R1): the method, every source, and
 * the scope and limitations — which appear nowhere else in the tool (rule
 * 9). This building's own numbers are the Stats tab (`StatsPanel.tsx`).
 */
import { LEARN_COPY as C } from '../config/copy';
import { LEARN, SOURCES } from '../education/learn';
import type { UnitSystem } from '../model/units';

export function LearnPanel({ units }: { units: UnitSystem }) {
  return (
    <article className="learn" aria-labelledby="learn-heading">
      <h2 id="learn-heading" className="display">
        {C.heading}
      </h2>
      {LEARN.map((section) => (
        <section key={section.id} id={`learn-${section.id}`} className="learn-section">
          <h3>{section.title}</h3>
          {section.paragraphs.map((p, i) => (
            <p key={i}>{typeof p === 'function' ? p(units) : p}</p>
          ))}
        </section>
      ))}
      <section className="learn-section">
        <h3>{C.sourcesHeading}</h3>
        <ol className="sources">
          {Object.entries(SOURCES).map(([id, text]) => (
            <li key={id} id={`source-${id}`}>
              {text}
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
