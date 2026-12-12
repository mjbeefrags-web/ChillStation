import { usePortrait } from "../api/hooks";
import { Icon } from "../components/Icon";
import { Empty, Loading, Notice } from "../components/ui";

export function PortraitPage() {
  const { data, isLoading, error } = usePortrait();
  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title="Couldn't read your portrait">{error?.message}</Notice>;

  if (!data.enough_data) {
    return (
      <div className="page portrait">
        <Empty title={data.name}>{data.portrait}</Empty>
      </div>
    );
  }

  return (
    <div className="page portrait" style={{ ["--soul" as string]: data.color }}>
      <header className="portraitHero">
        <div className="portraitOrb" aria-hidden="true" style={{ ["--energy" as string]: String(data.energy) }} />
        <p className="portraitKicker">Your music, read back to you</p>
        <h1 className="portraitName">{data.name}</h1>
        <p className="portraitTagline">{data.tagline}</p>
      </header>

      <p className="portraitProse">{data.portrait}</p>

      {data.keywords.length > 0 && (
        <div className="portraitWords">
          {data.keywords.map((w) => <span key={w} className="portraitWord">{w}</span>)}
        </div>
      )}

      {data.traits.length > 0 && (
        <div className="portraitTraits">
          {data.traits.map((t) => (
            <article key={t.title} className="portraitTrait">
              <h3>{t.title}</h3>
              <p>{t.detail}</p>
            </article>
          ))}
        </div>
      )}

      {data.top_artists.length > 0 && (
        <section className="portraitArtists">
          <h2>The voices at your centre</h2>
          <p>{data.top_artists.join(" · ")}</p>
        </section>
      )}

      <p className="portraitNote">
        <Icon name="bulb" />
        Drawn from your own library — no account, no cloud. {data.generated_by === "ai" ? "Written with help from an AI." : "Figured out right here on your ChillStation."}
      </p>
    </div>
  );
}
