/*
 * X — Adobe Premiere Pro ExtendScript Host Engine (ES3-Safe)
 * 100% original MIT open-source implementation.
 * Every public method under XHost returns a JSON string:
 *   { "ok": true, ... }  or  { "ok": false, "error": "..." }
 */

if (typeof JSON === "undefined") {
    JSON = {};
}
(function () {
    function _escStr(s) {
        s = String(s);
        var out = "";
        for (var i = 0; i < s.length; i++) {
            var ch = s.charAt(i);
            var code = s.charCodeAt(i);
            if (ch === "\\") out += "\\\\";
            else if (ch === "\"") out += "\\\"";
            else if (ch === "\b") out += "\\b";
            else if (ch === "\f") out += "\\f";
            else if (ch === "\n") out += "\\n";
            else if (ch === "\r") out += "\\r";
            else if (ch === "\t") out += "\\t";
            else if (code < 32) {
                var hex = code.toString(16);
                while (hex.length < 4) hex = "0" + hex;
                out += "\\u" + hex;
            } else {
                out += ch;
            }
        }
        return "\"" + out + "\"";
    }

    function _stringify(val) {
        if (val === null || typeof val === "undefined") return "null";
        var t = typeof val;
        if (t === "number") return isFinite(val) ? String(val) : "null";
        if (t === "boolean") return val ? "true" : "false";
        if (t === "string") return _escStr(val);
        if (val instanceof Array) {
            var arrParts = [];
            for (var i = 0; i < val.length; i++) {
                arrParts.push(_stringify(val[i]));
            }
            return "[" + arrParts.join(",") + "]";
        }
        if (t === "object") {
            var objParts = [];
            for (var k in val) {
                if (val.hasOwnProperty && !val.hasOwnProperty(k)) continue;
                var v = val[k];
                if (typeof v === "undefined" || typeof v === "function") continue;
                objParts.push(_escStr(k) + ":" + _stringify(v));
            }
            return "{" + objParts.join(",") + "}";
        }
        return "null";
    }

    if (typeof JSON.stringify !== "function") {
        JSON.stringify = _stringify;
    }
    if (typeof JSON.parse !== "function") {
        JSON.parse = function (txt) {
            return eval("(" + String(txt) + ")");
        };
    }
})();

var X_TICKS_PER_SEC = 254016000000;

function xOk(data) {
    var out = { ok: true };
    if (data) {
        for (var k in data) {
            if (data.hasOwnProperty(k)) {
                out[k] = data[k];
            }
        }
    }
    return JSON.stringify(out);
}

function xErr(msg) {
    return JSON.stringify({ ok: false, error: String(msg) });
}

function xParseArg(arg) {
    if (!arg) return {};
    if (typeof arg === "object") return arg;
    try {
        return JSON.parse(String(arg));
    } catch (e) {
        return {};
    }
}

function xEnsureQE() {
    app.enableQE();
    return qe && qe.project ? qe.project : null;
}

function xPad2(n) {
    n = Math.floor(Math.abs(n));
    return n < 10 ? "0" + String(n) : String(n);
}

function xGetSeqFps(seq) {
    try {
        if (seq && seq.getSettings) {
            var s = seq.getSettings();
            if (s && s.videoFrameRate && s.videoFrameRate.seconds > 0) {
                return 1 / s.videoFrameRate.seconds;
            }
        }
    } catch (e) {}
    try {
        if (seq && seq.timebase) {
            var tb = Number(seq.timebase);
            if (tb > 0) return X_TICKS_PER_SEC / tb;
        }
    } catch (e2) {}
    return 30;
}

function xTicksToSec(t) {
    if (t === null || typeof t === "undefined") return 0;
    if (typeof t === "number") return t;
    if (typeof t === "object" && typeof t.seconds === "number") return t.seconds;
    if (typeof t === "object" && typeof t.ticks !== "undefined") return Number(t.ticks) / X_TICKS_PER_SEC;
    var n = Number(t);
    if (!isNaN(n) && n > 1000000) return n / X_TICKS_PER_SEC;
    return isNaN(n) ? 0 : n;
}

function xSecToTimecode(sec, fps) {
    var f = fps && fps > 0 ? fps : 30;
    var roundedFps = Math.round(f);
    if (roundedFps < 1) roundedFps = 30;
    var totalFrames = Math.max(0, Math.round(sec * f));
    var ff = totalFrames % roundedFps;
    var totalSec = Math.floor(totalFrames / roundedFps);
    var ss = totalSec % 60;
    var totalMin = Math.floor(totalSec / 60);
    var mm = totalMin % 60;
    var hh = Math.floor(totalMin / 60);
    return xPad2(hh) + ":" + xPad2(mm) + ":" + xPad2(ss) + ":" + xPad2(ff);
}

function xSecToTicksStr(sec) {
    return String(Math.max(0, Math.round(sec * X_TICKS_PER_SEC)));
}

function xCreateTime(sec) {
    var t = new Time();
    t.seconds = Math.max(0, Number(sec) || 0);
    return t;
}

function xReadFileText(filePath) {
    var f = new File(filePath);
    if (!f.exists) return null;
    f.encoding = "UTF-8";
    if (!f.open("r")) return null;
    var content = f.read();
    f.close();
    return content;
}

function xFindOrCreateBin(parentBin, binName) {
    for (var i = 0; i < parentBin.children.numItems; i++) {
        var child = parentBin.children[i];
        if (child && child.type === 2 && child.name === binName) {
            return child;
        }
    }
    try {
        return parentBin.createBin(binName);
    } catch (e) {
        return parentBin;
    }
}

function xFindItemByNodeId(parentItem, nodeId) {
    if (!parentItem || !parentItem.children) return null;
    for (var i = 0; i < parentItem.children.numItems; i++) {
        var c = parentItem.children[i];
        if (!c) continue;
        if (String(c.nodeId) === String(nodeId)) return c;
        if (c.type === 2) {
            var nested = xFindItemByNodeId(c, nodeId);
            if (nested) return nested;
        }
    }
    return null;
}

function xFindItemByMediaPath(parentItem, targetPath) {
    if (!parentItem || !parentItem.children || !targetPath) return null;
    var norm = String(targetPath).replace(/\\/g, "/").toLowerCase();
    for (var i = 0; i < parentItem.children.numItems; i++) {
        var c = parentItem.children[i];
        if (!c) continue;
        if (c.getMediaPath) {
            var mp = String(c.getMediaPath() || "").replace(/\\/g, "/").toLowerCase();
            if (mp === norm) return c;
        }
        if (c.type === 2) {
            var nested = xFindItemByMediaPath(c, targetPath);
            if (nested) return nested;
        }
    }
    return null;
}

function xFindBinByPath(rootItem, binPath) {
    if (!binPath || binPath === "/" || binPath === "") return rootItem;
    var parts = String(binPath).replace(/^\/+|\/+$/g, "").split("/");
    var cur = rootItem;
    for (var p = 0; p < parts.length; p++) {
        var name = parts[p];
        if (!name) continue;
        var found = null;
        for (var i = 0; i < cur.children.numItems; i++) {
            var c = cur.children[i];
            if (c && c.type === 2 && c.name === name) {
                found = c;
                break;
            }
        }
        if (!found) return null;
        cur = found;
    }
    return cur;
}

function xGetSeqByIdOrName(idOrName) {
    if (!app.project || !app.project.sequences) return null;
    var target = String(idOrName || "");
    for (var i = 0; i < app.project.sequences.numSequences; i++) {
        var s = app.project.sequences[i];
        if (String(s.sequenceID) === target || String(s.name) === target) {
            return s;
        }
        if (s.projectItem && String(s.projectItem.nodeId) === target) {
            return s;
        }
    }
    var low = target.toLowerCase();
    for (var j = 0; j < app.project.sequences.numSequences; j++) {
        var sj = app.project.sequences[j];
        if (String(sj.name).toLowerCase().indexOf(low) !== -1) {
            return sj;
        }
    }
    return null;
}

function xCloneSequenceToBackup(seq, newName, backupBinName) {
    var oldId = String(seq.sequenceID);
    var beforeIds = {};
    for (var i = 0; i < app.project.sequences.numSequences; i++) {
        beforeIds[String(app.project.sequences[i].sequenceID)] = true;
    }
    seq.clone();
    var cloned = null;
    for (var j = 0; j < app.project.sequences.numSequences; j++) {
        var s = app.project.sequences[j];
        if (!beforeIds[String(s.sequenceID)]) {
            cloned = s;
            break;
        }
    }
    if (!cloned) return null;
    if (newName) cloned.name = String(newName);
    if (backupBinName && cloned.projectItem) {
        try {
            var bin = xFindOrCreateBin(app.project.rootItem, backupBinName);
            cloned.projectItem.moveBin(bin);
        } catch (e) {}
    }
    // Re-open original so activeSequence stays unchanged
    var orig = xGetSeqByIdOrName(oldId);
    if (orig) {
        try { app.project.openSequence(orig.sequenceID); } catch (e2) {}
    }
    return cloned;
}

function xFindComponent(clip, nameLower, matchNameSub) {
    if (!clip || !clip.components) return null;
    for (var i = 0; i < clip.components.numItems; i++) {
        var c = clip.components[i];
        var dn = String(c.displayName || "").toLowerCase();
        var mn = String(c.matchName || "").toLowerCase();
        if (matchNameSub && mn.indexOf(matchNameSub.toLowerCase()) !== -1) return c;
        if (nameLower && dn === nameLower) return c;
    }
    for (var j = 0; j < clip.components.numItems; j++) {
        var cj = clip.components[j];
        var dnj = String(cj.displayName || "").toLowerCase();
        if (nameLower && dnj.indexOf(nameLower) !== -1) return cj;
    }
    return null;
}

function xFindProperty(comp, aliases) {
    if (!comp || !comp.properties) return null;
    var list = (aliases instanceof Array) ? aliases : [aliases];
    for (var a = 0; a < list.length; a++) {
        var target = String(list[a]).toLowerCase();
        for (var i = 0; i < comp.properties.numItems; i++) {
            var p = comp.properties[i];
            if (String(p.displayName || "").toLowerCase() === target) {
                return p;
            }
        }
    }
    for (var b = 0; b < list.length; b++) {
        var tb = String(list[b]).toLowerCase();
        for (var j = 0; j < comp.properties.numItems; j++) {
            var pj = comp.properties[j];
            if (String(pj.displayName || "").toLowerCase().indexOf(tb) !== -1) {
                return pj;
            }
        }
    }
    return null;
}

function xDbToLinear(db) {
    return Math.pow(10, Number(db) / 20);
}

function xLinearToDb(lin) {
    if (lin <= 0.00001) return -96;
    return Math.round((20 * Math.log(lin) / Math.LN10) * 100) / 100;
}

function xResolveClip(seq, trackType, trackIndex, clipIndex) {
    var tracks = trackType === "audio" ? seq.audioTracks : seq.videoTracks;
    if (!tracks || trackIndex < 0 || trackIndex >= tracks.numTracks) return null;
    var tr = tracks[trackIndex];
    if (!tr || !tr.clips || clipIndex < 0 || clipIndex >= tr.clips.numItems) return null;
    return tr.clips[clipIndex];
}

function xCollectTargetClips(seq, spec) {
    var targets = [];
    var trackType = spec.trackType === "audio" ? "audio" : "video";
    var tracks = trackType === "audio" ? seq.audioTracks : seq.videoTracks;
    var hasRange = (typeof spec.inSec === "number" && typeof spec.outSec === "number");
    var tFilter = (spec.trackIndex !== undefined && spec.trackIndex !== null) ? Number(spec.trackIndex) : -1;

    if (typeof spec.clipIndex === "number" && tFilter >= 0) {
        var single = xResolveClip(seq, trackType, tFilter, Number(spec.clipIndex));
        if (single) targets.push({ clip: single, trackIndex: tFilter, clipIndex: Number(spec.clipIndex), trackType: trackType });
        return targets;
    }

    var useSelected = Boolean(spec.selectedOnly);
    for (var ti = 0; ti < tracks.numTracks; ti++) {
        if (tFilter >= 0 && ti !== tFilter) continue;
        var tr = tracks[ti];
        for (var ci = 0; ci < tr.clips.numItems; ci++) {
            var cl = tr.clips[ci];
            if (useSelected) {
                var sel = false;
                try { sel = Boolean(cl.isSelected()); } catch (e) {}
                if (!sel) continue;
            }
            if (hasRange) {
                var cs = xTicksToSec(cl.start);
                var ce = xTicksToSec(cl.end);
                if (ce <= spec.inSec || cs >= spec.outSec) continue;
            }
            targets.push({ clip: cl, trackIndex: ti, clipIndex: ci, trackType: trackType });
        }
    }
    return targets;
}

function xFindQeClip(qeSeq, trackType, trackIndex, domClip) {
    try {
        var qeTr = trackType === "audio" ? qeSeq.getAudioTrackAt(trackIndex) : qeSeq.getVideoTrackAt(trackIndex);
        if (!qeTr) return null;
        var domStart = xTicksToSec(domClip.start);
        var domName = String(domClip.name || "");
        var best = null;
        var bestDiff = 999;
        for (var i = 0; i < qeTr.numItems; i++) {
            var item = qeTr.getItemAt(i);
            if (!item || item.type === "Empty") continue;
            var istart = 0;
            try { istart = xTicksToSec(item.start); } catch (e1) {}
            var diff = Math.abs(istart - domStart);
            if (diff < bestDiff && (item.name === domName || diff < 0.05)) {
                bestDiff = diff;
                best = item;
            }
        }
        return bestDiff < 0.25 ? best : null;
    } catch (e) {
        return null;
    }
}

function xApplyQeEffectIfMissing(seq, trackType, trackIndex, domClip, effectName, matchSub) {
    var existing = xFindComponent(domClip, String(effectName).toLowerCase(), matchSub);
    if (existing) return existing;
    var qeProj = xEnsureQE();
    if (!qeProj) return null;
    var qeSeq = qeProj.getActiveSequence();
    if (!qeSeq) return null;
    var qeClip = xFindQeClip(qeSeq, trackType, trackIndex, domClip);
    if (!qeClip) return null;
    var effObj = null;
    try {
        effObj = trackType === "audio" ? qeProj.getAudioEffectByName(effectName) : qeProj.getVideoEffectByName(effectName);
    } catch (e) {}
    if (!effObj) return null;
    var beforeCount = domClip.components.numItems;
    try {
        if (trackType === "audio") qeClip.addAudioEffect(effObj);
        else qeClip.addVideoEffect(effObj);
    } catch (e2) {
        return null;
    }
    if (domClip.components.numItems > beforeCount) {
        return domClip.components[domClip.components.numItems - 1];
    }
    return xFindComponent(domClip, String(effectName).toLowerCase(), matchSub);
}

function xSetPropKey(prop, timeSec, val, interpType) {
    if (!prop) return false;
    try {
        if (!prop.isTimeVarying()) {
            prop.setTimeVarying(true);
        }
        var t = xCreateTime(timeSec);
        prop.addKey(t);
        prop.setValueAtKey(t, val, true);
        if (interpType !== undefined && interpType !== null && prop.setInterpolationTypeAtKey) {
            try { prop.setInterpolationTypeAtKey(t, interpType, true); } catch (e2) {}
        }
        return true;
    } catch (e) {
        return false;
    }
}

function xGetNormalizedWorkAreaType(scopeMode) {
    if (scopeMode === "in_out") return 1; // ENCODE_IN_TO_OUT
    if (scopeMode === "work_area") return 2; // ENCODE_WORKAREA
    return 0; // ENCODE_ENTIRE
}

function xIsTrackLocked(tr) {
    try {
        if (typeof tr.isLocked === "function") return Boolean(tr.isLocked());
    } catch (e) {}
    return false;
}

var XHost = {
    // 1. Active sequence & environment metadata
    getActiveSequence: function () {
        try {
            if (!app.project) return xOk({ active: false, reason: "no_project" });
            var seq = app.project.activeSequence;
            var appDir = "";
            try { appDir = Folder(app.path).fsName; } catch (e0) {}
            if (!seq) {
                return xOk({
                    active: false,
                    projectName: String(app.project.name || ""),
                    projectPath: String(app.project.path || ""),
                    appVersion: String(app.version || ""),
                    appDir: appDir
                });
            }
            var fps = xGetSeqFps(seq);
            var settings = null;
            var width = 0;
            var height = 0;
            try {
                settings = seq.getSettings();
                width = settings.videoFrameWidth || 0;
                height = settings.videoFrameHeight || 0;
            } catch (e1) {}
            var inPt = -1;
            var outPt = -1;
            try { inPt = xTicksToSec(seq.getInPointAsTime()); } catch (e2) {}
            try { outPt = xTicksToSec(seq.getOutPointAsTime()); } catch (e3) {}
            var playhead = 0;
            try { playhead = xTicksToSec(seq.getPlayerPosition()); } catch (e4) {}
            var duration = 0;
            try { duration = xTicksToSec(seq.end); } catch (e5) {}
            return xOk({
                active: true,
                projectName: String(app.project.name || ""),
                projectPath: String(app.project.path || ""),
                appVersion: String(app.version || ""),
                appDir: appDir,
                sequenceId: String(seq.sequenceID),
                name: String(seq.name),
                fps: Math.round(fps * 1000) / 1000,
                width: width,
                height: height,
                duration: Math.round(duration * 1000) / 1000,
                playhead: Math.round(playhead * 1000) / 1000,
                inPoint: inPt >= 0 && inPt < 1000000 ? Math.round(inPt * 1000) / 1000 : 0,
                outPoint: outPt > 0 && outPt < 1000000 ? Math.round(outPt * 1000) / 1000 : 0,
                videoTrackCount: seq.videoTracks ? seq.videoTracks.numTracks : 0,
                audioTrackCount: seq.audioTracks ? seq.audioTracks.numTracks : 0
            });
        } catch (e) {
            return xErr(e);
        }
    },

    // 2. Project bins traversal
    listProjectBins: function (arg) {
        try {
            if (!app.project) return xErr("No open project");
            var opt = xParseArg(arg);
            var binPath = opt.binPath || "/";
            var recursive = Boolean(opt.recursive);
            var root = xFindBinByPath(app.project.rootItem, binPath);
            if (!root) return xErr("Bin not found: " + binPath);

            var out = [];
            function walk(node, prefix) {
                for (var i = 0; i < node.children.numItems; i++) {
                    var c = node.children[i];
                    if (!c) continue;
                    var itemType = "clip";
                    if (c.type === 2) itemType = "bin";
                    else if (c.isSequence && c.isSequence()) itemType = "sequence";
                    var mp = "";
                    try { mp = c.getMediaPath ? String(c.getMediaPath() || "") : ""; } catch (e1) {}
                    var dur = 0;
                    try {
                        if (c.getOutPoint) dur = xTicksToSec(c.getOutPoint()) - xTicksToSec(c.getInPoint());
                    } catch (e2) {}
                    var fullPath = prefix === "/" ? "/" + c.name : prefix + "/" + c.name;
                    out.push({
                        nodeId: String(c.nodeId || ""),
                        name: String(c.name || ""),
                        type: itemType,
                        path: fullPath,
                        duration: dur > 0 ? Math.round(dur * 1000) / 1000 : 0,
                        mediaPath: mp
                    });
                    if (recursive && c.type === 2) {
                        walk(c, fullPath);
                    }
                }
            }
            walk(root, binPath === "/" ? "/" : String(binPath).replace(/\/+$/, ""));
            return xOk({ binPath: binPath, count: out.length, items: out });
        } catch (e) {
            return xErr(e);
        }
    },

    // 3. Open sequence by id or name
    openSequence: function (arg) {
        try {
            if (!app.project) return xErr("No open project");
            var opt = xParseArg(arg);
            var seq = xGetSeqByIdOrName(opt.idOrName || opt.sequenceId || opt.name || "");
            if (!seq) return xErr("Sequence not found");
            app.project.openSequence(seq.sequenceID);
            return xOk({ sequenceId: String(seq.sequenceID), name: String(seq.name) });
        } catch (e) {
            return xErr(e);
        }
    },

    // 4. Duplicate active sequence into backup bin
    duplicateSequence: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var seq = app.project.activeSequence;
            var newName = opt.newName || (seq.name + " - Backup");
            var binName = opt.backupBinName || "X-Backups";
            var cloned = xCloneSequenceToBackup(seq, newName, binName);
            if (!cloned) return xErr("Sequence clone failed");
            return xOk({ sequenceId: String(cloned.sequenceID), name: String(cloned.name), bin: binName });
        } catch (e) {
            return xErr(e);
        }
    },

    // 5. Set sequence In/Out marks
    setInOut: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var seq = app.project.activeSequence;
            if (typeof opt.inSec === "number") seq.setInPoint(opt.inSec);
            if (typeof opt.outSec === "number") seq.setOutPoint(opt.outSec);
            return xOk({
                inPoint: xTicksToSec(seq.getInPointAsTime()),
                outPoint: xTicksToSec(seq.getOutPointAsTime())
            });
        } catch (e) {
            return xErr(e);
        }
    },

    // 6. Move playhead
    seekPlayhead: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var sec = Math.max(0, Number(opt.timeSec) || 0);
            app.project.activeSequence.setPlayerPosition(xSecToTicksStr(sec));
            return xOk({ playhead: sec });
        } catch (e) {
            return xErr(e);
        }
    },

    // 7. Read full timeline snapshot
    readTimeline: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var seq = app.project.activeSequence;
            var hasWin = (typeof opt.fromSec === "number" && typeof opt.toSec === "number");
            var videoTracks = [];
            var audioTracks = [];

            for (var vt = 0; vt < seq.videoTracks.numTracks; vt++) {
                var vTrack = seq.videoTracks[vt];
                var vClips = [];
                for (var vc = 0; vc < vTrack.clips.numItems; vc++) {
                    var vcl = vTrack.clips[vc];
                    var vs = xTicksToSec(vcl.start);
                    var ve = xTicksToSec(vcl.end);
                    if (hasWin && (ve <= opt.fromSec || vs >= opt.toSec)) continue;
                    var vmp = "";
                    try { vmp = vcl.projectItem && vcl.projectItem.getMediaPath ? String(vcl.projectItem.getMediaPath() || "") : ""; } catch (e1) {}
                    var vsel = false;
                    try { vsel = Boolean(vcl.isSelected()); } catch (e2) {}
                    vClips.push({
                        trackIndex: vt,
                        clipIndex: vc,
                        nodeId: String(vcl.nodeId || ""),
                        name: String(vcl.name || ""),
                        start: Math.round(vs * 1000) / 1000,
                        end: Math.round(ve * 1000) / 1000,
                        inPoint: Math.round(xTicksToSec(vcl.inPoint) * 1000) / 1000,
                        outPoint: Math.round(xTicksToSec(vcl.outPoint) * 1000) / 1000,
                        mediaPath: vmp,
                        selected: vsel,
                        disabled: Boolean(vcl.disabled)
                    });
                }
                videoTracks.push({ index: vt, name: String(vTrack.name || ("V" + (vt + 1))), muted: Boolean(vTrack.isMuted && vTrack.isMuted()), locked: xIsTrackLocked(vTrack), clips: vClips });
            }

            for (var at = 0; at < seq.audioTracks.numTracks; at++) {
                var aTrack = seq.audioTracks[at];
                var aClips = [];
                for (var ac = 0; ac < aTrack.clips.numItems; ac++) {
                    var acl = aTrack.clips[ac];
                    var as = xTicksToSec(acl.start);
                    var ae = xTicksToSec(acl.end);
                    if (hasWin && (ae <= opt.fromSec || as >= opt.toSec)) continue;
                    var amp = "";
                    try { amp = acl.projectItem && acl.projectItem.getMediaPath ? String(acl.projectItem.getMediaPath() || "") : ""; } catch (e3) {}
                    var asel = false;
                    try { asel = Boolean(acl.isSelected()); } catch (e4) {}
                    aClips.push({
                        trackIndex: at,
                        clipIndex: ac,
                        nodeId: String(acl.nodeId || ""),
                        name: String(acl.name || ""),
                        start: Math.round(as * 1000) / 1000,
                        end: Math.round(ae * 1000) / 1000,
                        inPoint: Math.round(xTicksToSec(acl.inPoint) * 1000) / 1000,
                        outPoint: Math.round(xTicksToSec(acl.outPoint) * 1000) / 1000,
                        mediaPath: amp,
                        selected: asel,
                        disabled: Boolean(acl.disabled)
                    });
                }
                audioTracks.push({ index: at, name: String(aTrack.name || ("A" + (at + 1))), muted: Boolean(aTrack.isMuted && aTrack.isMuted()), locked: xIsTrackLocked(aTrack), clips: aClips });
            }

            var markers = [];
            try {
                var m = seq.markers.getFirstMarker();
                while (m) {
                    markers.push({
                        guid: String(m.guid || ""),
                        name: String(m.name || ""),
                        comments: String(m.comments || ""),
                        start: Math.round(xTicksToSec(m.start) * 1000) / 1000,
                        end: Math.round(xTicksToSec(m.end) * 1000) / 1000,
                        colorIndex: m.getColorByIndex ? m.getColorByIndex() : 0
                    });
                    m = seq.markers.getNextMarker(m);
                }
            } catch (e5) {}

            return xOk({
                sequenceId: String(seq.sequenceID),
                name: String(seq.name),
                fps: Math.round(xGetSeqFps(seq) * 1000) / 1000,
                duration: Math.round(xTicksToSec(seq.end) * 1000) / 1000,
                playhead: Math.round(xTicksToSec(seq.getPlayerPosition()) * 1000) / 1000,
                videoTracks: videoTracks,
                audioTracks: audioTracks,
                markers: markers
            });
        } catch (e) {
            return xErr(e);
        }
    },

    // 8. Export frame PNG at exact timeline time
    exportFramePNG: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var timeSec = Number(opt.timeSec);
            if (isNaN(timeSec)) timeSec = xTicksToSec(app.project.activeSequence.getPlayerPosition());
            var outPath = String(opt.outPath || "");
            if (!outPath) return xErr("Missing outPath");
            var qeProj = xEnsureQE();
            if (!qeProj) return xErr("QE DOM unavailable");
            var qeSeq = qeProj.getActiveSequence();
            if (!qeSeq) return xErr("Active QE sequence unavailable");
            var fps = xGetSeqFps(app.project.activeSequence);
            var tc = xSecToTimecode(timeSec, fps);
            var res = qeSeq.exportFramePNG(tc, outPath);
            var f = new File(outPath);
            if (!f.exists && !new File(outPath + ".png").exists) {
                return xErr("exportFramePNG produced no file (tc=" + tc + ", res=" + String(res) + ")");
            }
            var finalPath = f.exists ? f.fsName : new File(outPath + ".png").fsName;
            return xOk({ path: finalPath, timeSec: timeSec, timecode: tc });
        } catch (e) {
            return xErr(e);
        }
    },

    // 9. Export sequence audio to WAV for analysis / Whisper transcription
    exportAudioWAV: function (arg) {
        var origMutes = [];
        var seq = null;
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            seq = app.project.activeSequence;
            var outWavPath = String(opt.outWavPath || "");
            var eprPath = String(opt.eprPath || "");
            var scopeMode = String(opt.scopeMode || "sequence");
            var tracksCsv = opt.tracksCsv !== undefined && opt.tracksCsv !== null ? String(opt.tracksCsv) : "";
            if (!outWavPath || !eprPath) return xErr("Missing outWavPath or eprPath");

            // Handle selected clips scope by temporarily setting In/Out
            var origIn = xTicksToSec(seq.getInPointAsTime());
            var origOut = xTicksToSec(seq.getOutPointAsTime());
            var restoreInOut = false;
            if (scopeMode === "selected") {
                var minS = 1e12;
                var maxE = -1;
                for (var at0 = 0; at0 < seq.audioTracks.numTracks; at0++) {
                    var tr0 = seq.audioTracks[at0];
                    for (var c0 = 0; c0 < tr0.clips.numItems; c0++) {
                        var cl0 = tr0.clips[c0];
                        var isSel = false;
                        try { isSel = Boolean(cl0.isSelected()); } catch (es) {}
                        if (isSel) {
                            var cs0 = xTicksToSec(cl0.start);
                            var ce0 = xTicksToSec(cl0.end);
                            if (cs0 < minS) minS = cs0;
                            if (ce0 > maxE) maxE = ce0;
                        }
                    }
                }
                if (maxE > minS) {
                    seq.setInPoint(minS);
                    seq.setOutPoint(maxE);
                    restoreInOut = true;
                    scopeMode = "in_out";
                }
            }

            // Temporarily mute unchecked audio tracks
            var allowed = null;
            if (tracksCsv.length > 0) {
                allowed = {};
                var parts = tracksCsv.split(",");
                for (var p = 0; p < parts.length; p++) {
                    var idx = parseInt(parts[p], 10);
                    if (!isNaN(idx)) allowed[idx] = true;
                }
            }
            for (var i = 0; i < seq.audioTracks.numTracks; i++) {
                var tr = seq.audioTracks[i];
                var wasMuted = false;
                try { wasMuted = Boolean(tr.isMuted()); } catch (em) {}
                origMutes.push(wasMuted);
                if (allowed !== null) {
                    try { tr.setMute(allowed[i] ? 0 : 1); } catch (em2) {}
                }
            }

            var workAreaType = xGetNormalizedWorkAreaType(scopeMode);
            var outFile = new File(outWavPath);
            if (outFile.exists) outFile.remove();
            var expRes = seq.exportAsMediaDirect(outWavPath, eprPath, workAreaType);

            if (restoreInOut) {
                try {
                    if (origIn >= 0 && origIn < 1000000) seq.setInPoint(origIn);
                    if (origOut > 0 && origOut < 1000000) seq.setOutPoint(origOut);
                } catch (er) {}
            }

            var finalFile = new File(outWavPath);
            if (!finalFile.exists) {
                return xErr("WAV export failed (result=" + String(expRes) + ")");
            }
            return xOk({ path: finalFile.fsName, sizeBytes: finalFile.length });
        } catch (e) {
            return xErr(e);
        } finally {
            if (seq && origMutes.length > 0) {
                for (var r = 0; r < origMutes.length && r < seq.audioTracks.numTracks; r++) {
                    try { seq.audioTracks[r].setMute(origMutes[r] ? 1 : 0); } catch (ef) {}
                }
            }
        }
    },

    // 10. Reverse-order razor + ripple delete for Auto Cut
    cutAndRippleRemoveRanges: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var plan = opt;
            if (opt.planJsonPath) {
                var txt = xReadFileText(opt.planJsonPath);
                if (!txt) return xErr("Could not read planJsonPath");
                plan = JSON.parse(txt);
            }
            var ranges = plan.ranges || [];
            if (!(ranges instanceof Array) || ranges.length === 0) {
                return xOk({ cutsApplied: 0, removedClips: 0, note: "No silence ranges to remove" });
            }

            var seq = app.project.activeSequence;
            var fps = xGetSeqFps(seq);
            var frameTicks = Math.round(X_TICKS_PER_SEC / fps);
            var backupName = "";
            if (plan.createBackup !== false) {
                backupName = seq.name + " - Pre-AutoCut";
                xCloneSequenceToBackup(seq, backupName, "X-Backups");
            }

            // Sort and merge overlapping ranges
            var sorted = [];
            for (var i = 0; i < ranges.length; i++) {
                var rs = Math.max(0, Number(ranges[i].start) || 0);
                var re = Math.max(rs, Number(ranges[i].end) || 0);
                if (re - rs > 0.04) sorted.push({ start: rs, end: re });
            }
            sorted.sort(function (a, b) { return a.start - b.start; });
            var merged = [];
            for (var m = 0; m < sorted.length; m++) {
                if (merged.length === 0 || sorted[m].start > merged[merged.length - 1].end + 0.01) {
                    merged.push({ start: sorted[m].start, end: sorted[m].end });
                } else if (sorted[m].end > merged[merged.length - 1].end) {
                    merged[merged.length - 1].end = sorted[m].end;
                }
            }

            var qeProj = xEnsureQE();
            var qeSeq = qeProj ? qeProj.getActiveSequence() : null;
            if (!qeSeq) return xErr("QE sequence unavailable for razor cuts");

            // Collect unique razor points snapped to frame boundaries
            var cutTimes = [];
            for (var k = 0; k < merged.length; k++) {
                var sTick = Math.round(merged[k].start * X_TICKS_PER_SEC / frameTicks) * frameTicks;
                var eTick = Math.round(merged[k].end * X_TICKS_PER_SEC / frameTicks) * frameTicks;
                cutTimes.push(sTick / X_TICKS_PER_SEC);
                cutTimes.push(eTick / X_TICKS_PER_SEC);
            }
            cutTimes.sort(function (a, b) { return b - a; }); // Reverse order

            var razored = 0;
            var prev = -1;
            for (var ct = 0; ct < cutTimes.length; ct++) {
                var tVal = cutTimes[ct];
                if (prev >= 0 && Math.abs(tVal - prev) < (0.5 / fps)) continue;
                prev = tVal;
                var tc = xSecToTimecode(tVal, fps);
                try {
                    qeSeq.razor(tc);
                    razored++;
                } catch (er) {}
            }

            // Remove clips strictly inside merged silence ranges (reverse order)
            var tol = 1.5 / fps;
            var removed = 0;
            var mergedDesc = merged.slice(0).reverse();
            for (var rIdx = 0; rIdx < mergedDesc.length; rIdx++) {
                var rg = mergedDesc[rIdx];
                // Video tracks
                for (var vt = seq.videoTracks.numTracks - 1; vt >= 0; vt--) {
                    var vtr = seq.videoTracks[vt];
                    if (xIsTrackLocked(vtr)) continue;
                    for (var vc = vtr.clips.numItems - 1; vc >= 0; vc--) {
                        var vcl = vtr.clips[vc];
                        var vcs = xTicksToSec(vcl.start);
                        var vce = xTicksToSec(vcl.end);
                        if (vcs >= rg.start - tol && vce <= rg.end + tol && vce > vcs) {
                            try {
                                vcl.remove(true, true);
                                removed++;
                            } catch (evr) {}
                        }
                    }
                }
                // Audio tracks (any remaining unlinked audio clips)
                for (var at = seq.audioTracks.numTracks - 1; at >= 0; at--) {
                    var atr = seq.audioTracks[at];
                    if (xIsTrackLocked(atr)) continue;
                    for (var ac = atr.clips.numItems - 1; ac >= 0; ac--) {
                        var acl = atr.clips[ac];
                        var acs = xTicksToSec(acl.start);
                        var ace = xTicksToSec(acl.end);
                        if (acs >= rg.start - tol && ace <= rg.end + tol && ace > acs) {
                            try {
                                acl.remove(true, true);
                                removed++;
                            } catch (ear) {}
                        }
                    }
                }
            }

            return xOk({
                backup: backupName,
                rangesCount: merged.length,
                cutsApplied: razored,
                removedClips: removed,
                newDuration: Math.round(xTicksToSec(seq.end) * 1000) / 1000
            });
        } catch (e) {
            return xErr(e);
        }
    },

    // 11. Read effects & properties of a clip
    readClipEffects: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var seq = app.project.activeSequence;
            var targets = xCollectTargetClips(seq, opt);
            if (targets.length === 0) {
                opt.selectedOnly = true;
                targets = xCollectTargetClips(seq, opt);
            }
            var clipsOut = [];
            for (var t = 0; t < targets.length; t++) {
                var info = targets[t];
                var cl = info.clip;
                var comps = [];
                for (var ci = 0; ci < cl.components.numItems; ci++) {
                    var comp = cl.components[ci];
                    var props = [];
                    for (var pi = 0; pi < comp.properties.numItems; pi++) {
                        var prop = comp.properties[pi];
                        var val = null;
                        var tv = false;
                        try { tv = Boolean(prop.isTimeVarying()); } catch (e0) {}
                        try { val = prop.getValue(); } catch (e1) {}
                        var keys = [];
                        if (tv && prop.getKeys) {
                            try {
                                var kt = prop.getKeys();
                                if (kt && kt.length) {
                                    var maxK = Math.min(kt.length, 60);
                                    for (var ki = 0; ki < maxK; ki++) {
                                        keys.push({ t: Math.round(xTicksToSec(kt[ki]) * 1000) / 1000, v: prop.getValueAtKey(kt[ki]) });
                                    }
                                }
                            } catch (e2) {}
                        }
                        props.push({ name: String(prop.displayName || ""), value: val, timeVarying: tv, keys: keys });
                    }
                    comps.push({ name: String(comp.displayName || ""), matchName: String(comp.matchName || ""), properties: props });
                }
                clipsOut.push({
                    trackType: info.trackType,
                    trackIndex: info.trackIndex,
                    clipIndex: info.clipIndex,
                    name: String(cl.name || ""),
                    start: Math.round(xTicksToSec(cl.start) * 1000) / 1000,
                    end: Math.round(xTicksToSec(cl.end) * 1000) / 1000,
                    components: comps
                });
            }
            return xOk({ clips: clipsOut });
        } catch (e) {
            return xErr(e);
        }
    },

    // 12. List installed native + third-party Premiere effects
    getInstalledEffects: function () {
        try {
            var qeProj = xEnsureQE();
            if (!qeProj) return xErr("QE DOM unavailable");
            var vEff = [];
            var aEff = [];
            try {
                var vl = qeProj.getVideoEffectList();
                if (vl && vl.length) {
                    for (var i = 0; i < vl.length; i++) vEff.push(String(vl[i]));
                }
            } catch (e1) {}
            try {
                var al = qeProj.getAudioEffectList();
                if (al && al.length) {
                    for (var j = 0; j < al.length; j++) aEff.push(String(al[j]));
                }
            } catch (e2) {}
            return xOk({ videoEffects: vEff, audioEffects: aEff });
        } catch (e) {
            return xErr(e);
        }
    },

    // 13. Apply/edit effect with static values or keyframes
    applyEffect: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var effName = String(spec.effectName || "");
            if (!effName) return xErr("Missing effectName");
            var targets = xCollectTargetClips(seq, spec);
            if (targets.length === 0) return xErr("No matching target clips");

            var applied = 0;
            for (var i = 0; i < targets.length; i++) {
                var info = targets[i];
                var comp = null;
                var low = effName.toLowerCase();
                if (low === "motion" || low === "opacity" || low === "volume") {
                    comp = xFindComponent(info.clip, low, null);
                } else {
                    comp = xApplyQeEffectIfMissing(seq, info.trackType, info.trackIndex, info.clip, effName, spec.matchNameSub || null);
                }
                if (!comp) continue;
                var params = spec.params || [];
                var clipStart = xTicksToSec(info.clip.inPoint);
                for (var p = 0; p < params.length; p++) {
                    var pd = params[p];
                    var prop = xFindProperty(comp, pd.aliases || [pd.name]);
                    if (!prop) continue;
                    if (pd.keyframes && pd.keyframes instanceof Array && pd.keyframes.length > 0) {
                        for (var k = 0; k < pd.keyframes.length; k++) {
                            var kf = pd.keyframes[k];
                            var interp = kf.interp === "ease" ? 5 : (kf.interp === "hold" ? 4 : 0);
                            xSetPropKey(prop, clipStart + (Number(kf.t) || 0), kf.value, interp);
                        }
                    } else if (typeof pd.value !== "undefined") {
                        try { prop.setValue(pd.value, true); } catch (ev) {}
                    }
                }
                applied++;
            }
            return xOk({ effectName: effName, appliedCount: applied });
        } catch (e) {
            return xErr(e);
        }
    },

    // 14. Apply or update Lumetri Color grade
    applyColorGrade: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            spec.trackType = "video";
            if (!spec.selectedOnly && spec.inSec === undefined && spec.trackIndex === undefined) {
                spec.selectedOnly = true;
            }
            var targets = xCollectTargetClips(seq, spec);
            if (targets.length === 0) return xErr("No video clips matched color grade target");

            var map = [
                { key: "temperature", aliases: ["Temperature", "Temperatura"] },
                { key: "tint", aliases: ["Tint", "Colorir", "Matiz"] },
                { key: "exposure", aliases: ["Exposure", "Exposição", "Exposicao"] },
                { key: "contrast", aliases: ["Contrast", "Contraste"] },
                { key: "highlights", aliases: ["Highlights", "Realces"] },
                { key: "shadows", aliases: ["Shadows", "Sombras"] },
                { key: "whites", aliases: ["Whites", "Brancos"] },
                { key: "blacks", aliases: ["Blacks", "Pretos"] },
                { key: "saturation", aliases: ["Saturation", "Saturação", "Saturacao"] },
                { key: "vibrance", aliases: ["Vibrance", "Vibração", "Vibracao"] },
                { key: "sharpen", aliases: ["Sharpen", "Nitidez"] }
            ];

            var applied = 0;
            for (var i = 0; i < targets.length; i++) {
                var info = targets[i];
                var comp = xApplyQeEffectIfMissing(seq, "video", info.trackIndex, info.clip, "Lumetri Color", "lumetri");
                if (!comp) continue;
                var vals = spec.values || spec;
                for (var m = 0; m < map.length; m++) {
                    var entry = map[m];
                    if (typeof vals[entry.key] === "number") {
                        var prop = xFindProperty(comp, entry.aliases);
                        if (prop) {
                            try { prop.setValue(vals[entry.key], true); } catch (e1) {}
                        }
                    }
                }
                if (vals.lutPath) {
                    var lutProp = xFindProperty(comp, ["Input LUT", "Look"]);
                    if (lutProp) {
                        try { lutProp.setValue(String(vals.lutPath), true); } catch (e2) {}
                    }
                }
                applied++;
            }
            return xOk({ appliedCount: applied });
        } catch (e) {
            return xErr(e);
        }
    },

    // 15. Apply smooth contextual Auto Zoom on isolated video track (keeps upper tracks untouched)
    applyAutoZoom: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var trackIndex = (typeof spec.trackIndex === "number") ? spec.trackIndex : 0;
            if (trackIndex < 0 || trackIndex >= seq.videoTracks.numTracks) {
                return xErr("Invalid trackIndex: " + trackIndex);
            }
            var moments = spec.moments || [];
            if (!(moments instanceof Array) || moments.length === 0) {
                return xErr("No zoom moments provided");
            }
            var tr = seq.videoTracks[trackIndex];
            var placed = 0;
            var easeFn = function (u) {
                if (u <= 0) return 0;
                if (u >= 1) return 1;
                return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
            };
            var clamp = function (v, lo, hi) {
                return v < lo ? lo : (v > hi ? hi : v);
            };
            var interp = spec.style === "jump" ? 4 : 5; // 5 = Bezier, 4 = Hold

            for (var m = 0; m < moments.length; m++) {
                var mm = moments[m];
                var mStart = Number(mm.time) || 0;
                var holdDur = Number(mm.duration) || 3.5;
                var easeIn = Number(mm.easeIn || mm.easeSec) || 1.1;
                var easeOut = Number(mm.easeOut || mm.easeSec) || 1.0;
                var mEnd = mStart + holdDur;
                var peakScale = Number(mm.zoomAmount) || 120;
                var creepScale = Number(mm.creepScale) || peakScale;
                var fx = (typeof mm.focusX === "number") ? mm.focusX : ((typeof mm.x === "number") ? (mm.x / 100) * 1920 : 960);
                var fy = (typeof mm.focusY === "number") ? mm.focusY : ((typeof mm.y === "number") ? (mm.y / 100) * 1080 : 540);
                var tx = (typeof mm.targetX === "number") ? mm.targetX : 1020;
                var ty = (typeof mm.targetY === "number") ? mm.targetY : 540;

                var evalAt = function (absT, baseScale, basePos) {
                    var sPct = baseScale;
                    if (absT >= mStart && absT <= mEnd) {
                        if (absT < mStart + easeIn) {
                            var u1 = easeFn((absT - mStart) / easeIn);
                            sPct = baseScale + (peakScale - baseScale) * u1;
                        } else if (absT > mEnd - easeOut) {
                            var u2 = easeFn((mEnd - absT) / easeOut);
                            sPct = baseScale + (creepScale - baseScale) * u2;
                        } else {
                            var midSpan = Math.max(0.01, (mEnd - easeOut) - (mStart + easeIn));
                            var uMid = clamp((absT - (mStart + easeIn)) / midSpan, 0, 1);
                            sPct = peakScale + (creepScale - peakScale) * uMid;
                        }
                    }
                    var s = sPct / 100;
                    var isSideBySideLeft = (Math.abs(basePos[0] - 1.0) < 0.08);
                    var pxNorm = basePos[0];
                    var pyNorm = basePos[1];
                    if (isSideBySideLeft) {
                        var pxPx = clamp(tx + (1920 - fx) * s, 1920, 1920 * s);
                        var pyPx = clamp(ty - (fy - 540) * s, 1080 - 540 * s, 540 * s);
                        pxNorm = pxPx / 1920;
                        pyNorm = pyPx / 1080;
                    } else if (Math.abs(fx - 960) > 10 || Math.abs(fy - 540) > 10) {
                        var p2x = clamp(960 - (fx - 960) * (s - 1), 1920 - 960 * s, 960 * s);
                        var p2y = clamp(540 - (fy - 540) * (s - 1), 1080 - 540 * s, 540 * s);
                        pxNorm = p2x / 1920;
                        pyNorm = p2y / 1080;
                    }
                    return { scale: sPct, pos: [pxNorm, pyNorm] };
                };

                var clipHits = 0;
                for (var ci = 0; ci < tr.clips.numItems; ci++) {
                    var cl = tr.clips[ci];
                    var clipStart = xTicksToSec(cl.start);
                    var clipEnd = xTicksToSec(cl.end);
                    if (clipEnd <= mStart || clipStart >= mEnd) continue;

                    var motion = xFindComponent(cl, "motion", "ae.adbe motion");
                    if (!motion) continue;
                    var scaleProp = xFindProperty(motion, ["Scale", "Escala"]);
                    var posProp = xFindProperty(motion, ["Position", "Posição", "Posicao"]);
                    if (!scaleProp) continue;

                    var clipIn = xTicksToSec(cl.inPoint);
                    var baseScale = 100;
                    var basePos = [0.5, 0.5];
                    try {
                        var bv = scaleProp.getValue();
                        if (typeof bv === "number" && bv > 10) baseScale = bv;
                    } catch (eb) {}
                    try {
                        if (posProp) {
                            var bp = posProp.getValue();
                            if (bp && bp.length >= 2) basePos = [Number(bp[0]), Number(bp[1])];
                        }
                    } catch (ebp) {}

                    var segStart = Math.max(clipStart, mStart);
                    var segEnd = Math.min(clipEnd, mEnd);
                    var pts = [segStart, segEnd];
                    var keyMarks = [mStart + easeIn, mEnd - easeOut];
                    for (var km = 0; km < keyMarks.length; km++) {
                        if (keyMarks[km] > segStart + 0.04 && keyMarks[km] < segEnd - 0.04) {
                            pts.push(keyMarks[km]);
                        }
                    }
                    pts.sort(function (a, b) { return a - b; });
                    for (var pi = 0; pi < pts.length; pi++) {
                        var absT = pts[pi];
                        var srcT = clipIn + (absT - clipStart);
                        var ev = evalAt(absT, baseScale, basePos);
                        xSetPropKey(scaleProp, srcT, ev.scale, interp);
                        if (posProp) xSetPropKey(posProp, srcT, ev.pos, interp);
                    }
                    clipHits++;
                }
                if (clipHits > 0) placed++;
            }
            return xOk({ trackIndex: trackIndex, zoomsPlaced: placed });
        } catch (e) {
            return xErr(e);
        }
    },

    // 16. Smart Ease keyframe animations
    applySmartEase: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            spec.trackType = "video";
            if (!spec.selectedOnly && spec.inSec === undefined && spec.trackIndex === undefined) {
                spec.selectedOnly = true;
            }
            var targets = xCollectTargetClips(seq, spec);
            if (targets.length === 0) return xErr("No video clips selected or matched");

            var preset = String(spec.animation || "pop");
            var placement = String(spec.placement || "in");
            var dur = Math.max(0.1, Number(spec.duration) || 0.45);
            var intensity = Math.max(0.1, Math.min(3, Number(spec.intensity) || 1));
            var interp = spec.curve === "linear" ? 0 : (spec.curve === "hold" ? 4 : 5);

            var applied = 0;
            for (var i = 0; i < targets.length; i++) {
                var cl = targets[i].clip;
                var motion = xFindComponent(cl, "motion", "ae.adbe motion");
                var opacity = xFindComponent(cl, "opacity", "ae.adbe opacity");
                var clipIn = xTicksToSec(cl.inPoint);
                var clipDur = xTicksToSec(cl.end) - xTicksToSec(cl.start);
                var clipOut = clipIn + clipDur;

                if (preset === "ease_existing") {
                    var comps = [motion, opacity];
                    for (var c = 0; c < comps.length; c++) {
                        if (!comps[c]) continue;
                        for (var p = 0; p < comps[c].properties.numItems; p++) {
                            var pr = comps[c].properties[p];
                            if (pr && pr.isTimeVarying && pr.isTimeVarying() && pr.getKeys) {
                                var ks = pr.getKeys();
                                for (var k = 0; ks && k < ks.length; k++) {
                                    try { pr.setInterpolationTypeAtKey(ks[k], interp, true); } catch (ek) {}
                                }
                            }
                        }
                    }
                    applied++;
                    continue;
                }

                var d = Math.min(dur, clipDur * 0.48);
                if (preset === "fade" && opacity) {
                    var op = xFindProperty(opacity, ["Opacity", "Opacidade"]);
                    if (op) {
                        if (placement === "in" || placement === "inout") {
                            xSetPropKey(op, clipIn, 0, interp);
                            xSetPropKey(op, clipIn + d, 100, interp);
                        }
                        if (placement === "out" || placement === "inout") {
                            xSetPropKey(op, clipOut - d, 100, interp);
                            xSetPropKey(op, clipOut, 0, interp);
                        }
                    }
                } else if (motion) {
                    var sp = xFindProperty(motion, ["Scale", "Escala"]);
                    var pp = xFindProperty(motion, ["Position", "Posição", "Posicao"]);
                    var baseScale = sp ? Number(sp.getValue()) || 100 : 100;
                    if (preset === "pop" && sp) {
                        var startS = Math.max(1, baseScale * (1 - 0.18 * intensity));
                        var overS = baseScale * (1 + 0.05 * intensity);
                        if (placement === "in" || placement === "inout") {
                            xSetPropKey(sp, clipIn, startS, interp);
                            xSetPropKey(sp, clipIn + d * 0.7, overS, interp);
                            xSetPropKey(sp, clipIn + d, baseScale, interp);
                        }
                        if (placement === "out" || placement === "inout") {
                            xSetPropKey(sp, clipOut - d, baseScale, interp);
                            xSetPropKey(sp, clipOut, startS, interp);
                        }
                    } else if ((preset === "slide" || preset === "rise") && pp) {
                        var basePos = [0.5, 0.5];
                        try {
                            var bpv = pp.getValue();
                            if (bpv && bpv.length >= 2) basePos = [bpv[0], bpv[1]];
                        } catch (ep) {}
                        var offX = preset === "slide" ? -0.18 * intensity : 0;
                        var offY = preset === "rise" ? 0.14 * intensity : 0;
                        if (placement === "in" || placement === "inout") {
                            xSetPropKey(pp, clipIn, [basePos[0] + offX, basePos[1] + offY], interp);
                            xSetPropKey(pp, clipIn + d, basePos, interp);
                        }
                        if (placement === "out" || placement === "inout") {
                            xSetPropKey(pp, clipOut - d, basePos, interp);
                            xSetPropKey(pp, clipOut, [basePos[0] - offX, basePos[1] - offY], interp);
                        }
                    } else if (preset === "zoom" && sp) {
                        xSetPropKey(sp, clipIn, baseScale, interp);
                        xSetPropKey(sp, clipOut, baseScale * (1 + 0.12 * intensity), interp);
                    } else if (preset === "punch" && sp) {
                        var pScale = baseScale * (1 + 0.22 * intensity);
                        xSetPropKey(sp, clipIn, pScale, interp);
                        xSetPropKey(sp, clipIn + Math.min(0.35, d), baseScale, interp);
                    }
                }
                applied++;
            }
            return xOk({ animation: preset, placement: placement, appliedCount: applied });
        } catch (e) {
            return xErr(e);
        }
    },

    // 17. Apply parsed JSON/.prfpset preset to selected clips
    applyParsedPreset: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var preset = opt.preset || opt;
            if (opt.presetJsonPath) {
                var txt = xReadFileText(opt.presetJsonPath);
                if (!txt) return xErr("Preset JSON not found");
                preset = JSON.parse(txt);
            }
            var effects = preset.effects || [];
            var applied = 0;
            for (var i = 0; i < effects.length; i++) {
                var eff = effects[i];
                var rStr = XHost.applyEffect({
                    effectName: eff.name,
                    matchNameSub: eff.matchName || null,
                    trackType: eff.isAudio ? "audio" : "video",
                    selectedOnly: true,
                    params: eff.params || []
                });
                var r = JSON.parse(rStr);
                if (r.ok) applied += r.appliedCount || 0;
            }
            return xOk({ presetName: String(preset.name || ""), effectsApplied: applied });
        } catch (e) {
            return xErr(e);
        }
    },

    // 18. Set audio volume (dB) on target clips/track/range
    setAudioVolume: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            spec.trackType = "audio";
            var targets = xCollectTargetClips(seq, spec);
            if (targets.length === 0) return xErr("No matching audio clips");
            var db = Number(spec.db);
            var relative = Boolean(spec.relative);
            var applied = 0;
            for (var i = 0; i < targets.length; i++) {
                var cl = targets[i].clip;
                var volComp = xFindComponent(cl, "volume", "volume");
                if (!volComp) continue;
                var lvlProp = xFindProperty(volComp, ["Level", "Nível", "Nivel"]);
                if (!lvlProp) continue;
                var newDb = db;
                if (relative) {
                    var curLin = Number(lvlProp.getValue()) || 1;
                    newDb = xLinearToDb(curLin) + db;
                }
                newDb = Math.max(-60, Math.min(15, newDb));
                var newLin = xDbToLinear(newDb);
                try {
                    if (lvlProp.isTimeVarying()) lvlProp.setTimeVarying(false);
                    lvlProp.setValue(newLin, true);
                    applied++;
                } catch (e1) {}
            }
            return xOk({ appliedCount: applied, db: db, relative: relative });
        } catch (e) {
            return xErr(e);
        }
    },

    // 19. Import SRT file and create Premiere Caption Track
    importSrtAsCaptionTrack: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var srtPath = String(opt.srtPath || "");
            if (!srtPath) return xErr("Missing srtPath");
            var f = new File(srtPath);
            if (!f.exists) return xErr("SRT file not found: " + srtPath);
            var bin = xFindOrCreateBin(app.project.rootItem, "X Captions");
            var beforeCount = bin.children.numItems;
            app.project.importFiles([srtPath], true, bin, false);
            var srtItem = null;
            if (bin.children.numItems > beforeCount) {
                srtItem = bin.children[bin.children.numItems - 1];
            } else {
                srtItem = xFindItemByMediaPath(app.project.rootItem, srtPath);
            }
            if (!srtItem) return xErr("Imported SRT item not found in bin");
            var offsetSec = Number(opt.offsetSec) || 0;
            try {
                app.project.activeSequence.createCaptionTrack(srtItem, offsetSec);
                return xOk({ method: "createCaptionTrack", itemName: String(srtItem.name), offsetSec: offsetSec });
            } catch (ce) {
                return xOk({ method: "importOnly", itemName: String(srtItem.name), warning: String(ce) });
            }
        } catch (e) {
            return xErr(e);
        }
    },

    // 20. Import & place media/SFX/overlay on first free track at timeSec
    placeMediaAtTime: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var filePath = String(opt.filePath || "");
            if (!filePath) return xErr("Missing filePath");
            var seq = app.project.activeSequence;
            var timeSec = typeof opt.timeSec === "number" ? opt.timeSec : xTicksToSec(seq.getPlayerPosition());
            var trackType = opt.trackType === "audio" ? "audio" : "video";
            var reqTrack = typeof opt.trackIndex === "number" ? opt.trackIndex : 0;
            var findFree = opt.findFreeTrack !== false;

            var item = xFindItemByMediaPath(app.project.rootItem, filePath);
            if (!item) {
                var bin = xFindOrCreateBin(app.project.rootItem, "X Media");
                var before = bin.children.numItems;
                app.project.importFiles([filePath], true, bin, false);
                if (bin.children.numItems > before) {
                    item = bin.children[bin.children.numItems - 1];
                } else {
                    item = xFindItemByMediaPath(app.project.rootItem, filePath);
                }
            }
            if (!item) return xErr("Could not import file: " + filePath);

            var tracks = trackType === "audio" ? seq.audioTracks : seq.videoTracks;
            var chosenTrack = Math.max(0, Math.min(reqTrack, tracks.numTracks - 1));
            if (findFree) {
                var foundFree = -1;
                for (var ti = reqTrack; ti < tracks.numTracks; ti++) {
                    var tr = tracks[ti];
                    var busy = false;
                    for (var ci = 0; ci < tr.clips.numItems; ci++) {
                        var cl = tr.clips[ci];
                        if (xTicksToSec(cl.start) <= timeSec + 0.05 && xTicksToSec(cl.end) > timeSec) {
                            busy = true;
                            break;
                        }
                    }
                    if (!busy) { foundFree = ti; break; }
                }
                if (foundFree >= 0) chosenTrack = foundFree;
            }
            var tObj = xCreateTime(timeSec);
            tracks[chosenTrack].overwriteClip(item, tObj);
            return xOk({ trackType: trackType, trackIndex: chosenTrack, timeSec: timeSec, name: String(item.name) });
        } catch (e) {
            return xErr(e);
        }
    },

    // 21. Sequence markers & YouTube chapters helper
    manageMarkers: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var seq = app.project.activeSequence;
            var action = String(opt.action || "list");

            if (action === "add") {
                var t = typeof opt.timeSec === "number" ? opt.timeSec : xTicksToSec(seq.getPlayerPosition());
                var m = seq.markers.createMarker(t);
                m.name = String(opt.name || "Marker");
                if (opt.comments) m.comments = String(opt.comments);
                if (typeof opt.durationSec === "number" && opt.durationSec > 0) {
                    m.end = t + opt.durationSec;
                }
                if (typeof opt.colorIndex === "number" && m.setColorByIndex) {
                    try { m.setColorByIndex(opt.colorIndex); } catch (ec) {}
                }
                return xOk({ action: "add", guid: String(m.guid || ""), name: m.name, start: t });
            }

            if (action === "delete") {
                var delId = String(opt.guid || "");
                var cur = seq.markers.getFirstMarker();
                while (cur) {
                    if (String(cur.guid) === delId) {
                        seq.markers.deleteMarker(cur);
                        return xOk({ action: "delete", guid: delId });
                    }
                    cur = seq.markers.getNextMarker(cur);
                }
                return xErr("Marker not found: " + delId);
            }

            // Default: list + YouTube chapters string
            var list = [];
            var item = seq.markers.getFirstMarker();
            while (item) {
                list.push({
                    guid: String(item.guid || ""),
                    name: String(item.name || ""),
                    comments: String(item.comments || ""),
                    start: Math.round(xTicksToSec(item.start) * 1000) / 1000,
                    end: Math.round(xTicksToSec(item.end) * 1000) / 1000
                });
                item = seq.markers.getNextMarker(item);
            }
            list.sort(function (a, b) { return a.start - b.start; });
            var lines = [];
            for (var i = 0; i < list.length; i++) {
                var sec = Math.floor(list[i].start);
                var mm = Math.floor(sec / 60);
                var ss = sec % 60;
                lines.push(xPad2(mm) + ":" + xPad2(ss) + " " + (list[i].name || "Chapter"));
            }
            return xOk({ action: "list", markers: list, chaptersText: lines.join("\n") });
        } catch (e) {
            return xErr(e);
        }
    },

    // 22. Export sequence (Direct or Adobe Media Encoder)
    exportSequence: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var opt = xParseArg(arg);
            var seq = app.project.activeSequence;
            var outPath = String(opt.outPath || "");
            var eprPath = String(opt.eprPath || "");
            var scopeMode = String(opt.scopeMode || "sequence");
            var useAME = Boolean(opt.useAME);
            if (!outPath || !eprPath) return xErr("Missing outPath or eprPath");
            var wat = xGetNormalizedWorkAreaType(scopeMode);
            if (useAME && app.encoder) {
                app.encoder.encodeSequence(seq, outPath, eprPath, wat, 1);
                app.encoder.startBatch();
                return xOk({ mode: "media_encoder", outPath: outPath });
            }
            var res = seq.exportAsMediaDirect(outPath, eprPath, wat);
            return xOk({ mode: "direct", outPath: outPath, result: String(res) });
        } catch (e) {
            return xErr(e);
        }
    },

    // 23. Premiere live capability introspection & timeline health audit
    introspectPremiere: function () {
        try {
            var qeOk = false;
            var vEffCount = 0;
            var aEffCount = 0;
            try {
                var qp = xEnsureQE();
                if (qp) {
                    qeOk = true;
                    var vl = qp.getVideoEffectList();
                    var al = qp.getAudioEffectList();
                    if (vl && vl.length) vEffCount = vl.length;
                    if (al && al.length) aEffCount = al.length;
                }
            } catch (e0) {}

            var hasProj = Boolean(app.project);
            var seq = hasProj ? app.project.activeSequence : null;
            var issues = [];
            var caps = {
                qeDom: qeOk,
                createCaptionTrack: Boolean(seq && typeof seq.createCaptionTrack === "function"),
                exportAsMediaDirect: Boolean(seq && typeof seq.exportAsMediaDirect === "function"),
                mediaEncoder: Boolean(app.encoder && typeof app.encoder.encodeSequence === "function"),
                videoEffectsInstalled: vEffCount,
                audioEffectsInstalled: aEffCount
            };

            var gapsCount = 0;
            var mutedAudioTracks = 0;
            var disabledClips = 0;
            if (seq) {
                var prevEnd = 0;
                if (seq.videoTracks.numTracks > 0) {
                    var vt0 = seq.videoTracks[0];
                    for (var c = 0; c < vt0.clips.numItems; c++) {
                        var cl = vt0.clips[c];
                        var cs = xTicksToSec(cl.start);
                        var ce = xTicksToSec(cl.end);
                        if (c > 0 && cs - prevEnd > 0.1) gapsCount++;
                        if (cl.disabled) disabledClips++;
                        if (ce > prevEnd) prevEnd = ce;
                    }
                }
                for (var a = 0; a < seq.audioTracks.numTracks; a++) {
                    try {
                        if (seq.audioTracks[a].isMuted && seq.audioTracks[a].isMuted()) mutedAudioTracks++;
                    } catch (em) {}
                }
                if (gapsCount > 0) issues.push("Found " + gapsCount + " black gap(s) on V1.");
                if (mutedAudioTracks > 0) issues.push(mutedAudioTracks + " audio track(s) are muted.");
                if (disabledClips > 0) issues.push(disabledClips + " clip(s) on V1 are disabled.");
                var inPt = -1;
                var outPt = -1;
                try { inPt = xTicksToSec(seq.getInPointAsTime()); } catch (ei) {}
                try { outPt = xTicksToSec(seq.getOutPointAsTime()); } catch (eo) {}
                if (inPt > 0 && outPt > 0 && outPt < xTicksToSec(seq.end) - 1) {
                    issues.push("Active In/Out marks restrict export (" + Math.round(inPt) + "s-" + Math.round(outPt) + "s).");
                }
            } else {
                issues.push("No active sequence open.");
            }

            return xOk({
                appVersion: String(app.version || ""),
                capabilities: caps,
                hasProject: hasProj,
                sequenceName: seq ? String(seq.name) : "",
                videoTracks: seq ? seq.videoTracks.numTracks : 0,
                audioTracks: seq ? seq.audioTracks.numTracks : 0,
                gapsOnV1: gapsCount,
                mutedAudioTracks: mutedAudioTracks,
                disabledClipsOnV1: disabledClips,
                issues: issues
            });
        } catch (e) {
            return xErr(e);
        }
    },

    // 24. Smart Grid / PiP / Split-Screen / 9:16 Reframe layouts
    applySmartGrid: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var layout = String(spec.layout || "pip_tl");
            var sizePct = Number(spec.sizePercent) || 28;
            var marginPct = Number(spec.marginPercent) || 3;
            spec.trackType = "video";
            if (!spec.selectedOnly && spec.trackIndex === undefined) spec.selectedOnly = true;
            var targets = xCollectTargetClips(seq, spec);
            if (targets.length === 0) return xErr("Select clip(s) or specify trackIndex");

            var halfW = (sizePct / 100) / 2;
            var m = marginPct / 100;
            var applied = 0;
            for (var i = 0; i < targets.length; i++) {
                var cl = targets[i].clip;
                var motion = xFindComponent(cl, "motion", "ae.adbe motion");
                if (!motion) continue;
                var sp = xFindProperty(motion, ["Scale", "Escala"]);
                var pp = xFindProperty(motion, ["Position", "Posição", "Posicao"]);
                if (!sp || !pp) continue;

                var sc = 100;
                var pos = [0.5, 0.5];
                if (layout === "pip_tl") { sc = sizePct; pos = [m + halfW, m + halfW]; }
                else if (layout === "pip_tr") { sc = sizePct; pos = [1 - m - halfW, m + halfW]; }
                else if (layout === "pip_bl") { sc = sizePct; pos = [m + halfW, 1 - m - halfW]; }
                else if (layout === "pip_br") { sc = sizePct; pos = [1 - m - halfW, 1 - m - halfW]; }
                else if (layout === "split_lr") { sc = 50; pos = [i % 2 === 0 ? 0.25 : 0.75, 0.5]; }
                else if (layout === "split_tb") { sc = 50; pos = [0.5, i % 2 === 0 ? 0.25 : 0.75]; }
                else if (layout === "grid_2x2") {
                    sc = 50;
                    var q = i % 4;
                    pos = [q % 2 === 0 ? 0.25 : 0.75, q < 2 ? 0.25 : 0.75];
                } else if (layout === "vertical_9_16") {
                    sc = 178;
                    pos = [0.5, 0.5];
                } else if (layout === "reset") {
                    sc = 100;
                    pos = [0.5, 0.5];
                }

                try {
                    if (sp.isTimeVarying()) sp.setTimeVarying(false);
                    if (pp.isTimeVarying()) pp.setTimeVarying(false);
                    sp.setValue(sc, true);
                    pp.setValue(pos, true);
                    applied++;
                } catch (e1) {}
            }
            return xOk({ layout: layout, appliedCount: applied });
        } catch (e) {
            return xErr(e);
        }
    },

    // 25. Podcast Multicam switcher (enables only active speaker video track per segment)
    applyPodcastMulticam: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var segments = spec.segments || [];
            if (!(segments instanceof Array) || segments.length === 0) return xErr("No speaker segments provided");
            var fps = xGetSeqFps(seq);
            var qeProj = xEnsureQE();
            var qeSeq = qeProj ? qeProj.getActiveSequence() : null;
            if (!qeSeq) return xErr("QE DOM unavailable");

            var cutSet = {};
            var cuts = [];
            for (var s = 0; s < segments.length; s++) {
                var st = Math.round(Number(segments[s].start) * fps) / fps;
                var en = Math.round(Number(segments[s].end) * fps) / fps;
                if (!cutSet[st]) { cutSet[st] = true; cuts.push(st); }
                if (!cutSet[en]) { cutSet[en] = true; cuts.push(en); }
            }
            cuts.sort(function (a, b) { return b - a; });
            for (var c = 0; c < cuts.length; c++) {
                try { qeSeq.razor(xSecToTimecode(cuts[c], fps)); } catch (er) {}
            }

            var updated = 0;
            for (var k = 0; k < segments.length; k++) {
                var seg = segments[k];
                var activeT = Number(seg.activeTrack) || 0;
                for (var vt = 0; vt < seq.videoTracks.numTracks; vt++) {
                    var tr = seq.videoTracks[vt];
                    for (var ci = 0; ci < tr.clips.numItems; ci++) {
                        var cl = tr.clips[ci];
                        var mid = (xTicksToSec(cl.start) + xTicksToSec(cl.end)) / 2;
                        if (mid >= seg.start && mid <= seg.end) {
                            try {
                                cl.disabled = (vt !== activeT);
                                updated++;
                            } catch (ed) {}
                        }
                    }
                }
            }
            return xOk({ segments: segments.length, clipsUpdated: updated });
        } catch (e) {
            return xErr(e);
        }
    },

    // 26. Auto Ducking (keyframes music track volume under speech intervals)
    applyAutoDucking: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var musicTrack = typeof spec.musicTrack === "number" ? spec.musicTrack : 1;
            var normalDb = typeof spec.normalDb === "number" ? spec.normalDb : -14;
            var duckDb = typeof spec.duckDb === "number" ? spec.duckDb : -28;
            var rampSec = typeof spec.rampSec === "number" ? spec.rampSec : 0.25;
            var speech = spec.speechRanges || [];
            if (!(speech instanceof Array) || speech.length === 0) return xErr("No speechRanges provided");
            if (musicTrack < 0 || musicTrack >= seq.audioTracks.numTracks) return xErr("Invalid musicTrack");

            var normalLin = xDbToLinear(normalDb);
            var duckLin = xDbToLinear(duckDb);
            var tr = seq.audioTracks[musicTrack];
            var keyed = 0;
            for (var ci = 0; ci < tr.clips.numItems; ci++) {
                var cl = tr.clips[ci];
                var cs = xTicksToSec(cl.start);
                var ce = xTicksToSec(cl.end);
                var cin = xTicksToSec(cl.inPoint);
                var volComp = xFindComponent(cl, "volume", "volume");
                if (!volComp) continue;
                var lvl = xFindProperty(volComp, ["Level", "Nível", "Nivel"]);
                if (!lvl) continue;

                xSetPropKey(lvl, cin, normalLin, 0);
                for (var s = 0; s < speech.length; s++) {
                    var ss = Number(speech[s].start) || 0;
                    var se = Number(speech[s].end) || 0;
                    if (se <= cs || ss >= ce) continue;
                    var rs = Math.max(cs, ss);
                    var re = Math.min(ce, se);
                    xSetPropKey(lvl, cin + Math.max(0, rs - cs - rampSec), normalLin, 0);
                    xSetPropKey(lvl, cin + Math.max(0, rs - cs), duckLin, 0);
                    xSetPropKey(lvl, cin + Math.max(0, re - cs), duckLin, 0);
                    xSetPropKey(lvl, cin + Math.min(ce - cs, re - cs + rampSec), normalLin, 0);
                    keyed++;
                }
            }
            return xOk({ musicTrack: musicTrack, duckedRanges: keyed, normalDb: normalDb, duckDb: duckDb });
        } catch (e) {
            return xErr(e);
        }
    },

    // 27. Smart Profanity Bleep / Mute
    applyProfanityBleep: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var hits = spec.hits || [];
            if (!(hits instanceof Array) || hits.length === 0) return xOk({ appliedCount: 0, note: "No profanity hits" });
            var voiceTrack = typeof spec.voiceTrack === "number" ? spec.voiceTrack : 0;
            var mode = String(spec.mode || "bleep");
            var bleepWav = String(spec.bleepWavPath || "");

            // Mute voice track around each hit
            var tr = seq.audioTracks[voiceTrack];
            var mutedLin = xDbToLinear(-60);
            var normalLin = xDbToLinear(0);
            var applied = 0;
            if (tr) {
                for (var ci = 0; ci < tr.clips.numItems; ci++) {
                    var cl = tr.clips[ci];
                    var cs = xTicksToSec(cl.start);
                    var ce = xTicksToSec(cl.end);
                    var cin = xTicksToSec(cl.inPoint);
                    var vc = xFindComponent(cl, "volume", "volume");
                    if (!vc) continue;
                    var lp = xFindProperty(vc, ["Level", "Nível", "Nivel"]);
                    if (!lp) continue;
                    for (var h = 0; h < hits.length; h++) {
                        var hs = Number(hits[h].start) || 0;
                        var he = Number(hits[h].end) || 0;
                        if (he <= cs || hs >= ce) continue;
                        xSetPropKey(lp, cin + Math.max(0, hs - cs - 0.02), normalLin, 4);
                        xSetPropKey(lp, cin + Math.max(0, hs - cs), mutedLin, 4);
                        xSetPropKey(lp, cin + Math.max(0, he - cs), normalLin, 4);
                        applied++;
                    }
                }
            }

            var bleeped = 0;
            if (mode === "bleep" && bleepWav) {
                for (var b = 0; b < hits.length; b++) {
                    var r = JSON.parse(XHost.placeMediaAtTime({
                        filePath: bleepWav,
                        trackType: "audio",
                        trackIndex: Math.min(seq.audioTracks.numTracks - 1, 2),
                        timeSec: Number(hits[b].start) || 0,
                        findFreeTrack: true
                    }));
                    if (r.ok) bleeped++;
                }
            }
            return xOk({ mode: mode, mutedHits: applied, bleepedHits: bleeped });
        } catch (e) {
            return xErr(e);
        }
    },

    // 28. Smart Paste Attributes from first selected clip to other selected clips
    smartPasteAttributes: function () {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var seq = app.project.activeSequence;
            var targets = xCollectTargetClips(seq, { trackType: "video", selectedOnly: true });
            if (targets.length < 2) return xErr("Select at least 2 video clips (1 source + 1+ targets)");
            var src = targets[0].clip;
            var copied = 0;
            for (var c = 0; c < src.components.numItems; c++) {
                var sc = src.components[c];
                var sName = String(sc.displayName || "");
                var isIntrinsic = (sName.toLowerCase() === "motion" || sName.toLowerCase() === "opacity");
                var propList = [];
                for (var p = 0; p < sc.properties.numItems; p++) {
                    var sp = sc.properties[p];
                    try {
                        var v = sp.getValue();
                        if (typeof v !== "undefined" && v !== null) {
                            propList.push({ name: String(sp.displayName || ""), value: v });
                        }
                    } catch (ev) {}
                }
                for (var ti = 1; ti < targets.length; ti++) {
                    var dest = targets[ti];
                    var dComp = isIntrinsic
                        ? xFindComponent(dest.clip, sName.toLowerCase(), null)
                        : xApplyQeEffectIfMissing(seq, "video", dest.trackIndex, dest.clip, sName, sc.matchName || null);
                    if (!dComp) continue;
                    for (var dp = 0; dp < propList.length; dp++) {
                        var dProp = xFindProperty(dComp, [propList[dp].name]);
                        if (dProp) {
                            try { dProp.setValue(propList[dp].value, true); } catch (eSet) {}
                        }
                    }
                    copied++;
                }
            }
            return xOk({ sourceClip: String(src.name), targetCount: targets.length - 1, componentOps: copied });
        } catch (e) {
            return xErr(e);
        }
    },

    // 29. Auto-Organize project root items into clean numbered bins
    autoOrganizeBins: function () {
        try {
            if (!app.project) return xErr("No open project");
            var root = app.project.rootItem;
            var toMove = [];
            for (var i = 0; i < root.children.numItems; i++) {
                var item = root.children[i];
                if (!item || item.type === 2) continue;
                toMove.push(item);
            }
            var moved = 0;
            for (var m = 0; m < toMove.length; m++) {
                var it = toMove[m];
                var binName = "05 Graphics & Other";
                var nm = String(it.name || "").toLowerCase();
                var mp = "";
                try { mp = it.getMediaPath ? String(it.getMediaPath() || "").toLowerCase() : ""; } catch (ep) {}
                var ref = mp || nm;
                if (it.isSequence && it.isSequence()) binName = "04 Sequences";
                else if (/\.(mp4|mov|mkv|avi|mxf|webm)$/.test(ref)) binName = "01 Video";
                else if (/\.(mp3|wav|m4a|aac|flac|ogg)$/.test(ref)) binName = "02 Audio";
                else if (/\.(png|jpg|jpeg|webp|psd|svg)$/.test(ref)) binName = "03 Images";
                else if (/\.(srt|vtt|mogrt|prfpset)$/.test(ref)) binName = "05 Graphics & Other";
                try {
                    var targetBin = xFindOrCreateBin(root, binName);
                    it.moveBin(targetBin);
                    moved++;
                } catch (em) {}
            }
            return xOk({ movedItems: moved });
        } catch (e) {
            return xErr(e);
        }
    },

    // 30. Create Viral/Sub-sequence marker & In/Out helper
    createSubSequenceFromRange: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var startSec = Number(spec.startSec) || 0;
            var endSec = Number(spec.endSec) || startSec + 30;
            var title = String(spec.title || "Viral Clip");
            var seq = app.project.activeSequence;
            var cloned = xCloneSequenceToBackup(seq, title, "X-Virals");
            if (!cloned) return xErr("Could not clone viral sequence");
            try {
                cloned.setInPoint(startSec);
                cloned.setOutPoint(endSec);
            } catch (e1) {}
            return xOk({ sequenceId: String(cloned.sequenceID), name: title, startSec: startSec, endSec: endSec, bin: "X-Virals" });
        } catch (e) {
            return xErr(e);
        }
    },

    // 31. Add batch markers (Smart Beats / Auto Chapters / Smart Virals)
    addBatchMarkers: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var list = spec.markers || [];
            if (!(list instanceof Array) || list.length === 0) return xOk({ added: 0 });
            var seq = app.project.activeSequence;
            var added = 0;
            for (var i = 0; i < list.length; i++) {
                var item = list[i];
                var t = Number(item.time) || 0;
                var m = seq.markers.createMarker(t);
                m.name = String(item.name || "Beat");
                if (item.comments) m.comments = String(item.comments);
                if (typeof item.colorIndex === "number" && m.setColorByIndex) {
                    try { m.setColorByIndex(item.colorIndex); } catch (ec) {}
                }
                added++;
            }
            return xOk({ added: added });
        } catch (e) {
            return xErr(e);
        }
    },

    // 32. Place transparent PNG/MOV graphic on highest free video track
    placeImageOrGraphic: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var topTrack = Math.max(0, seq.videoTracks.numTracks - 1);
            var timeSec = typeof spec.timeSec === "number" ? spec.timeSec : xTicksToSec(seq.getPlayerPosition());
            return XHost.placeMediaAtTime({
                filePath: spec.filePath,
                trackType: "video",
                trackIndex: topTrack,
                timeSec: timeSec,
                findFreeTrack: true
            });
        } catch (e) {
            return xErr(e);
        }
    },

    // 33. Import MOGRT Motion Graphics Template onto timeline
    importMogrt: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var seq = app.project.activeSequence;
            var f = new File(String(spec.filePath || ""));
            if (!f.exists) return xErr("MOGRT file not found: " + spec.filePath);
            var timeSec = typeof spec.timeSec === "number" ? spec.timeSec : xTicksToSec(seq.getPlayerPosition());
            var vTrack = (typeof spec.videoTrackIndex === "number") ? spec.videoTrackIndex : 3;
            var aTrack = (typeof spec.audioTrackIndex === "number") ? spec.audioTrackIndex : 2;
            var tTicks = String(xCreateTime(timeSec).ticks);
            var mgtItem = seq.importMGT(f.fsName, tTicks, vTrack, aTrack);
            if (!mgtItem) return xErr("importMGT returned null");
            var updated = 0;
            if (spec.textOverrides && mgtItem.getMGTComponent) {
                var comp = mgtItem.getMGTComponent();
                if (comp && comp.properties) {
                    for (var pi = 0; pi < comp.properties.numItems; pi++) {
                        var prop = comp.properties[pi];
                        var pName = String(prop.displayName || "");
                        if (spec.textOverrides[pName] !== undefined) {
                            try {
                                prop.setValue(String(spec.textOverrides[pName]), true);
                                updated++;
                            } catch (eu) {}
                        }
                    }
                }
            }
            return xOk({ path: f.fsName, timeSec: timeSec, videoTrackIndex: vTrack, textUpdated: updated });
        } catch (e) {
            return xErr(e);
        }
    },

    // 34. Apply native Premiere Pro transition via QE DOM at clip edge
    applyTransition: function (arg) {
        try {
            if (!app.project || !app.project.activeSequence) return xErr("No active sequence");
            var spec = xParseArg(arg);
            var qeProj = xEnsureQE();
            if (!qeProj) return xErr("QE DOM unavailable");
            var qeSeq = qeProj.getActiveSequence();
            if (!qeSeq) return xErr("QE active sequence unavailable");
            var trackType = String(spec.trackType || "video");
            var trackIndex = (typeof spec.trackIndex === "number") ? spec.trackIndex : 0;
            var tName = String(spec.transitionName || (trackType === "audio" ? "Constant Power" : "Cross Dissolve"));
            var timeSec = Number(spec.timeSec) || 0;
            var edge = String(spec.edge || "in"); // "in" or "out"
            var durSec = Number(spec.durationSec) || 0.5;
            var trObj = trackType === "audio"
                ? qeProj.getAudioTransitionByName(tName)
                : qeProj.getVideoTransitionByName(tName);
            if (!trObj) return xErr("Transition not found: " + tName);
            var seq = app.project.activeSequence;
            var domTr = trackType === "audio" ? seq.audioTracks[trackIndex] : seq.videoTracks[trackIndex];
            if (!domTr) return xErr("Invalid trackIndex: " + trackIndex);
            var targetClip = null;
            for (var ci = 0; ci < domTr.clips.numItems; ci++) {
                var c = domTr.clips[ci];
                var cs = xTicksToSec(c.start);
                var ce = xTicksToSec(c.end);
                if ((edge === "in" && Math.abs(cs - timeSec) < 0.25) ||
                    (edge === "out" && Math.abs(ce - timeSec) < 0.25) ||
                    (timeSec >= cs && timeSec <= ce)) {
                    targetClip = c;
                    break;
                }
            }
            if (!targetClip) return xErr("No clip found near " + timeSec + "s on " + trackType + " " + trackIndex);
            var qeClip = xFindQeClip(qeSeq, trackType, trackIndex, targetClip);
            if (!qeClip) return xErr("Matching QE clip not found");
            var isStart = (edge === "in");
            var frames = Math.max(1, Math.round(durSec * xGetSeqFps(seq)));
            var ok = false;
            try {
                qeClip.addTransition(trObj, isStart, String(frames) + "f");
                ok = true;
            } catch (ea) {
                try {
                    qeClip.addTransition(trObj, isStart);
                    ok = true;
                } catch (eb) {}
            }
            return xOk({ applied: ok, transition: tName, trackType: trackType, trackIndex: trackIndex, edge: edge, timeSec: timeSec });
        } catch (e) {
            return xErr(e);
        }
    }
};
