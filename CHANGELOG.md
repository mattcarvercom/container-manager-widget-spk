# Changelog

## 0.1.4-1

- Unused images: the gray note now shows only the count ("3 unused") so it no longer wraps the widget header; the most they could free is in the hover text.

## 0.1.3-1

- Unused images: a gray note beside the update note ("3 unused · 1.2 GB") counts the images no container uses, stopped and muted containers included, and shows the most their removal could free (images share layers, so the real figure is lower). It is only a note: the headline and status color do not change. Remove them on Container Manager's Image page.

## 0.1.2-1

- Image updates: containers whose image is reported with Docker Hub's address (`docker.io/jgraph/drawio`) now match Container Manager's image list, which leaves it off. Before, the note could show 1 update while Container Manager's Image page showed 4 for images in use. Images no container uses are still not counted.

## 0.1.1-1

- Package Center now shows the description in Chinese (Simplified), French, German, Italian, Japanese, Portuguese (Brazil), Russian and Spanish.

## 0.1.0-1

First preview.
- A card for the widget box: a headline ("All 19 running", "2 containers need attention"), crashed, unhealthy and stopped containers first, then the busiest, each with its CPU (and a graph of it) and memory.
- Amber and red watermarks for CPU (percent of the NAS) and memory (MB); a container past red is listed and counted as high usage.
- Settings per DSM user: sort by CPU, Memory, Name or Uptime in either direction; pin up to five containers; mute or hide any.
- Hover a row for its uptime; click the card to open Container Manager. A collapsed view and a status dot on the taskbar button when minimized.
- Read-only: it only reads Container Manager's web API, with no service and no network traffic of its own.
- Memory is now what the container really holds (usage less the reclaimable file cache, the figure `docker stats` and Container Manager show). Before, a container that reads large files, such as a media server, could show many GB because DSM's per-container figure counts the page cache. The memory watermarks and the Memory sort use the same number.
- Image updates: when Container Manager reports an image update, the card shows a blue "↑ N update(s)" note beside the headline and a blue arrow on the running containers that use it, listed ahead of the busiest. It uses the flag Container Manager's own Image page shows (counted once per image) and does not change the status color. Before, the card said "All running" in green while Container Manager showed an update.
