import { useState } from "react";
import { Link } from "react-router";
import { api, type Job } from "../api/client";
import { keys, queryClient, useDownloads } from "../api/hooks";
import { DownloadOptions, JobArt, startDownload } from "../components/downloads";
import { Icon } from "../components/Icon";
import { Empty, Loading, toast } from "../components/ui";
import { playTracks } from "../lib/actions";
import { plural } from "../lib/format";

const LABEL: Record<string, string> = {
  queued: "Waiting", searching: "Finding a free copy", downloading: "Downloading", saving: "Saving",
  done: "Done", error: "Failed", cancelled: "Cancelled",
};

export function DownloadsPage() {
  const { data, isLoading } = useDownloads();
  const [link, setLink] = useState("");
  const jobs = data?.jobs ?? [];
  const finished = jobs.filter((j) => !j.active).length;

  return (
    <div className="page">
      <header className="pageHead split">
        <div>
          <h1 className="display">Downloads</h1>
          <p className="lede">{data?.active ? `${plural(data.active, "song")} on the way. You can keep listening while they finish.`
            : "Songs you download land here first, then in your library."}</p>
        </div>
        {finished > 0 && (
          <button className="btn ghost" type="button" onClick={async () => {
            await api.clearFinished();
            void queryClient.invalidateQueries({ queryKey: keys.downloads });
          }}>Clear finished</button>
        )}
      </header>

      <form className="actions" onSubmit={async (e) => {
        e.preventDefault();
        if (!link.trim()) return;
        if (await startDownload([], { url: link.trim() })) setLink("");
      }}>
        <label className="filter" style={{ flex: "1 1 320px", maxWidth: 560 }}>
          <Icon name="link" />
          <span className="visuallyHidden">Paste a link</span>
          <input style={{ width: "100%" }} value={link} onChange={(e) => setLink(e.target.value)}
            placeholder="Paste a YouTube, Spotify or Apple Music link" />
        </label>
        <button className="btn primary" type="submit" disabled={!link.trim()}><Icon name="download" />Download</button>
        <DownloadOptions />
      </form>

      {isLoading ? <Loading /> : jobs.length ? (
        <div className="jobs">{jobs.map((j) => <JobRow key={j.id} job={j} />)}</div>
      ) : (
        <Empty title="No downloads yet" action={<Link className="btn primary" to="/search">Search for a song</Link>}>
          Search any song, then press the download button next to it.
        </Empty>
      )}
    </div>
  );
}

function JobRow({ job }: { job: Job }) {
  const refresh = () => void queryClient.invalidateQueries({ queryKey: keys.downloads });
  return (
    <div className="job" data-status={job.status}>
      <JobArt job={job} />
      <div className="jobMain">
        <span className="jobTitle">{job.title || "Link"}{job.variant === "8d" && <span className="tag">8D</span>}</span>
        <span className="jobArtist">{[job.artist, job.playlist ? `into ${job.playlist}` : job.album].filter(Boolean).join(", ")}</span>
        <div className="jobBar"><span style={{ ["--p" as string]: job.progress }} /></div>
      </div>
      <div className="jobState">
        <span className="jobMsg">{job.message || LABEL[job.status] || job.status}</span>
        {job.matched_url && <a className="jobMatch" href={job.matched_url} target="_blank" rel="noreferrer">{job.matched || "Source"}</a>}
      </div>
      <div className="jobActions">
        {job.status === "done" && job.track && (
          <button className="iconBtn round" type="button" aria-label={`Play ${job.title}`}
            onClick={() => playTracks([job.track!], 0, { label: "Downloads", url: "/downloads" })}><Icon name="play" /></button>
        )}
        {(job.status === "error" || job.status === "cancelled") && (
          <button className="iconBtn round" type="button" aria-label={`Try ${job.title} again`}
            onClick={() => api.retry(job.id).then(refresh).catch((e) => toast(e.message, "error"))}><Icon name="retry" /></button>
        )}
        {job.active && (
          <button className="iconBtn round" type="button" aria-label={`Cancel ${job.title}`}
            onClick={() => api.cancel(job.id).then(refresh).catch((e) => toast(e.message, "error"))}><Icon name="close" /></button>
        )}
      </div>
    </div>
  );
}
