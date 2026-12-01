/*jslint vars: true, plusplus: true, devel: true, nomen: true, regexp: true, indent: 4, maxerr: 50 */
/*global $*/

// Generic, append-only validation collector that lives for the duration
// of a single render. Every rule module pushes findings here through
// addFinding(). At the end of the render, renderManager serializes the
// state, persists it next to report.json, and dispatches an event.
//
// Findings are intentionally flat: each one carries enough context to be
// rendered as a row in the UI without joining back to other data.
$.__bodymovin.bm_validationManager = (function () {
    'use strict';

    var ob = {};

    // Severity levels. The UI may render warnings differently from
    // hard-fail errors, but for the current rule set everything is an
    // "unsupported feature" finding, which we treat as severity = error.
    var severities = {
        ERROR: 'error',
        WARNING: 'warning',
        INFO: 'info',
    };

    // Stable rule identifiers. Keep these stable across versions so
    // downstream consumers can suppress / categorize. New rules should
    // pick a new id rather than reusing one.
    var ruleIds = {
        MOTION_BLUR_COMP: 'comp.motion_blur_unsupported',
        MOTION_BLUR_LAYER: 'layer.motion_blur_unsupported',
        SHAPE_PATH_OP: 'shape.path_op_unsupported',
        IMAGE_STYLE: 'layer.image_style_unsupported',
        EFFECT_NOT_WHITELISTED: 'effect.not_whitelisted',
        TEXT_RANGE_MODE: 'text.range_mode_unsupported',
        EXPRESSION_PRESENT: 'expression.unsupported',
        PROTECTED_REGION: 'layer.protected_region_unsupported',
        COLLAPSE_TRANSFORMATION: 'layer.collapse_transformation_unsupported',
        VIDEO_FORMAT_NOT_MP4: 'layer.video_format_unsupported',
        IMAGE_FORMAT_PSD: 'layer.image_format_psd_unsupported',
        SOURCE_FORMAT_AI: 'layer.source_format_ai_unsupported',
        MASK_MODE: 'mask.mode_unsupported',
        MASK_EXPANSION: 'mask.expansion_unsupported',
        BLEND_MODE: 'layer.blend_mode_unsupported',
        NESTED_TRACK_MATTE: 'layer.nested_track_matte_unsupported',
        MATERIAL_UNSAVED: 'model.material_project_unsaved',
        MATERIAL_ASSIGNMENT: 'model.material_assignment_mismatch',
    };

    var state = null;
    // Set used for cheap dedup so we don't flood the panel with identical
    // rows when the same property is read multiple times by different
    // helpers in the export pipeline.
    var seen = null;

    function freshState(animationName, animationId) {
        return {
            animationName: animationName || '',
            animationId: animationId || '',
            startedAt: new Date().getTime(),
            finishedAt: null,
            findings: [],
            counts: {
                error: 0,
                warning: 0,
                info: 0,
            },
        };
    }

    function start(animationName, animationId) {
        state = freshState(animationName, animationId);
        seen = {};
    }

    function isActive() {
        return state !== null;
    }

    function buildKey(severity, ruleId, ctx) {
        // Dedup key: same rule + same layer + same property path = one row.
        return [
            severity,
            ruleId,
            ctx && ctx.compName ? ctx.compName : '',
            ctx && ctx.layerName ? ctx.layerName : '',
            ctx && ctx.layerIndex !== undefined ? ctx.layerIndex : '',
            ctx && ctx.propertyPath ? ctx.propertyPath : '',
            ctx && ctx.detail ? ctx.detail : '',
        ].join('|');
    }

    function addFinding(severity, ruleId, message, ctx) {
        if (!isActive()) {
            return;
        }
        ctx = ctx || {};
        var key = buildKey(severity, ruleId, ctx);
        if (seen[key]) {
            return;
        }
        seen[key] = true;
        var finding = {
            severity: severity,
            ruleId: ruleId,
            message: message,
            compName: ctx.compName || null,
            layerName: ctx.layerName || null,
            layerIndex: ctx.layerIndex !== undefined ? ctx.layerIndex : null,
            propertyPath: ctx.propertyPath || null,
            detail: ctx.detail || null,
        };
        state.findings.push(finding);
        if (state.counts[severity] !== undefined) {
            state.counts[severity] += 1;
        }
    }

    // Convenience wrappers - rules only need to pick a ruleId + message.
    function error(ruleId, message, ctx) {
        addFinding(severities.ERROR, ruleId, message, ctx);
    }

    function warning(ruleId, message, ctx) {
        addFinding(severities.WARNING, ruleId, message, ctx);
    }

    function info(ruleId, message, ctx) {
        addFinding(severities.INFO, ruleId, message, ctx);
    }

    function finish() {
        if (!isActive()) {
            return null;
        }
        state.finishedAt = new Date().getTime();
        return getSummary();
    }

    function getSummary() {
        if (!isActive()) {
            return null;
        }
        return {
            animationName: state.animationName,
            animationId: state.animationId,
            startedAt: state.startedAt,
            finishedAt: state.finishedAt,
            counts: {
                error: state.counts.error,
                warning: state.counts.warning,
                info: state.counts.info,
                total: state.findings.length,
            },
            passed: state.counts.error === 0,
            findings: state.findings.slice(0),
        };
    }

    function reset() {
        state = null;
        seen = null;
    }

    // Renders the summary as an HTML-light blob suitable for the existing
    // bm:alert handler in the bundled UI. The handler splits on <br /> and
    // shows each segment as a line, so we keep markup to a minimum.
    // maxLines caps how much we send to avoid swamping the popup; the full
    // detail still lives in validation.json / validation.html on disk.
    function formatAlertMessage(summary, maxLines) {
        if (!summary) {
            return '';
        }
        var cap = maxLines || 25;
        var lines = [];
        var counts = summary.counts || { error: 0, warning: 0, info: 0, total: 0 };
        var headline;
        if (summary.passed && counts.total === 0) {
            headline = 'Validation passed: no unsupported features detected.';
        } else if (summary.passed) {
            headline = 'Validation passed (' + counts.warning + ' warning(s), ' + counts.info + ' info).';
        } else {
            headline = 'Validation failed: ' + counts.error + ' error(s), '
                + counts.warning + ' warning(s).';
        }
        lines.push('<b>' + headline + '</b>');
        if (summary.findings && summary.findings.length) {
            var i, len = summary.findings.length, f, label;
            var shown = Math.min(len, cap);
            for (i = 0; i < shown; i += 1) {
                f = summary.findings[i];
                label = '[' + (f.severity || '?').toUpperCase() + '] ';
                if (f.layerName) {
                    label += f.layerName + ' - ';
                }
                label += f.message;
                lines.push(label);
            }
            if (len > shown) {
                lines.push('(' + (len - shown) + ' more - see validation.html)');
            }
        }
        return lines.join('<br />');
    }

    ob.severities = severities;
    ob.ruleIds = ruleIds;
    ob.start = start;
    ob.isActive = isActive;
    ob.addFinding = addFinding;
    ob.error = error;
    ob.warning = warning;
    ob.info = info;
    ob.finish = finish;
    ob.getSummary = getSummary;
    ob.formatAlertMessage = formatAlertMessage;
    ob.reset = reset;

    return ob;
}());
