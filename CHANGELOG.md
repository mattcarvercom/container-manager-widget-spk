# Changelog

## 0.1.0

First preview.

- A card for the widget box: a headline ("All 19 running", "2 containers need attention"), crashed, unhealthy and stopped containers first, then the busiest, each with its CPU (and a graph of it) and memory.
- Amber and red watermarks for CPU (percent of the NAS) and memory (MB); a container past red is listed and counted as high usage.
- Settings per DSM user: sort by CPU, Memory, Name or Uptime in either direction; pin up to five containers; mute or hide any.
- Hover a row for its uptime; click the card to open Container Manager. A collapsed view and a status dot on the taskbar button when minimized.
- Read-only: it only reads Container Manager's web API, with no service and no network traffic of its own.
