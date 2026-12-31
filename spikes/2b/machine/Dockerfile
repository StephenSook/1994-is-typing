# Spike 2b. One old program in one small machine. x86-64, 0.5 GB.
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates xz-utils python3 python3-aiohttp procps tzdata \
      libasound2t64 libgl1 libegl1 libx11-6 libxext6 libxi6 libxcursor1 libxrandr2 libxss1 libxkbcommon0 \
      libpulse0 libudev1 libdbus-1-3
COPY dosbox.tar.xz /tmp/d.tar.xz
RUN echo "3c7c925e28a5c88ae9f9f1a315ad07d91176b135fbe5f6f240eeee148ed176b0  /tmp/d.tar.xz" | sha256sum -c - \
 && mkdir -p /opt/dosbox && tar -xJf /tmp/d.tar.xz -C /opt/dosbox --strip-components=1 \
 && ln -s /opt/dosbox/dosbox /usr/local/bin/dosbox
RUN useradd -m dos
COPY program /p
COPY old.py server.py /app/
USER dos
WORKDIR /app
EXPOSE 8080 9000
CMD ["python3", "-u", "server.py"]
