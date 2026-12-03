import { LIVE_SPORTS, SPORT_NAMES, type Sport } from '@uf/core';
import { upcomingSeason } from '@uf/stats';
import { easternDate } from '@uf/core';

const month = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Checkboxes for the sports a league plays, with each one's season dates. */
export function SportPicker({ selected = ['NBA'] }: { selected?: Sport[] }) {
  const today = easternDate();
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 6 }}>
      <legend className="muted small" style={{ marginBottom: 4 }}>Sports</legend>
      {LIVE_SPORTS.map((s) => {
        const [start, end] = upcomingSeason(s, today);
        const live = start <= today;
        return (
          <label key={s} style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--fg)', fontSize: 15 }}>
            <input type="checkbox" name="sports" value={s} defaultChecked={selected.includes(s)} />
            {SPORT_NAMES[s]}
            <span className="muted small">{live ? `in season until ${month(end)}` : `starts ${month(start)}`}</span>
          </label>
        );
      })}
      <span className="muted small">Football and baseball are coming later.</span>
    </fieldset>
  );
}
