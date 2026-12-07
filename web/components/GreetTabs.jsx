import { NavLink } from 'react-router-dom';

export default function GreetTabs() {
  return (
    <nav className="seg links">
      <NavLink to="/thanks" end>🙏 धन्यवाद</NavLink>
      <NavLink to="/birthdays">🎂 वाढदिवस</NavLink>
    </nav>
  );
}
