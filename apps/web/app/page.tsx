import { demoLeague } from '@uf/core';

export default function Home() {
  const league = demoLeague();
  return (
    <main>
      <h1>{league.name}</h1>
      <p className="sub">
        {league.weekCount} weeks · first half {league.firstHalfWeeks} weeks · NFL, NHL, NBA, MLB
      </p>
      <h2>Standings</h2>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th className="num">W-L-T</th>
            <th className="num">Points for</th>
          </tr>
        </thead>
        <tbody>
          {league.standings.map((r, i) => (
            <tr key={r.teamId}>
              <td>{i + 1}</td>
              <td>{r.teamId}</td>
              <td className="num">{`${r.wins}-${r.losses}-${r.ties}`}</td>
              <td className="num">{r.pointsFor.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
