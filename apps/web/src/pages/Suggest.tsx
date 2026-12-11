import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { request, type Suggestion } from "../api/client";
import { useSystem } from "../api/hooks";
import { Icon } from "../components/Icon";
import { Empty, Loading, Notice, toast } from "../components/ui";
import { plural } from "../lib/format";

/** Where suggestions go. A self-hosted station collects its own unless VITE_FEEDBACK_API points at the project's hub. */
const HUB = (import.meta.env.VITE_FEEDBACK_API as string | undefined)?.replace(/\/$/, "") ?? "";
const base = `${HUB}/api/v1/suggestions`;

function voterId(): string {
  let id = localStorage.getItem("chill.voter");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("chill.voter", id);
  }
  return id;
}

const KINDS = { feature: "New feature", improvement: "Make something better", bug: "Something's broken" } as const;
type Kind = keyof typeof KINDS;

export function SuggestPage() {
  const { data: system } = useSystem();
  const qc = useQueryClient();
  const voter = voterId();
  const [sort, setSort] = useState<"top" | "new">("top");
  const { data, isLoading, error } = useQuery({
    queryKey: ["suggestions", sort],
    queryFn: () => request<Suggestion[]>(`${base}?sort=${sort}&voter=${voter}`, HUB ? { credentials: "omit" } : {}),
  });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<Kind>("feature");
  const [honey, setHoney] = useState("");
  const [busy, setBusy] = useState(false);

  const repo = system?.github_repo ?? "mjbeefrags-web/ChillStation";
  const issueUrl = `https://github.com/${repo}/issues/new?labels=${kind === "bug" ? "bug" : "idea"}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;

  const submit = async () => {
    setBusy(true);
    try {
      await request<Suggestion>(base, { method: "POST", json: { title, body, kind, voter, website: honey }, ...(HUB ? { credentials: "omit" } : {}) });
      toast("Thanks! Your idea is on the board.");
      setTitle("");
      setBody("");
      void qc.invalidateQueries({ queryKey: ["suggestions"] });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const vote = async (s: Suggestion) => {
    if (s.voted) return;
    qc.setQueryData<Suggestion[]>(["suggestions", sort], (old) => old?.map((x) => (x.id === s.id ? { ...x, voted: true, votes: x.votes + 1 } : x)));
    await request(`${base}/${s.id}/vote`, { method: "POST", json: { voter }, ...(HUB ? { credentials: "omit" } : {}) })
      .catch((e) => toast((e as Error).message, "error"));
  };

  return (
    <div className="page">
      <header className="pageHead">
        <h1 className="display">Suggest a feature</h1>
        <p className="lede">ChillStation is built in the open. Tell us what would make it better, and vote for the ideas you want most.</p>
      </header>
      <div className="suggestGrid">
        <div>
          <div className="libraryBar">
            <div className="chips" role="tablist" aria-label="Sort">
              <button type="button" role="tab" className="chip" aria-selected={sort === "top"} onClick={() => setSort("top")}>Most wanted</button>
              <button type="button" role="tab" className="chip" aria-selected={sort === "new"} onClick={() => setSort("new")}>Newest</button>
            </div>
          </div>
          {isLoading ? <Loading /> : error ? <Notice title="The idea board isn't available">{error.message}</Notice> : data?.length ? (
            <div className="ideas">
              {data.map((s) => (
                <article key={s.id} className="idea">
                  <button type="button" className="vote" aria-pressed={s.voted} disabled={s.voted}
                    aria-label={s.voted ? `You voted for ${s.title}. ${plural(s.votes, "vote")}` : `Vote for ${s.title}. ${plural(s.votes, "vote")}`}
                    onClick={() => void vote(s)}>
                    <Icon name="arrow-up" />{s.votes}
                  </button>
                  <div>
                    <h3>{s.title}</h3>
                    {s.body && <p>{s.body}</p>}
                    <div className="ideaMeta">
                      <span className="status" data-status={s.status}>{{ open: "Open", planned: "Planned", shipped: "Shipped" }[s.status] ?? s.status}</span>
                      <span className="tag muted">{KINDS[s.kind as Kind] ?? s.kind}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : <Empty title="No ideas yet">Be the first. What should ChillStation do next?</Empty>}
        </div>
        <form className="suggestForm" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <h2>Your idea</h2>
          <label className="field">
            <span>What kind?</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field">
            <span>In one line</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={4} maxLength={120}
              placeholder="Crossfade between songs" />
          </label>
          <label className="field">
            <span>Details <small>(optional)</small></span>
            <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000}
              placeholder="What would you use it for?" />
          </label>
          <label className="honey" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={honey} onChange={(e) => setHoney(e.target.value)} /></label>
          <button className="btn primary" type="submit" disabled={busy || title.trim().length < 4}>{busy ? "Sending…" : "Send idea"}</button>
          <p className="fineprint" style={{ margin: "14px 0 0" }}>
            Prefer GitHub? <a className="pillLink" href={issueUrl} target="_blank" rel="noreferrer">Open it as an issue</a>
          </p>
        </form>
      </div>
    </div>
  );
}
