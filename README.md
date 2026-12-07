# Container Manager Widget

> **Install from the package source:** [mattcarvercom.github.io/packages](https://mattcarvercom.github.io/packages/) has the setup steps and every package, with update notices in Package Center.

A widget for the DSM widget box (the panel on the right of the desktop) that shows your containers at a glance, which DSM's Container Manager does not provide.

- **Headline:** "All 19 running", "2 containers need attention", or "17 running, 2 stopped", with a color dot.
- **Attention first:** crashed, restarting, unhealthy, paused and stopped containers are listed before anything else.
- **Busiest containers:** the rest of the card lists the containers using the most CPU (or memory, by name, or uptime), in either direction, with their CPU and memory.
- **Image updates:** when Container Manager says an image has an update available, a blue arrow note ("↑ 1 update") appears beside the headline and a blue arrow marks the running containers that use it, listed ahead of the busiest. It is the same flag Container Manager's Image page shows, counted once per image. It is a note, not a problem: the status color does not change. Muted and hidden containers are left out. The flag is Container Manager's, which refreshes it once a day: an image you update outside Container Manager (WUD, `docker compose pull`) can keep showing an update until its next check.
- **Unused images:** a gray note ("3 unused · 1.2 GB") counts the images no container uses, running or not, muted or hidden or not, and shows the most their removal could free. Images share layers, so the real figure is lower. It is a note, not a problem. Remove them on Container Manager's Image page.
- **CPU graph and watermarks:** each running container has a graph beside its CPU (the last five minutes). CPU and memory figures turn amber and then red past watermarks you set (CPU in percent of the NAS, memory in MB), and a container past red is listed and counted as "high usage" even though it runs fine.
- **Hover a row** for its uptime. Click the card to open Container Manager.
- **Collapsed (small) view:** the headline only. Minimized, the taskbar button carries the same color dot and tooltip.
- **Settings (the gear, "Customize Widget"):**
  - **Sort:** CPU, Memory, Name or Uptime. Click the active one to flip ascending and descending.
  - **Watermarks:** a two-handle slider per metric, or typed figures, with a Reset.
  - **Per container:** Pin (always listed first, up to five, shown set in with an accent bar), Mute (never raises an alert and is not counted, for one you stopped on purpose, but still listed by usage while running) and Hide (never shown or counted).
  - Saved per DSM user.

It reads Container Manager's own web API in your signed-in session. There is no service, no extra login, and nothing leaves the NAS. Like Container Manager, it is for administrators.

Add it with the **+** button in the widget box. Requires DSM 7.2 and Container Manager.

## Install

### From Package Center (recommended)

Add the package source once and DSM offers new versions as updates:

1. In DSM open **Package Center > Settings > Package Sources** and choose **Add**.
2. Name it anything and enter `https://mattcarvercom.github.io/packages/index.json`. It must be the `index.json` address.
3. In the same Settings window, **Trust level** must allow publishers other than Synology.
4. Open **Community**, find **Container Manager Widget** and choose **Install**. DSM warns that the package is not from Synology; that is expected for every package that is not.

The source also carries the other DSM packages from this account. How it works: [mattcarvercom/packages](https://github.com/mattcarvercom/packages).

### Manual install

Download the `.spk` from [Releases](https://github.com/mattcarvercom/container-manager-widget-spk/releases), then Package Center > **Manual Install**.

## Notes

DSM's widget box is not a documented API, so a DSM update could change it. The widget then shows nothing; it never breaks the desktop.

## Develop

`node --test test/package.test.js` runs the checks that need no DSM. The package is an spksrc recipe in `recipe/spk/container-manager-widget`.
