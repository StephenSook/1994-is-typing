"""Takes files out of a folder that a stranger's program could write to. Nothing in that folder is believed.

Every folder and file is opened by its parent, without following links, and looked at after it is open. So a link that
appears between the look and the read changes nothing. Only normal files come out, with a limit on size, number and depth.
"""
import os, stat

FILE, ALL, COUNT, DEPTH = 64 << 20, 256 << 20, 2000, 8
FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC


class Untrusted(Exception):
    """Something in the folder is not a normal file, or it is too much."""


def fetch(shared, name, to, file=FILE, all=ALL, count=COUNT):
    """Copies the folder `name` inside `shared` to the new folder `to`."""
    left = {"bytes": all, "files": count}

    def folder(parent, name, to, depth):
        if depth > DEPTH:
            raise Untrusted("folders in folders without end")
        try:
            here = os.open(name, FLAGS | os.O_DIRECTORY, dir_fd=parent)
        except OSError:
            raise Untrusted("not a normal folder") from None
        try:
            os.mkdir(to, 0o700)
            for n in sorted(os.listdir(here)):
                left["files"] -= 1
                if left["files"] < 0:
                    raise Untrusted(f"more than {count} files")
                if stat.S_ISDIR(os.stat(n, dir_fd=here, follow_symlinks=False).st_mode):
                    folder(here, n, os.path.join(to, n), depth + 1)
                else:
                    one(here, n, os.path.join(to, n))
        finally:
            os.close(here)

    def one(parent, name, to):
        try:
            f = os.open(name, FLAGS, dir_fd=parent)
        except OSError:
            raise Untrusted("a link, or a file that does not open") from None
        try:
            if not stat.S_ISREG(os.fstat(f).st_mode):
                raise Untrusted("not a normal file")
            most, got = min(file, left["bytes"]), 0
            new = os.open(to, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            with os.fdopen(new, "wb") as out:
                while part := os.read(f, 1 << 20):
                    got += len(part)
                    if got > most:  # counted while reading: a size that was asked before can grow
                        raise Untrusted("too many bytes")
                    out.write(part)
            left["bytes"] -= got
        finally:
            os.close(f)

    top = os.open(shared, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        folder(top, name, str(to), 0)
    finally:
        os.close(top)


if __name__ == "__main__":
    # python3 learn/fetch.py <shared folder> <name inside it> <new folder>
    import sys

    from out import PLAIN

    try:
        fetch(*sys.argv[1:4])
    except Untrusted as e:
        PLAIN.stop(f"refused: the program left {e}")
