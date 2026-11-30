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

    // containers (Container list) and resources (Resource get) to what the card shows
    CW.summarize = function (containers, resources) {
        var use = {}, out = {total: 0, running: 0, stopped: 0, problems: 0, attention: [], busiest: []};
        (resources || []).forEach(function (r) { if (r && r.name) { use[r.name] = r; } });
        (containers || []).forEach(function (c) {
            var kind = CW.classify(c), tone = CW.tone(kind), row = {name: String(c.name || ""), kind: kind, tone: tone, status: String(c.up_status || "")};
            out.total++;
            if (kind === "running" || kind === "unhealthy") { out.running++; }
            if (tone === "bad") { out.problems++; out.attention.push(row); }
            else if (tone === "warn") { out.stopped++; out.attention.push(row); }
            else if (use[row.name]) { row.cpu = Number(use[row.name].cpu) || 0; row.memory = Number(use[row.name].memory) || 0; out.busiest.push(row); }
        });
        var rank = {bad: 0, warn: 1, ok: 2};
        out.attention.sort(function (a, b) { return rank[a.tone] - rank[b.tone] || a.name.localeCompare(b.name); });
        out.busiest.sort(function (a, b) { return (b.cpu - a.cpu) || (b.memory - a.memory) || a.name.localeCompare(b.name); });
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
    CW.load = function () {
        return api("SYNO.Docker.Container", "list", {limit: "-1", offset: "0", type: "all"}).then(function (list) {
            return api("SYNO.Docker.Container.Resource", "get").catch(function () { return {}; }).then(function (res) {
                return CW.summarize(list.containers, res.resources);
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
    CW.render = function (s, compact, error) {
        var head = "display:flex;align-items:center;gap:8px;height:28px;padding:0 10px;border-radius:6px;font-size:13px;cursor:pointer;";
        if (error) {
            return "<div style=\"" + head + "background:rgba(128,128,128,.14);\" ext:qtip=\"Open Container Manager\">" + esc(error) + "</div>";
        }
        if (!s) { return "<div style=\"" + head + "cursor:default;\"></div>"; }
        var t = TONES[s.tone];
        var html = "<div style=\"" + head + "background:" + t.bg + ";color:" + t.fg + ";\" ext:qtip=\"Open Container Manager\">" +
            "<span style=\"flex:none;width:9px;height:9px;border-radius:50%;background:" + t.dot + ";\"></span><b>" + esc(CW.headline(s)) + "</b></div>";
        if (compact) { return html; }
        var rows = [];
        s.attention.slice(0, 2).forEach(function (r) {
            var rt = TONES[r.tone];
            rows.push("<div style=\"" + ROW + "\"><span style=\"flex:none;width:7px;height:7px;border-radius:50%;background:" + rt.dot + ";\"></span>" +
                "<span style=\"flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;\">" + esc(r.name) + "</span>" +
                "<span style=\"color:" + rt.fg + ";\">" + esc(r.kind) + "</span></div>");
        });
        s.busiest.slice(0, 5 - rows.length).forEach(function (r) {
            rows.push("<div style=\"" + ROW + "\"><span style=\"flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;\">" + esc(r.name) + "</span>" +
                "<span style=\"flex:none;font-family:Monaco,Consolas,monospace;opacity:.75;\">" + esc(CW.cpu(r.cpu)) + "</span>" +
                "<span style=\"flex:none;width:62px;text-align:right;font-family:Monaco,Consolas,monospace;opacity:.75;\">" + esc(CW.memory(r.memory)) + "</span></div>");
        });
        return html + "<div style=\"margin-top:6px;\">" + rows.join("") + "</div>";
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
            if (el) { el.on("click", function () { SYNO.SDS.AppLaunch("SYNO.SDS.ContainerManager.Application"); }); }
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
            CW.load().then(function (s) { self.summary = s; self.error = ""; self.paint(); }, function () {
                self.summary = null; self.error = "Container Manager is not available"; self.paint();
            });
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
