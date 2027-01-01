# The machine of one shop: the old program in its emulator, and our runner beside it. x86-64. Built by machine/build.sh.
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates xz-utils procps tzdata iptables \
      libasound2t64 libgl1 libegl1 libx11-6 libxext6 libxi6 libxcursor1 libxrandr2 libxss1 libxkbcommon0 \
      libpulse0 libudev1 libdbus-1-3 \
 && rm -rf /var/lib/apt/lists/*
COPY dosbox.tar.xz /tmp/d.tar.xz
RUN echo "3c7c925e28a5c88ae9f9f1a315ad07d91176b135fbe5f6f240eeee148ed176b0  /tmp/d.tar.xz" | sha256sum -c - \
 && mkdir -p /opt/dosbox && tar -xJf /tmp/d.tar.xz -C /opt/dosbox --strip-components=1 && rm /tmp/d.tar.xz
# The old program runs as this user. It has no password, no home and no right on anything of ours.
RUN useradd --uid 1994 --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin old
COPY programs /programs
COPY runner begin.sh /usr/local/bin/
EXPOSE 8080 9000
CMD ["/usr/local/bin/begin.sh"]
