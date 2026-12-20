"""Curated starting points for the podcast, audiobook and esoteric shelves.

No audio ships with ChillStation. These are opt-in: when a listener taps "Add starter
picks", each entry is queued as a download that searches YouTube for a public upload.
What turns up depends on what's available there; the listener can always paste a
specific YouTube link from Search instead.
"""
from __future__ import annotations

# (episode/book title — carries the search hint, show/author). The downloader searches
# YouTube for "<author> - <title>", so the title words are chosen to find a public upload.
STARTERS: dict[str, list[tuple[str, str]]] = {
    "podcast": [
        ("Elon Musk full episode", "The Joe Rogan Experience"),
        ("Lex Fridman full episode", "The Joe Rogan Experience"),
        ("full episode on intelligence", "Lex Fridman Podcast"),
        ("sleep and focus full episode", "Huberman Lab"),
        ("full episode", "The Diary Of A CEO"),
    ],
    "audiobook": [
        ("Man and His Symbols full audiobook", "Carl Jung"),
        ("Modern Man in Search of a Soul full audiobook", "Carl Jung"),
        ("Meditations full audiobook", "Marcus Aurelius"),
        ("Man's Search for Meaning full audiobook", "Viktor Frankl"),
        ("The Art of War full audiobook", "Sun Tzu"),
    ],
    "esoteric": [
        ("The Secret Teachings of All Ages full audiobook", "Manly P. Hall"),
        ("The Kybalion full audiobook", "The Three Initiates"),
        ("The Nature of Consciousness full lecture", "Alan Watts"),
        ("The Red Book readings", "Carl Jung"),
        ("The Emerald Tablet full reading", "Hermes Trismegistus"),
    ],
}


# The most popular shows and books, for the "Popular" row on each shelf. Each is added one
# at a time by the listener. Podcasts: shows their creators publish free on YouTube; the
# search asks for the latest full episode. Audiobooks: public-domain classics, searched as
# LibriVox readings (free, volunteer-read, public domain), never commercial recordings.
# (search title, show/author, one-line blurb)
POPULAR: dict[str, list[tuple[str, str, str]]] = {
    "podcast": [
        ("latest full episode", "The Joe Rogan Experience", "Long-form conversations, the world's biggest podcast"),
        ("latest full episode", "Call Her Daddy", "Alex Cooper on dating, culture and celebrities"),
        ("latest full episode", "Huberman Lab", "Neuroscience tools for sleep, focus and health"),
        ("latest full episode", "The Diary Of A CEO", "Steven Bartlett's deep interviews"),
        ("latest full episode", "Lex Fridman Podcast", "AI, science, history and power"),
        ("latest full episode", "This Past Weekend w/ Theo Von", "Theo Von's comedy conversations"),
        ("latest full episode", "Crime Junkie", "True crime, every Monday"),
        ("latest full episode", "SmartLess", "Jason Bateman, Sean Hayes and Will Arnett"),
        ("latest full episode", "New Heights with Jason and Travis Kelce", "Football and family"),
        ("latest full episode", "The Mel Robbins Podcast", "Practical advice to change your life"),
        ("latest full episode", "Armchair Expert with Dax Shepard", "The messiness of being human"),
        ("latest full episode", "Shawn Ryan Show", "Veterans, spies and survivors"),
        ("latest full episode", "Modern Wisdom", "Chris Williamson on life's big questions"),
        ("latest full episode", "Impaulsive", "Logan Paul and friends"),
        ("latest full episode", "Flagrant", "Andrew Schulz's no-filter comedy pod"),
        ("latest full episode", "Club Shay Shay", "Shannon Sharpe's sports and culture talk"),
        ("latest full episode", "Rotten Mango", "Stephanie Soo's storytelling true crime"),
        ("latest full episode", "Stuff You Should Know", "How everything works"),
        ("latest full episode", "The Mark Normand Podcast", "Stand-up and silly talk"),
        ("latest full episode", "Pod Save America", "US politics, weekly"),
    ],
    "audiobook": [
        ("Pride and Prejudice LibriVox full audiobook", "Jane Austen", "The best-loved romance in English"),
        ("The Adventures of Sherlock Holmes LibriVox full audiobook", "Arthur Conan Doyle", "Twelve classic cases"),
        ("The Great Gatsby full audiobook", "F. Scott Fitzgerald", "Jazz-age dreams on Long Island"),
        ("Frankenstein LibriVox full audiobook", "Mary Shelley", "The original science-fiction horror"),
        ("Dracula LibriVox full audiobook", "Bram Stoker", "The vampire novel that started it all"),
        ("Meditations LibriVox full audiobook", "Marcus Aurelius", "A Roman emperor's private notes on living well"),
        ("The Art of War LibriVox full audiobook", "Sun Tzu", "Strategy, in thirteen chapters"),
        ("The Count of Monte Cristo LibriVox full audiobook", "Alexandre Dumas", "Betrayal, escape and revenge"),
        ("Alice's Adventures in Wonderland LibriVox full audiobook", "Lewis Carroll", "Down the rabbit hole"),
        ("The Picture of Dorian Gray LibriVox full audiobook", "Oscar Wilde", "Beauty, vanity and a cursed portrait"),
        ("Moby Dick LibriVox full audiobook", "Herman Melville", "Ahab and the white whale"),
        ("The Prince LibriVox full audiobook", "Niccolo Machiavelli", "The handbook of power"),
        ("Jane Eyre LibriVox full audiobook", "Charlotte Bronte", "A governess, a secret, a great love"),
        ("Treasure Island LibriVox full audiobook", "Robert Louis Stevenson", "Pirates and buried gold"),
        ("The Odyssey LibriVox full audiobook", "Homer", "The ten-year voyage home"),
        ("Strange Case of Dr Jekyll and Mr Hyde LibriVox full audiobook", "Robert Louis Stevenson", "Two men in one"),
        ("Little Women LibriVox full audiobook", "Louisa May Alcott", "Four sisters growing up"),
        ("Walden LibriVox full audiobook", "Henry David Thoreau", "Two years living simply in the woods"),
        ("The Adventures of Tom Sawyer LibriVox full audiobook", "Mark Twain", "Mischief on the Mississippi"),
        ("Wuthering Heights LibriVox full audiobook", "Emily Bronte", "Wild love on the moors"),
    ],
}


def _display(kind: str, search: str, artist: str, blurb: str) -> tuple[str, str]:
    """(card title, card subtitle): the show for podcasts; the book and its author for audiobooks."""
    if kind == "audiobook":
        book = search.replace(" LibriVox full audiobook", "").replace(" full audiobook", "")
        return book, f"{artist} · {blurb}"
    return artist, blurb


def popular_for(kind: str) -> list[dict]:
    out = []
    for i, (search, artist, blurb) in enumerate(POPULAR.get(kind, [])):
        title, by = _display(kind, search, artist, blurb)
        out.append({"index": i, "title": title, "by": by, "search": search, "album": artist})
    return out


def popular_song(kind: str, index: int) -> dict | None:
    items = POPULAR.get(kind, [])
    if not 0 <= index < len(items):
        return None
    title, artist, _ = items[index]
    return {"title": title, "artist": artist, "album": artist}


def starters_for(kind: str) -> list[dict]:
    """Song-shaped dicts ready for job_from_song()."""
    return [{"title": title, "artist": artist, "album": artist}
            for title, artist in STARTERS.get(kind, [])]
