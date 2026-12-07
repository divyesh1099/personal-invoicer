import { MONTHS } from '../api.js';

/** Day + month (+ optional year). value: { day, month, year } or null. */
export default function BirthdayInput({ value, onChange }) {
  const v = value || { day: '', month: '', year: '' };
  const set = (k) => (e) => {
    const next = { ...v, [k]: e.target.value ? Number(e.target.value) : '' };
    onChange(next.day || next.month || next.year ? next : null);
  };
  return (
    <div className="bday-input">
      <select value={v.day || ''} onChange={set('day')} aria-label="दिवस">
        <option value="">दिवस</option>
        {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
      </select>
      <select value={v.month || ''} onChange={set('month')} aria-label="महिना">
        <option value="">महिना</option>
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <input type="number" inputMode="numeric" placeholder="वर्ष (ऐच्छिक)" value={v.year || ''} onChange={set('year')} min="1900" max="2100" />
    </div>
  );
}

export const birthdayBody = (b) => (b && b.day && b.month ? { birthDay: b.day, birthMonth: b.month, birthYear: b.year || null } : { birthday: '' });
