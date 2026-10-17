/**
 * Read an EPW (and optionally its DDY) the way the tool will, and print what
 * came out: the year's problems, the header's published conditions, the
 * DDY's design days with their taus, and the conditions derived from the
 * hours themselves. For checking a real file without committing it.
 *
 *   npm run check:weather -- path/to/file.epw [path/to/file.ddy]
 */
import { readFileSync } from 'node:fs';

import { deriveDesignConditions, parseDdy, parseEpw, yearProblems } from '../packages/weather/src/index.ts';

const [epwPath, ddyPath] = process.argv.slice(2);
if (!epwPath) {
  console.error('Usage: npm run check:weather -- file.epw [file.ddy]');
  process.exit(1);
}

const epw = parseEpw(readFileSync(epwPath, 'utf8'));
console.log('EPW problems:', epw.problems.length ? epw.problems : 'none');
if (!epw.year) process.exit(1);
console.log('Site:', epw.year.site, 'first weekday (0 = Monday):', epw.year.firstWeekday);
console.log('Year problems:', yearProblems(epw.year).length ? yearProblems(epw.year) : 'none');
console.log('Published (header):', epw.designConditions ?? 'none');
const d = deriveDesignConditions([epw.year]);
console.log('Derived:', {
  basis: d.basis,
  heating996: d.heating996,
  heating99: d.heating99,
  cooling04: d.cooling04,
  hottestMonth: d.hottestMonth,
  coolingDailyRange: Number(d.coolingDailyRange.toFixed(1)),
});

if (ddyPath) {
  const ddy = parseDdy(readFileSync(ddyPath, 'utf8'));
  console.log('DDY problems:', ddy.problems.length ? ddy.problems : 'none', `(${ddy.all.length} design days)`);
  console.log('DDY heating 99.6%:', ddy.heating996?.maxDryBulb, '99%:', ddy.heating99?.maxDryBulb);
  const c = ddy.coolingAnnual['0.4'];
  console.log('DDY cooling 0.4%:', c && { db: c.maxDryBulb, mcwb: c.wetBulb, range: c.dailyRange, taub: c.taub, taud: c.taud });
  console.log('DDY monthly 0.4% (db, mcwb, taub, taud):');
  ddy.coolingMonthly['0.4']?.forEach((m, i) => console.log(`  ${i + 1}`, m && [m.maxDryBulb, m.wetBulb, m.taub, m.taud]));
}
