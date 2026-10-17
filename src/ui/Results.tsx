/**
 * The results tabs (phase 07): Overview gathers the year, the design days,
 * load frequency, typical days and the summary, as the mockup lays them out;
 * every other tab is one of them on its own. Stats is `StatsPanel`; Learn
 * opens from the header.
 */
import { DesignDayChart } from '../charts/DesignDayChart';
import { FrequencyChart } from '../charts/FrequencyChart';
import { MonthlyChart } from '../charts/MonthlyChart';
import { SummaryTable } from '../charts/SummaryTable';
import { TypicalDays } from '../charts/TypicalDays';
import { YearChart } from '../charts/YearChart';
import type { TabId } from '../config/copy';
import { CHARTS } from '../config/copy';
import { buildingType } from '../model/buildingTypes';
import type { UnitSystem } from '../model/units';
import type { Workspace } from './useWorkspace';

export function Results({ tab, w, units }: { tab: Exclude<TabId, 'stats'>; w: Workspace; units: UnitSystem }) {
  const r = w.run.result;
  const input = w.run.input;
  const weather = w.run.weather;
  if (!r || !input || !weather) return null;
  const mix = w.project.mix.map((m) => `${buildingType(m.id).label} ${Math.round(m.pct)}%`).join(' / ');
  const subtitle = CHARTS.exportSubtitle(w.project.example.length > 0, mix, w.place?.label.split(',').slice(0, 2).join(',') ?? weather.site.label, weather.label);
  const coolingDesign = r.design.cooling !== null;
  const year = <YearChart profile={r.profile} units={units} firstWeekday={weather.firstWeekday} dryBulbC={weather.dryBulbC} exportSubtitle={subtitle} />;
  const design = <DesignDayChart design={r.design} profile={r.profile} units={units} exportSubtitle={subtitle} />;
  const frequency = <FrequencyChart profile={r.profile} units={units} exportSubtitle={subtitle} />;
  const typical = <TypicalDays profile={r.profile} firstWeekday={weather.firstWeekday} units={units} exportSubtitle={subtitle} />;
  const summary = <SummaryTable m={r.metrics} coolingDesign={coolingDesign} units={units} />;
  switch (tab) {
    case 'overview':
      return (
        <div className="results-stack">
          {year}
          <div className="results-pair">
            {design}
            {frequency}
          </div>
          {typical}
          {summary}
        </div>
      );
    case 'year':
      return year;
    case 'design':
      return design;
    case 'typical':
      return typical;
    case 'frequency':
      return frequency;
    case 'monthly':
      return <MonthlyChart profile={r.profile} units={units} exportSubtitle={subtitle} />;
    case 'table':
      return summary;
  }
}
