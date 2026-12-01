# Changelog

## 0.1.0-2

- Memory is now what the container really holds (usage less the reclaimable file cache, the figure `docker stats` and Container Manager show). Before, a container that reads large files, such as a media server, could show many GB because DSM's per-container figure counts the page cache. The memory watermarks and the Memory sort use the same number.

## 0.1.0

First preview.

- A card for the widget box: a headline ("All 19 running", "2 containers need attention"), crashed, unhealthy and stopped containers first, then the busiest, each with its CPU (and a graph of it) and memory.
- Amber and red watermarks for CPU (percent of the NAS) and memory (MB); a container past red is listed and counted as high usage.
- Settings per DSM user: sort by CPU, Memory, Name or Uptime in either direction; pin up to five containers; mute or hide any.
- Hover a row for its uptime; click the card to open Container Manager. A collapsed view and a status dot on the taskbar button when minimized.
- Read-only: it only reads Container Manager's web API, with no service and no network traffic of its own.
