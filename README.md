# Container Manager Widget

A widget for the DSM widget box (the panel on the right of the desktop) that shows your containers at a glance, which DSM's Container Manager does not provide.

- **Headline:** "All 19 running", "2 containers need attention", or "17 running, 2 stopped", with a color dot.
- **Attention first:** crashed, restarting, unhealthy, paused and stopped containers are listed before anything else.
- **Busiest containers:** the rest of the card lists the containers using the most CPU (or memory, by name, or uptime), in either direction, with their memory.
- **CPU graph and watermarks:** each running container has a graph beside its CPU (the last five minutes). CPU and memory figures turn amber and then red past watermarks you set (CPU in percent of the NAS, memory in MB), and a container past red is listed and counted as "high usage" even though it runs fine.
- **Hover a row** for its uptime; click the card to open Container Manager.
- **Settings (the gear, "Customize Widget"):** a Sort control (CPU, Memory, Name, Uptime; click the active one to flip ascending and descending), a two-handle slider per metric (or typed figures, with a Reset) for the amber and red watermarks, and a grid with a Pin, Mute and Hide column per container. Pin: always listed first, up to five (set in, with an accent bar). Mute: never raises an alert and is not counted, for one you stopped on purpose, but it is still listed by usage while running. Hide: never shown or counted. Also the order and the watermarks. Saved per DSM user.
- **Collapsed (small) view:** the headline only. Minimized, the taskbar button carries the same color dot and tooltip.
- Click the card to open Container Manager.

It reads Container Manager's own web API in your signed-in session. There is no service, no extra login, and nothing leaves the NAS. Like Container Manager, it is for administrators.

Add it with the **+** button in the widget box. Requires DSM 7.2 and Container Manager.

## Notes

DSM's widget box is not a documented API, so a DSM update could change it. The widget then shows nothing; it never breaks the desktop.

## Develop

`node --test test/package.test.js` runs the checks that need no DSM. The package is an spksrc recipe in `recipe/spk/container-manager-widget`.
