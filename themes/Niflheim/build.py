"""Build the standalone theme from a pinned upstream copy and personal CSS."""
from pathlib import Path


def build():
    root = Path(__file__).resolve().parent
    upstream = (root / "upstream.css").read_bytes()
    # Remove the legacy press-to-zoom rule. Obsidian supplies its own lightbox.
    start = upstream.index(b"body:not(.ss-zoom-off) .view-content .image-embed:")
    end = upstream.index(b"body:not(.ss-zoom-off) .view-content div:not(.canvas-node-content) img", start)
    upstream = upstream[:start] + upstream[end:]
    personal = (root / "personal.css").read_bytes()
    output = upstream + b"\n\n" + personal
    (root / "theme.css").write_bytes(output)
    print(f"Built {root / 'theme.css'} ({len(output)} bytes)")


if __name__ == "__main__":
    build()
