import { useMemo } from "react";
import { Link } from "react-router";
import { useLibrary } from "../api/hooks";
import { lineup } from "../lib/lineup";

/** Home's way into the festival: a wristband with your headliners woven into it. */
export function LineupBand() {
  const { data } = useLibrary();
  const names = useMemo(() => lineup(data?.songs ?? []).slice(0, 6).map((a) => a.name), [data]);
  if (names.length < 3) return null;
  return (
    <Link className="lineupBand" to="/festival">
      <span className="lineupBandNames">{names.map((n) => <span key={n}>{n}</span>)}</span>
      <span className="lineupBandGo">See your line-up</span>
    </Link>
  );
}
