import { useEffect, useState } from "react";
import { native, type UpdateEvent } from "../lib/native";
import { Icon } from "./Icon";

/** Desktop only: the bar that appears when a new version has downloaded, so the
 *  user can restart straight into it. A no-op in the browser (no native bridge). */
export function UpdatePrompt() {
  const [event, setEvent] = useState<UpdateEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => native?.onUpdate(setEvent), []);

  if (!event || event.status === "available") return null;

  if (event.status === "downloading") {
    return (
      <div className="updateBar isDownloading" role="status">
        <span className="spinner" />
        <span className="updateText"><strong>Downloading update…</strong>{typeof event.percent === "number" ? ` ${event.percent}%` : ""}</span>
      </div>
    );
  }

  const restart = () => {
    setInstalling(true);
    void native?.installUpdate().finally(() => setInstalling(false));
  };
  return (
    <div className="updateBar" role="alert">
      <span className="updateSpark"><Icon name="sparkles" /></span>
      <span className="updateText">
        <strong>ChillStation {event.version} is ready</strong>
        <span>Restart to load the newest features. A quick tour plays after.</span>
      </span>
      <button className="btn primary" type="button" disabled={installing} onClick={restart}>
        <Icon name="retry" />{installing ? "Restarting…" : "Restart to update"}
      </button>
    </div>
  );
}
