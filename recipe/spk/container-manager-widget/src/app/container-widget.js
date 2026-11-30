// Container Manager widget for the DSM desktop widget box: how many containers run, which ones need attention, and what the
// busiest ones use, at a glance. The data comes from Container Manager's own web API in the signed-in session
// (SYNO.Docker.Container list and SYNO.Docker.Container.Resource get), so there is no service and no extra login. Like
// Container Manager itself, it is for administrators.
// DSM's widget box is not a documented API: if something in it changes, the widget shows nothing, never an error.
(function () {
    var CW = window.ContainerWidget = {};

    // ---- what a container is doing -------------------------------------------------------------------------------------
    // "running", "unhealthy" (a health check failing), "restarting", "paused", "crashed" (stopped with an error), "stopped"
    CW.classify = function (c) {
        var s = (c && c.State) || {}, health = (s.Health && s.Health.Status) || "";
        if (s.Restarting) { return "restarting"; }
        if (s.Running) { return s.Paused ? "paused" : (health === "unhealthy" ? "unhealthy" : "running"); }
        return (s.Dead || (s.ExitCode && s.ExitCode !== 0)) ? "crashed" : "stopped";
    };
    var BAD = {unhealthy: 1, restarting: 1, crashed: 1}, WARN = {paused: 1, stopped: 1};
    CW.tone = function (kind) { return BAD[kind] ? "bad" : (WARN[kind] ? "warn" : "ok"); };

    // Per-user choices: how the busiest containers are ordered, containers that always get a row ("pinned"), and containers
    // that do not count toward "needs attention" ("muted", for the one you stopped on purpose).
    CW.SORTS = {cpu: "CPU", memory: "Memory", name: "Name"};
    CW.ROWS = 5;
    CW.prefs = function (raw) {
        var names = function (a) { return Array.isArray(a) ? a.filter(function (n) { return typeof n === "string" && n; }).slice(0, 50) : []; };
        raw = raw && typeof raw === "object" ? raw : {};
        return {sort: CW.SORTS[raw.sort] ? raw.sort : "cpu", pinned: names(raw.pinned), muted: names(raw.muted)};
    };
    var SORT_FN = {
        cpu: function (a, b) { return (b.cpu - a.cpu) || (b.memory - a.memory) || a.name.localeCompare(b.name); },
        memory: function (a, b) { return (b.memory - a.memory) || (b.cpu - a.cpu) || a.name.localeCompare(b.name); },
        name: function (a, b) { return a.name.localeCompare(b.name); }
    };

    // containers (Container list) and resources (Resource get) to what the card shows: out.rows are the listed containers
    CW.summarize = function (containers, resources, prefs) {
        prefs = CW.prefs(prefs);
        var use = {}, byName = {}, out = {total: 0, running: 0, stopped: 0, problems: 0, attention: [], busiest: [], rows: [], names: []};
        (resources || []).forEach(function (r) { if (r && r.name) { use[r.name] = r; } });
        (containers || []).forEach(function (c) {
            var kind = CW.classify(c), tone = CW.tone(kind), row = {name: String(c.name || ""), kind: kind, tone: tone, status: String(c.up_status || "")};
            out.names.push(row.name); byName[row.name] = row;
            if (use[row.name] && (kind === "running" || kind === "unhealthy")) { row.cpu = Number(use[row.name].cpu) || 0; row.memory = Number(use[row.name].memory) || 0; }
            row.pinned = prefs.pinned.indexOf(row.name) >= 0;
            if (prefs.muted.indexOf(row.name) >= 0) { row.muted = true; return; }   // not counted, not listed unless pinned
            out.total++;
            if (kind === "running" || kind === "unhealthy") { out.running++; }
            if (tone === "bad") { out.problems++; } else if (tone === "warn") { out.stopped++; }
            if (row.pinned) { return; }
            if (tone !== "ok") { out.attention.push(row); } else if (row.cpu !== undefined) { out.busiest.push(row); }
        });
        var rank = {bad: 0, warn: 1, ok: 2};
        out.names.sort(function (a, b) { return a.localeCompare(b); });
        out.attention.sort(function (a, b) { return rank[a.tone] - rank[b.tone] || a.name.localeCompare(b.name); });
        out.busiest.sort(SORT_FN[prefs.sort]);
        // pinned ones first, in the order they were pinned, whatever they are doing; then what needs attention; then the busiest
        prefs.pinned.forEach(function (n) { if (byName[n]) { out.rows.push(byName[n]); } });
        out.rows = out.rows.concat(out.attention, out.busiest).slice(0, CW.ROWS);
        out.tone = out.problems ? "bad" : (out.stopped ? "warn" : "ok");
        return out;
    };
    CW.headline = function (s) {
        if (!s.total) { return "No containers"; }
        if (s.problems) { return s.problems + (s.problems === 1 ? " container needs" : " containers need") + " attention"; }
        if (s.stopped) { return s.running + " running, " + s.stopped + " stopped"; }
        return "All " + s.total + " running";
    };
    CW.memory = function (bytes) {
        var mb = bytes / 1048576;
        return mb >= 1024 ? (mb / 1024).toFixed(1) + " GB" : Math.round(mb) + " MB";
    };
    CW.cpu = function (v) { return (v >= 10 ? Math.round(v) : v.toFixed(1)) + "%"; };

    // ---- reading Container Manager ---------------------------------------------------------------------------------------
    function api(name, method, extra) {
        var body = new URLSearchParams(Object.assign({api: name, method: method, version: "1"}, extra || {}));
        return fetch("/webapi/entry.cgi", {
            method: "POST", credentials: "same-origin",
            headers: {"X-SYNO-TOKEN": _S("SynoToken"), "Content-Type": "application/x-www-form-urlencoded"}, body: body
        }).then(function (r) { return r.json(); }).then(function (j) {
            if (!j || j.success !== true) { throw new Error(name + " " + method + " failed"); }
            return j.data || {};
        });
    }
    CW.load = function (prefs) {
        return api("SYNO.Docker.Container", "list", {limit: "-1", offset: "0", type: "all"}).then(function (list) {
            return api("SYNO.Docker.Container.Resource", "get").catch(function () { return {}; }).then(function (res) {
                return CW.summarize(list.containers, res.resources, prefs);
            });
        });
    };

    // ---- drawing ------------------------------------------------------------------------------------------------------
    var TONES = {
        bad: {bg: "rgba(229,72,77,.14)", fg: "#b42318", dot: "#e5484d"},
        warn: {bg: "rgba(240,173,46,.18)", fg: "#8a5a00", dot: "#f0ad2e"},
        ok: {bg: "rgba(58,197,105,.14)", fg: "#1d7a45", dot: "#3ac569"}
    };
    CW.TONES = TONES;
    function esc(t) { return String(t).replace(/[&<>"']/g, function (ch) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"}[ch]; }); }
    var ROW = "display:flex;align-items:center;gap:8px;height:22px;font-size:12px;white-space:nowrap;";
    var GEAR = "<span data-act=\"settings\" ext:qtip=\"Settings\" style=\"flex:none;margin-left:auto;padding:0 2px;font-size:15px;opacity:.7;cursor:pointer;\">&#9881;</span>";
    function rowHtml(r) {
        var rt = TONES[r.tone], pin = r.pinned ? "<span ext:qtip=\"Pinned\" style=\"flex:none;opacity:.55;font-size:10px;\">&#9733;</span>" : "";
        var dot = "<span style=\"flex:none;width:7px;height:7px;border-radius:50%;background:" + rt.dot + ";\"></span>";
        var name = "<span style=\"flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;\">" + esc(r.name) + "</span>";
        var tail = r.cpu !== undefined
            ? "<span style=\"flex:none;font-family:Monaco,Consolas,monospace;opacity:.75;\">" + esc(CW.cpu(r.cpu)) + "</span>" +
              "<span style=\"flex:none;width:62px;text-align:right;font-family:Monaco,Consolas,monospace;opacity:.75;\">" + esc(CW.memory(r.memory)) + "</span>"
            : "<span style=\"flex:none;color:" + rt.fg + ";\">" + esc(r.kind) + "</span>";
        return "<div style=\"" + ROW + "\">" + dot + name + pin + tail + "</div>";
    }
    CW.render = function (s, compact, error) {
        var head = "display:flex;align-items:center;gap:8px;height:28px;padding:0 10px;border-radius:6px;font-size:13px;cursor:pointer;";
        if (error) {
            return "<div style=\"" + head + "background:rgba(128,128,128,.14);\" ext:qtip=\"Open Container Manager\">" + esc(error) + "</div>";
        }
        if (!s) { return "<div style=\"" + head + "cursor:default;\"></div>"; }
        var t = TONES[s.tone];
        var html = "<div style=\"" + head + "background:" + t.bg + ";color:" + t.fg + ";\" ext:qtip=\"Open Container Manager\">" +
            "<span style=\"flex:none;width:9px;height:9px;border-radius:50%;background:" + t.dot + ";\"></span><b>" + esc(CW.headline(s)) + "</b>" + GEAR + "</div>";
        if (compact) { return html; }
        return html + "<div style=\"margin-top:6px;\">" + s.rows.map(rowHtml).join("") + "</div>";
    };

    // ---- the settings dialog body ---------------------------------------------------------------------------------------
    CW.settingsHtml = function (names, prefs) {
        prefs = CW.prefs(prefs);
        var sorts = Object.keys(CW.SORTS).map(function (k) {
            return "<label style=\"margin-right:14px;\"><input type=\"radio\" name=\"cw-sort\" value=\"" + k + "\"" + (prefs.sort === k ? " checked" : "") + "> " + esc(CW.SORTS[k]) + "</label>";
        }).join("");
        var rows = names.map(function (n) {
            return "<tr><td style=\"padding:2px 8px 2px 0;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;\">" + esc(n) + "</td>" +
                "<td style=\"text-align:center;\"><input type=\"checkbox\" data-pin=\"" + esc(n) + "\"" + (prefs.pinned.indexOf(n) >= 0 ? " checked" : "") + "></td>" +
                "<td style=\"text-align:center;\"><input type=\"checkbox\" data-mute=\"" + esc(n) + "\"" + (prefs.muted.indexOf(n) >= 0 ? " checked" : "") + "></td></tr>";
        }).join("");
        return "<div style=\"padding:12px 14px;font-size:12px;\"><div style=\"margin-bottom:10px;\"><b>Order the rest by</b><br>" + sorts + "</div>" +
            "<div style=\"max-height:260px;overflow:auto;\"><table style=\"border-collapse:collapse;width:100%;\"><thead><tr><th style=\"text-align:left;\">Container</th>" +
            "<th ext:qtip=\"Always listed first, whatever it is doing\">Pin</th><th ext:qtip=\"Does not count toward needs attention\">Mute</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
            "<div style=\"margin-top:8px;opacity:.7;\">Pinned containers always get a row. A muted one, such as a container you stopped on purpose, no longer turns the card yellow or red.</div></div>";
    };
    // what the dialog's controls say, as prefs (order of pins kept as they were, new pins last)
    CW.readSettings = function (root, before) {
        var q = function (sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };
        var checked = q("input[data-pin]:checked").map(function (e) { return e.getAttribute("data-pin"); });
        var old = CW.prefs(before).pinned;
        var pinned = old.filter(function (n) { return checked.indexOf(n) >= 0; }).concat(checked.filter(function (n) { return old.indexOf(n) < 0; }));
        var sort = (q("input[name=cw-sort]:checked")[0] || {}).value;
        return CW.prefs({sort: sort, pinned: pinned, muted: q("input[data-mute]:checked").map(function (e) { return e.getAttribute("data-mute"); })});
    };
})();

// ---- the card in DSM's widget box -------------------------------------------------------------------------------------
// The host (DSM's Widgets/MainVue.js) renders a 318 px card: 172 px high expanded, 84 px collapsed (it calls doExpand and
// doCollapse), and calls onActivate/onDeactivate, though not reliably, so rendering also starts the polling (idempotent).
if (typeof Ext !== "undefined" && Ext.define) {
    Ext.define("SYNO.SDS.ContainerWidget.Widget", {
        extend: "Ext.Panel",
        minimizable: true,
        WIDTH: 296, HEIGHT: 172, COMPACT: 84, POLL: 10000,

        constructor: function (config) {
            this.timer = null; this.summary = null; this.error = ""; this.compact = false;
            this.callParent([Ext.apply({
                layout: "fit", border: false, defaults: {border: false},
                items: [{
                    itemId: "body", width: this.WIDTH, height: this.HEIGHT, border: false,
                    bodyStyle: "padding:6px 11px 8px 11px;font-family:Helvetica,Arial,sans-serif;background:transparent;",
                    html: window.ContainerWidget.render(null, false)
                }],
                listeners: {scope: this, render: {fn: this.onWidgetRender, single: true}}
            }, config)]);
            // the taskbar button for the minimized card; without the class the card could not be brought back
            if (SYNO.SDS.ContainerWidget.MiniWidget) { this.toggleButtonCls = SYNO.SDS.ContainerWidget.MiniWidget; } else { this.minimizable = false; }
        },

        // NOT named onRender: that is an Ext.Component template method, and replacing it leaves the panel without an element
        onWidgetRender: function () {
            var el = this.body || this.getEl();
            if (el) {
                el.on("click", function (e) {
                    if (e.getTarget("[data-act=settings]")) { this.openSettings(); }
                    else { SYNO.SDS.AppLaunch("SYNO.SDS.ContainerManager.Application"); }
                }, this);
            }
            this.start();
        },
        start: function () {
            var self = this;
            if (this.timer) { return; }
            var tick = function () { if (!self.isDestroyed && !document.hidden) { self.refresh(); } };
            tick(); this.timer = setInterval(tick, this.POLL);
            // refresh at once when the tab is looked at again, instead of showing what was last fetched
            this.onVisible = function () { if (self.timer && !self.isDestroyed && !document.hidden) { self.refresh(); } };
            document.addEventListener("visibilitychange", this.onVisible, false);
        },
        stop: function () {
            if (this.timer) { clearInterval(this.timer); this.timer = null; }
            if (this.onVisible) { document.removeEventListener("visibilitychange", this.onVisible, false); this.onVisible = null; }
        },
        refresh: function () {
            var self = this, CW = window.ContainerWidget;
            CW.load(this.getPrefs()).then(function (s) { self.summary = s; self.error = ""; self.paint(); }, function () {
                self.summary = null; self.error = "Container Manager is not available"; self.paint();
            });
        },
        // the person's choices, kept in their DSM user settings (so they follow them to every browser)
        getPrefs: function () {
            try { return window.ContainerWidget.prefs(SYNO.SDS.UserSettings.getProperty("ContainerWidget", "prefs")); }
            catch (e) { return window.ContainerWidget.prefs(null); }
        },
        savePrefs: function (prefs) {
            try { SYNO.SDS.UserSettings.setProperty("ContainerWidget", "prefs", prefs); } catch (e) { /* not saved this time */ }
            this.refresh();
        },
        openSettings: function () {
            var self = this, CW = window.ContainerWidget;
            if (this.dialog && !this.dialog.isDestroyed) { this.dialog.toFront(); return; }
            var names = (this.summary && this.summary.names) || [];
            this.dialog = new Ext.Window({
                title: "Containers", width: 380, modal: false, resizable: false, constrain: true, bodyStyle: "background:transparent;",
                html: CW.settingsHtml(names, this.getPrefs()),
                listeners: {afterrender: function (w) {
                    w.body.dom.addEventListener("change", function () { self.savePrefs(CW.readSettings(w.body.dom, self.getPrefs())); });
                }}
            });
            this.dialog.show();
        },
        paint: function () {
            var body = this.getComponent("body"), CW = window.ContainerWidget;
            if (this.isDestroyed || !body || !body.body) { return; }
            body.body.update(CW.render(this.summary, this.compact, this.error));
            if (this.taskButton && this.taskButton.setStatus) { this.taskButton.setStatus(this.summary); }
        },
        doCollapse: function () { this.compact = true; this.getEl().setHeight(this.COMPACT); this.doLayout(); this.paint(); },
        doExpand: function () { this.compact = false; this.getEl().setHeight(this.HEIGHT); this.doLayout(); this.paint(); },
        onActivate: function () { this.start(); },
        onDeactivate: function () { this.stop(); },
        mask: Ext.emptyFn,
        unmask: Ext.emptyFn,
        destroy: function () {
            this.stop();
            if (this.dialog && !this.dialog.isDestroyed) { this.dialog.destroy(); }
            if (this.taskButton) { Ext.destroy(this.taskButton); }
            SYNO.SDS.ContainerWidget.Widget.superclass.destroy.call(this);
        }
    });

    // The minimized card's button on the taskbar: the package icon with a dot in the status color.
    if (SYNO.SDS && SYNO.SDS._SystemTray && SYNO.SDS._SystemTray.Component) {
        Ext.define("SYNO.SDS.ContainerWidget.MiniWidget", {
            extend: "SYNO.SDS._SystemTray.Component",
            ICON: "/webman/3rdparty/container-manager-widget/images/container-manager-widget-64.png",
            constructor: function (config) { Ext.apply(config, {width: 32, height: 32}); this.callParent(arguments); },
            afterRender: function () {
                this.callParent(arguments);
                var panel = this.instance && this.instance.panel;
                this.setStatus(panel ? panel.summary : null);
            },
            setStatus: function (s) {
                if (this.isDestroyed || !this.rendered) { return; }
                var CW = window.ContainerWidget, tip = "Containers", dot = "";
                if (s) {
                    tip += " - " + CW.headline(s);
                    dot = "<span style=\"position:absolute;right:2px;bottom:3px;width:9px;height:9px;border-radius:50%;background:" + CW.TONES[s.tone].dot +
                        ";box-shadow:0 0 0 1.5px rgba(0,0,0,.4);\"></span>";
                }
                this.update("<div style=\"position:relative;width:32px;height:32px;cursor:pointer;background:url(" + this.ICON + ") center / 28px no-repeat;\">" + dot + "</div>");
                this.getEl().set({"ext:qtip": Ext.util.Format.htmlEncode(tip)});
            }
        });
    }
}
