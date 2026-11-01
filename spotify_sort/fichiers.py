"""Lecture et écriture des fichiers d'état.

Le serveur lit ces fichiers pendant qu'un job les réécrit. Une écriture directe
expose un fichier à moitié écrit, et une coupure le laisse tronqué : tout passe
donc par un fichier temporaire voisin, publié d'un coup par `os.replace`.
"""

import json
import os
import tempfile
from pathlib import Path


def ecrire_texte(path: Path, text: str, mode: int | None = None) -> None:
    """Remplace `path` d'un seul coup. `mode` s'applique avant la publication."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporaire = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temporaire, mode if mode is not None else _mode_actuel(path))
        os.replace(temporaire, path)
    except BaseException:
        Path(temporaire).unlink(missing_ok=True)
        raise


def _mode_actuel(path: Path) -> int:
    """Droits à conserver, ceux d'une création ordinaire pour un fichier neuf."""
    try:
        return path.stat().st_mode & 0o777
    except FileNotFoundError:
        return 0o644


def ecrire_json(path: Path, data, mode: int | None = None) -> None:
    ecrire_texte(path, json.dumps(data, ensure_ascii=False, indent=2), mode)


def lire_json(path: Path):
    """Contenu de `path`, ou None s'il est absent ou illisible."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
