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


def starters_for(kind: str) -> list[dict]:
    """Song-shaped dicts ready for job_from_song()."""
    return [{"title": title, "artist": artist, "album": artist}
            for title, artist in STARTERS.get(kind, [])]
