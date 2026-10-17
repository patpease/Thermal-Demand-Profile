/**
 * Where a value came from, beside the value (rule 8). The chip's title is
 * the full citation; the visible word is one of SOURCE_CHIPS. A missing value
 * is a dashed outline in ink: no series hue stands in for a warning (rule 10).
 */
import { SOURCE_CHIPS } from '../config/copy';
import type { FieldSource } from '../model/project';

export function SourceChip({ source }: { source: FieldSource | undefined }) {
  if (!source) return null;
  return (
    <span className={`chip chip-${source.kind}`} title={source.text}>
      {SOURCE_CHIPS[source.kind]}
    </span>
  );
}
