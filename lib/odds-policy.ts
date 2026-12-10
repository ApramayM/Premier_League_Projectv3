// When bookmaker odds are refreshed, and how long a refreshed quote stays usable.
//
// Odds refresh three times between matchweeks: after the last match of one matchweek, halfway
// through the gap, and shortly before the next matchweek's first kickoff. A refresh becomes due at
// its scheduled time and is made by the first visit (or the daily job) after it; nobody can bet
// without visiting, so odds are always current for the people who see them.

const HOUR = 3600_000;
/** Quotes stay usable this long; long enough to span an international break between refreshes. */
export const ODDS_REFRESH_MS = 8 * 24 * HOUR;
/** Kickoffs further apart than this belong to different matchweeks (within one: at most ~28h). */
export const MATCHWEEK_GAP_MS = 36 * HOUR;
/** A match is over by this long after kickoff (90 minutes, half-time and stoppage time). */
export const MATCH_LENGTH_MS = 2.5 * HOUR;
/** The pre-matchweek refresh happens this long before the first kickoff. */
export const PRE_KICKOFF_MS = 1.5 * HOUR;
const MIN_SPACING_MS = 3 * HOUR;

export function snapshotIsFresh(snapshotAt: number, now = Date.now()) {
  return Number.isFinite(snapshotAt) && snapshotAt > 0 && now - snapshotAt < ODDS_REFRESH_MS && snapshotAt <= now + 60000;
}

/** Group kickoffs into matchweeks as they are played (robust to postponed fixtures moved months later). */
export function matchweeks(kickoffs: (string | null)[]) {
  const times = kickoffs.map((k) => (k ? Date.parse(k) : NaN)).filter(Number.isFinite).sort((a, b) => a - b);
  const weeks: { first: number; last: number }[] = [];
  for (const t of times) {
    const current = weeks.at(-1);
    if (current && t - current.last <= MATCHWEEK_GAP_MS) current.last = t;
    else weeks.push({ first: t, last: t });
  }
  return weeks;
}

/** Scheduled refresh times, ascending: after each matchweek, mid-gap, and before the next one starts. */
export function refreshSchedule(kickoffs: (string | null)[]) {
  const weeks = matchweeks(kickoffs), slots: number[] = [];
  weeks.forEach((week, i) => {
    const before = week.first - PRE_KICKOFF_MS;
    if (i > 0) {
      const after = weeks[i - 1].last + MATCH_LENGTH_MS;
      if (before > after) slots.push(after, Math.round((after + before) / 2));
    }
    slots.push(before);
  });
  // Drop slots crowded together (short midweek gaps): a refresh is pointless within three hours of another.
  return slots.sort((a, b) => a - b).filter((t, i, all) => i === all.length - 1 || all[i + 1] - t >= MIN_SPACING_MS);
}

/** The most recent scheduled refresh at or before `now`, or null if none has come due yet. */
export function dueSlot(schedule: number[], now = Date.now()) {
  let due: number | null = null;
  for (const t of schedule) if (t <= now) due = t;
  return due;
}
