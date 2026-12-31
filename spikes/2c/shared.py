"""How this side opens a file in a folder that a container can write to.

A container could put a link there and make us read or write a file somewhere else. So a link is never followed, and
anything that is not a plain file is refused. Our own logs and results live in a folder that no container ever sees.
"""
import os, stat


class NotPlain(Exception):
    """A link, a pipe, a folder or a device stands where a plain file must be."""


def open_shared(path, flags=os.O_RDONLY):
    try:
        fd = os.open(path, flags | os.O_NOFOLLOW | os.O_NONBLOCK)  # NONBLOCK: a pipe must not make us wait for ever
    except OSError as e:
        if os.path.lexists(path) and not stat.S_ISREG(os.lstat(path).st_mode):
            raise NotPlain(f"{os.path.basename(path)} is not a plain file") from e
        raise
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        raise NotPlain(f"{os.path.basename(path)} is not a plain file")
    return fd


def read_shared(path):
    with open(open_shared(path), "rb") as f:
        return f.read()


def write_shared(path, raw):
    """Write over a plain file that is already there."""
    with open(open_shared(path, os.O_WRONLY | os.O_TRUNC), "wb") as f:
        f.write(raw)
