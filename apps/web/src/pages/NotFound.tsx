import { Link } from "react-router";
import { Empty } from "../components/ui";

export function NotFound() {
  return (
    <div className="page" style={{ paddingTop: 40 }}>
      <Empty title="This page doesn't exist" action={<Link className="btn primary" to="/">Go home</Link>}>
        The link may be old, or the playlist was deleted.
      </Empty>
    </div>
  );
}
