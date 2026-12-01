/*jslint vars: true, plusplus: true, devel: true, nomen: true, regexp: true, indent: 4, maxerr: 50 */
/*global $, PropertyType*/

// Per-feature validation rules. Each rule is a small, side-effect-free
// function that inspects an AE object (layer, property, etc.) and pushes
// findings into bm_validationManager. Helpers in jsx/utils/* call these
// rules from the points where they iterate the corresponding AE objects
// during export. Putting all the rule logic here (rather than scattering
// it across the helpers) lets the unsupported-feature list live in one
// readable place.
//
// ============================================================================
// SUPPORTED RULE IDS
// ============================================================================
// Every finding carries a stable rule id so downstream consumers (the
// validator panel, validation.json, future suppression configs) can
// categorize without parsing message strings. The id values themselves
// live in bm_validationManager.ruleIds; the table below is the canonical
// list with what each rule flags and where it gets emitted.
//
//   ruleIds.MOTION_BLUR_COMP         'comp.motion_blur_unsupported'
//       Composition has motionBlur=true. Comp-level motion blur is not
//       supported. Emitted once per render from validateCompMotionBlur.
//
//   ruleIds.MOTION_BLUR_LAYER        'layer.motion_blur_unsupported'
//       Layer has motionBlur=true. Per-layer motion blur is not
//       supported. Emitted from validateLayerMotionBlur (per-layer).
//
//   ruleIds.SHAPE_PATH_OP            'shape.path_op_unsupported'
//       A shape-layer item performs a path operation that the runtime
//       can't handle (Trim Paths, Merge Paths, Twist, Repeater, Offset
//       Paths, Pucker & Bloat, Zig Zag, Round Corners). Match-name list
//       is unsupportedShapeOpMatchNames below. Emitted from
//       validateShapeItem (called recursively in
//       shapeHelper.iterateProperties).
//
//   ruleIds.IMAGE_STYLE              'layer.image_style_unsupported'
//       Any enabled layer style on any layer (Drop Shadow, Inner Glow,
//       Bevel & Emboss, Gradient Overlay, Satin, etc.) except the ones
//       listed in supportedStyleMatchNames below, which the engine
//       renders. Emitted from validateImageStyles (per-layer).
//
//   ruleIds.EFFECT_NOT_WHITELISTED   'effect.not_whitelisted'
//       Layer has an enabled effect whose matchName is NOT in
//       supportedEffectsByMatchName below. Emitted from
//       validateEffectElement (called per-effect in
//       effectsHelper.exportEffects).
//
//   ruleIds.TEXT_RANGE_MODE          'text.range_mode_unsupported'
//       Text animator range selector "Mode" is anything other than Add
//       (Subtract, Intersect, Min, Max, Difference). Emitted from
//       validateTextAnimator (called from textHelper.exportText).
//
//   ruleIds.EXPRESSION_PRESENT       'expression.unsupported'
//       Any property on the layer has an active, non-empty expression.
//       Emitted from validateExpressionsOnLayer, which walks the layer's
//       full property tree once (called from layerElement.renderLayer).
//       Text Expression Selectors are skipped - the engine evaluates
//       those in-chain.
//
//   ruleIds.PROTECTED_REGION         'layer.protected_region_unsupported'
//       Layer has any timeline marker with protectedRegion=true. Emitted
//       from validateProtectedRegions (per-layer in prepareLayer).
//
//   ruleIds.COLLAPSE_TRANSFORMATION  'layer.collapse_transformation_unsupported'
//       A composition (precomp) layer has Continuously Rasterize /
//       collapseTransformation enabled. Emitted from
//       validateCollapseTransformation (per-layer in prepareLayer).
//
//   ruleIds.VIDEO_FORMAT_NOT_MP4     'layer.video_format_unsupported'
//       A video layer's source file is not one of
//       supportedVideoExtensions (.mp4, .mov). Emitted from
//       validateVideoFormat (per-layer in prepareLayer).
//
//   ruleIds.IMAGE_FORMAT_PSD         'layer.image_format_psd_unsupported'
//       A still-image layer's source file is .psb, or a .psd imported as a
//       single layer ("Layer/file.psd") instead of Merged Layers. Emitted
//       from validateImageFormat (per-layer in prepareLayer).
//
//   ruleIds.SOURCE_FORMAT_AI         'layer.source_format_ai_unsupported'
//       Any layer's imported source file is .ai. Emitted from
//       validateSourceFormat (per-layer in prepareLayer).
//
//   ruleIds.MASK_MODE                'mask.mode_unsupported'
//       A mask uses Lighten, Darken, or Difference mode. Emitted from
//       validateMask (called per-mask in maskHelper.exportMasks).
//
//   ruleIds.MASK_EXPANSION           'mask.expansion_unsupported'
//       A mask has a non-zero Mask Expansion or any expansion keyframes.
//       Emitted from validateMask (per-mask in maskHelper.exportMasks).
//
//   ruleIds.BLEND_MODE               'layer.blend_mode_unsupported'
//       Layer blending mode is Darker Color, Divide, or Lighter Color.
//       Emitted from validateBlendMode (per-layer in prepareLayer).
//
//   ruleIds.NESTED_TRACK_MATTE       'layer.nested_track_matte_unsupported'
//       A track matte layer has a track matte of its own, which is not exported.
//       Emitted from validateNestedTrackMatte (per-layer in prepareLayer, hidden layers included).
//
// To change how a rule is reported (error vs warning vs info), edit the
// severityByRule table just below. To add a new rule: add an id in
// bm_validationManager.ruleIds, give it a default severity in
// severityByRule, write the validator function, wire it into the
// matching helper in jsx/utils/* (or jsx/elements/layerElement.jsx),
// and document it in the block above.
$.__bodymovin.bm_exportValidators = (function () {
    'use strict';

    var validation = $.__bodymovin.bm_validationManager;
    var ruleIds = validation.ruleIds;
    var severities = validation.severities;
    var layerTypes = $.__bodymovin.layerTypes;
    var layerStyleTypes = $.__bodymovin.layerStyleTypes;
    var getLayerStyleType = $.__bodymovin.getLayerStyleType;

    var ob = {};

    // ------------------------------------------------- severity configuration
    //
    // Edit this table to change how a given finding is reported. Allowed
    // values are 'error', 'warning', 'info' (see validationManager
    // severities). Rule ids come from bm_validationManager.ruleIds and
    // are stable across versions.
    //
    // Anything not listed here defaults to 'error'.
    var severityByRule = {};
    severityByRule[ruleIds.MOTION_BLUR_COMP]      = severities.ERROR;
    severityByRule[ruleIds.MOTION_BLUR_LAYER]    = severities.ERROR;
    severityByRule[ruleIds.SHAPE_PATH_OP]         = severities.ERROR;
    severityByRule[ruleIds.IMAGE_STYLE]           = severities.ERROR;
    severityByRule[ruleIds.EFFECT_NOT_WHITELISTED] = severities.ERROR;
    severityByRule[ruleIds.TEXT_RANGE_MODE]       = severities.ERROR;
    severityByRule[ruleIds.EXPRESSION_PRESENT]    = severities.WARNING;
    severityByRule[ruleIds.PROTECTED_REGION]      = severities.ERROR;
    severityByRule[ruleIds.COLLAPSE_TRANSFORMATION] = severities.ERROR;
    severityByRule[ruleIds.VIDEO_FORMAT_NOT_MP4]  = severities.ERROR;
    severityByRule[ruleIds.IMAGE_FORMAT_PSD]      = severities.ERROR;
    severityByRule[ruleIds.SOURCE_FORMAT_AI]      = severities.ERROR;
    severityByRule[ruleIds.MASK_MODE]             = severities.ERROR;
    severityByRule[ruleIds.MASK_EXPANSION]        = severities.ERROR;
    severityByRule[ruleIds.BLEND_MODE]            = severities.ERROR;
    severityByRule[ruleIds.NESTED_TRACK_MATTE]    = severities.WARNING;

    // Single sink the rules use instead of calling validation.error /
    // validation.warning directly. Looks the severity up from the table
    // above so changing a rule's severity is a one-line edit.
    function emit(ruleId, message, ctx) {
        var sev = severityByRule[ruleId] || severities.ERROR;
        validation.addFinding(sev, ruleId, message, ctx);
    }

    // ----------------------------------------------------------------- helpers

    function ctxFromLayer(layerInfo, extra) {
        var c = {
            layerName: layerInfo && layerInfo.name ? layerInfo.name : null,
            layerIndex: layerInfo && layerInfo.index !== undefined ? layerInfo.index : null,
            compName: null,
        };
        try {
            if (layerInfo && layerInfo.containingComp) {
                c.compName = layerInfo.containingComp.name;
            }
        } catch (e) {
            // containingComp can be unavailable on some pseudo layers
        }
        if (extra) {
            for (var k in extra) {
                if (extra.hasOwnProperty(k)) {
                    c[k] = extra[k];
                }
            }
        }
        return c;
    }

    // ----------------------------------------------------------- 1. Motion blur

    function validateLayerMotionBlur(layerInfo) {
        if (!layerInfo) {
            return;
        }
        if (layerInfo.motionBlur === true) {
            emit(
                ruleIds.MOTION_BLUR_LAYER,
                'Motion blur on a layer is not supported.',
                ctxFromLayer(layerInfo, { propertyPath: 'Layer/MotionBlur' })
            );
        }
    }

    function validateCompMotionBlur(comp) {
        if (!comp) {
            return;
        }
        if (comp.motionBlur === true) {
            emit(
                ruleIds.MOTION_BLUR_COMP,
                'Composition-level motion blur is not supported.',
                {
                    compName: comp.name,
                    propertyPath: 'Composition/MotionBlur',
                }
            );
        }
    }

    // ------------------------------- 3. Shape layer path-operation shape items

    // AE shape-layer items that perform path operations and aren't supported
    // by the runtime. Match names cover both the legacy "Filter" and newer
    // "Graphic" namespaces that AE uses for the same operations.
    var unsupportedShapeOpMatchNames = {
        'ADBE Vector Filter - Trim': 'Trim Paths',
        'ADBE Vector Graphic - Trim': 'Trim Paths',
        'ADBE Vector Filter - Merge': 'Merge Paths',
        'ADBE Vector Graphic - Merge': 'Merge Paths',
        'ADBE Vector Filter - Twist': 'Twist',
        'ADBE Vector Graphic - Twist': 'Twist',
        'ADBE Vector Filter - Repeater': 'Repeater',
        'ADBE Vector Filter - Offset': 'Offset Paths',
        'ADBE Vector Filter - PB': 'Pucker & Bloat',
        'ADBE Vector Filter - Zigzag': 'Zig Zag',
        'ADBE Vector Filter - RC': 'Round Corners',
    };

    function validateShapeItem(layerInfo, shapeProperty) {
        if (!shapeProperty) {
            return;
        }
        var matchName = shapeProperty.matchName;
        var displayName = unsupportedShapeOpMatchNames[matchName];
        if (!displayName) {
            return;
        }
        emit(
            ruleIds.SHAPE_PATH_OP,
            'Shape path operation "' + displayName + '" is not supported.',
            ctxFromLayer(layerInfo, {
                propertyPath: shapeProperty.name,
                detail: matchName,
            })
        );
    }

    // ------------------------------------------------------- 5. Image styles

    // The user requirement is "all image styles are not supported". In AE
    // the equivalent is the layer-styles group (Drop Shadow, Inner Glow,
    // Bevel & Emboss, ...). Any enabled style on any layer is flagged.
    function styleDisplayName(matchName) {
        switch (matchName) {
        case 'frameFX/enabled': return 'Stroke';
        case 'dropShadow/enabled': return 'Drop Shadow';
        case 'innerShadow/enabled': return 'Inner Shadow';
        case 'outerGlow/enabled': return 'Outer Glow';
        case 'innerGlow/enabled': return 'Inner Glow';
        case 'bevelEmboss/enabled': return 'Bevel and Emboss';
        case 'chromeFX/enabled': return 'Satin';
        case 'solidFill/enabled': return 'Color Overlay';
        case 'gradientFill/enabled': return 'Gradient Overlay';
        default: return matchName;
        }
    }

    var supportedStyleMatchNames = {
        'frameFX/enabled': 'Stroke',
        'solidFill/enabled': 'Color Overlay',
        'outerGlow/enabled': 'Outer Glow',
        'dropShadow/enabled': 'Drop Shadow',
    };

    function validateImageStyles(layerInfo) {
        if (!layerInfo) {
            return;
        }
        var styles;
        try {
            styles = layerInfo.property('Layer Styles');
        } catch (e) {
            return;
        }
        if (!styles || styles.numProperties <= 0) {
            return;
        }
        var i, len = styles.numProperties, styleEl;
        for (i = 0; i < len; i += 1) {
            styleEl = styles(i + 1);
            if (!styleEl || !styleEl.enabled) {
                continue;
            }
            // Skip the implicit "Blending Options" container.
            if (styleEl.matchName === 'ADBE Blend Options Group') {
                continue;
            }
            if (supportedStyleMatchNames.hasOwnProperty(styleEl.matchName)) {
                continue;
            }
            // Only flag styles that we recognise as user-applied effect styles.
            if (getLayerStyleType(styleEl.matchName) === '' && !unsupportedRawStyle(styleEl)) {
                continue;
            }
            emit(
                ruleIds.IMAGE_STYLE,
                'Layer style "' + styleDisplayName(styleEl.matchName) + '" is not supported.',
                ctxFromLayer(layerInfo, {
                    propertyPath: 'Layer Styles/' + styleEl.name,
                    detail: styleEl.matchName,
                })
            );
        }
    }

    function unsupportedRawStyle(styleEl) {
        // Defensive: catch styles whose matchName isn't in the resolver
        // table but which clearly aren't blending options.
        return styleEl
            && styleEl.matchName
            && styleEl.matchName !== 'ADBE Blend Options Group';
    }

    // --------------------------------------------------------- 6. Effects whitelist

    // Whitelist keyed by AE matchName. Display label is what the panel
    // shows in the "supported" row; the unsupported finding uses the
    // effect's runtime name from AE.
    var supportedEffectsByMatchName = {
        'ADBE Gaussian Blur 2': 'Gaussian Blur',
        'ADBE Gaussian Blur': 'Gaussian Blur',
        'ADBE Fill': 'Fill',
        'ADBE Drop Shadow': 'Drop Shadow',
        'ADBE Ramp': 'Gradient Ramp',
        'ADBE Optic Compensation': 'Optic Compensation',
        'ADBE Threshold': 'Threshold',
        'ADBE Threshold2': 'Threshold',
        'ADBE Box Blur2': 'Fast (Box) Blur',
        'ADBE Fast Blur': 'Fast (Box) Blur',
        'ADBE WaveWarp': 'Wave Warp',
        'ADBE HUE SATURATION': 'Hue/Saturation',
        'ADBE Color Balance (HLS)': 'Color Balance (HLS)',
        'ADBE 4ColorGradient': '4-Color Gradient',
        'ADBE Tint': 'Tint',
        'CC Light Sweep': 'CC Light Sweep',
        'ADBE Simple Choker': 'Simple Choker',
        'ADBE Glo2': 'Glow',
        'ADBE Venetian Blinds': 'Venetian Blinds',
        'ADBE Linear Wipe': 'Linear Wipe',
        'ADBE Corner Pin': 'Corner Pin',
        'CC Power Pin': 'CC Power Pin',
        'CC Cylinder': 'CC Cylinder',
        'ADBE Mirror': 'Mirror',
        'ADBE Geometry2': 'Transform',
        'CC Radial Blur': 'CC Radial Blur',
        'CC Light Rays': 'CC Light Rays',
    };

    function isEffectSupported(matchName) {
        return supportedEffectsByMatchName.hasOwnProperty(matchName);
    }

    function validateEffectElement(layerInfo, effectElement) {
        if (!effectElement) {
            return;
        }
        // Annotations are bodymovin-internal and were filtered upstream
        // before this validator runs - we don't flag them here.
        if (isEffectSupported(effectElement.matchName)) {
            return;
        }
        emit(
            ruleIds.EFFECT_NOT_WHITELISTED,
            'Effect "' + effectElement.name + '" is not in the supported effect list.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Effects/' + effectElement.name,
                detail: effectElement.matchName,
            })
        );
    }

    // ------------------------------------------- 7. Text range animator modes

    // AE's "Selector Mode" property values. 1 = Add (the supported one),
    // every other value is one of the unsupported modes the user listed.
    var unsupportedRangeModeNames = {
        2: 'Subtract',
        3: 'Intersect',
        4: 'Min',
        5: 'Max',
        6: 'Difference',
    };

    function validateTextRangeSelector(layerInfo, animatorProperty, selectorProperty) {
        if (!selectorProperty) {
            return;
        }
        var modeProp;
        try {
            modeProp = selectorProperty.property('ADBE Text Selector Mode');
        } catch (e) {
            return;
        }
        if (!modeProp) {
            return;
        }
        var modeValue = modeProp.value;
        var modeName = unsupportedRangeModeNames[modeValue];
        if (!modeName) {
            return;
        }
        var animatorName = animatorProperty && animatorProperty.name ? animatorProperty.name : 'Animator';
        emit(
            ruleIds.TEXT_RANGE_MODE,
            'Text range selector mode "' + modeName + '" is not supported.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Text/Animators/' + animatorName + '/' + selectorProperty.name + '/Mode',
                detail: modeName,
            })
        );
    }

    function validateTextAnimator(layerInfo, animatorProperty) {
        if (!animatorProperty) {
            return;
        }
        var selectorsGroup;
        try {
            selectorsGroup = animatorProperty.property('ADBE Text Selectors');
        } catch (e) {
            return;
        }
        if (!selectorsGroup) {
            return;
        }
        var i, len = selectorsGroup.numProperties, selector;
        for (i = 0; i < len; i += 1) {
            selector = selectorsGroup.property(i + 1);
            if (!selector) {
                continue;
            }
            if (selector.matchName === 'ADBE Text Selector') {
                validateTextRangeSelector(layerInfo, animatorProperty, selector);
            }
        }
    }

    // ----------------------------------------------------- 8. Expressions

    function validateExpressionOnProperty(layerInfo, prop, propertyPath) {
        if (!prop) {
            return;
        }
        var enabled = false;
        try {
            enabled = prop.expressionEnabled === true && prop.expression && prop.expression.length > 0;
        } catch (e) {
            return;
        }
        if (!enabled) {
            return;
        }
        emit(
            ruleIds.EXPRESSION_PRESENT,
            'Expression on "' + (propertyPath || prop.name) + '" is not supported and will be ignored.',
            ctxFromLayer(layerInfo, {
                propertyPath: propertyPath || prop.name,
                detail: prop.expression,
            })
        );
    }

    var expressionSupportedGroupMatchNames = {
        'ADBE Text Expressible Selector': true,
        'ADBE Transform Group': true,
    };

    // Walk a property tree looking for any property that has an active
    // expression. Used by layerElement once per layer.
    function validateExpressionsOnLayer(layerInfo, propertyGroup, basePath) {
        if (!layerInfo || !propertyGroup) {
            return;
        }
        var len;
        try {
            len = propertyGroup.numProperties;
        } catch (e) {
            return;
        }
        if (!len) {
            return;
        }
        var i, child, childPath;
        for (i = 0; i < len; i += 1) {
            try {
                child = propertyGroup.property(i + 1);
            } catch (e) {
                continue;
            }
            if (!child) {
                continue;
            }
            if (expressionSupportedGroupMatchNames.hasOwnProperty(child.matchName)
                || supportedStyleMatchNames.hasOwnProperty(child.matchName)) {
                continue;
            }
            childPath = basePath ? basePath + '/' + child.name : child.name;
            if (child.propertyType === PropertyType.PROPERTY) {
                if (child.canSetExpression) {
                    validateExpressionOnProperty(layerInfo, child, childPath);
                }
            } else {
                // INDEXED_GROUP / NAMED_GROUP - recurse.
                validateExpressionsOnLayer(layerInfo, child, childPath);
            }
        }
    }

    // --------------------------------------------------- 9. Protected regions

    function validateProtectedRegions(layerInfo) {
        if (!layerInfo) {
            return;
        }
        var markerProp;
        try {
            markerProp = layerInfo.marker || layerInfo.property('Marker');
        } catch (e) {
            return;
        }
        if (!markerProp || !markerProp.numKeys || markerProp.numKeys < 1) {
            return;
        }
        var i, len = markerProp.numKeys, marker;
        for (i = 0; i < len; i += 1) {
            try {
                marker = markerProp.keyValue(i + 1);
            } catch (e) {
                continue;
            }
            if (marker && marker.protectedRegion === true) {
                emit(
                    ruleIds.PROTECTED_REGION,
                    'Protected region markers are not supported.',
                    ctxFromLayer(layerInfo, {
                        propertyPath: 'Markers/' + (i + 1),
                        detail: marker.comment || 'protected region',
                    })
                );
                // One finding per layer is enough - downstream still
                // dedups, but this also keeps the finding list short
                // when a layer has many protected markers.
                return;
            }
        }
    }

    // ------------------------------------- 10. Continuously rasterize precomp

    function validateCollapseTransformation(layerInfo, layerType) {
        if (!layerInfo) {
            return;
        }
        // Only flag for composition (precomp) layers - the same toggle
        // means "Continuously Rasterize" only in that context. On vector
        // / shape layers it has a different meaning that bodymovin
        // already handles.
        if (layerType !== layerTypes.precomp) {
            return;
        }
        if (layerInfo.collapseTransformation === true) {
            emit(
                ruleIds.COLLAPSE_TRANSFORMATION,
                'Continuously Rasterize / collapse transformations is not supported on composition layers.',
                ctxFromLayer(layerInfo, { propertyPath: 'Layer/CollapseTransformation' })
            );
        }
    }

    // ------------------------------------------- 11/12/13. Source file format

    function getLayerSourceFile(layerInfo) {
        try {
            if (layerInfo && layerInfo.source && layerInfo.source.mainSource
                && layerInfo.source.mainSource.file) {
                return layerInfo.source.mainSource.file;
            }
            if (layerInfo && layerInfo.source && layerInfo.source.file) {
                return layerInfo.source.file;
            }
        } catch (e) {
            return null;
        }
        return null;
    }

    function getLowerExtension(file) {
        if (!file) {
            return '';
        }
        var name = file.name || file.fsName || '';
        var dot = name.lastIndexOf('.');
        if (dot === -1) {
            return '';
        }
        return name.substring(dot + 1).toLowerCase();
    }

    // Video layers must be .mp4. AE exposes video-bearing layers as
    // type "video" via getLayerType (frameDuration < 1, hasVideo, not a
    // still / image sequence / placeholder).
    var supportedVideoExtensions = {
        'mp4': true,
        'mov': true,
    };

    function validateVideoFormat(layerInfo, layerType) {
        if (!layerInfo || layerType !== layerTypes.video) {
            return;
        }
        var ext = getLowerExtension(getLayerSourceFile(layerInfo));
        if (!ext || supportedVideoExtensions.hasOwnProperty(ext)) {
            return;
        }
        emit(
            ruleIds.VIDEO_FORMAT_NOT_MP4,
            'Video layer format ".' + ext + '" is not supported. Only .mp4 and .mov are supported.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Source',
                detail: ext,
            })
        );
    }

    function isSingleLayerPsdImport(layerInfo, file) {
        try {
            var itemName = layerInfo.source.name || '';
            var fileName = File.decode(file.name || '');
            var suffix = '/' + fileName;
            return itemName.length > suffix.length
                && itemName.substr(itemName.length - suffix.length) === suffix;
        } catch (e) {
            return false;
        }
    }

    function validateImageFormat(layerInfo, layerType) {
        if (!layerInfo || layerType !== layerTypes.still) {
            return;
        }
        var file = getLayerSourceFile(layerInfo);
        var ext = getLowerExtension(file);
        if (ext !== 'psd' && ext !== 'psb') {
            return;
        }
        if (ext === 'psd' && !isSingleLayerPsdImport(layerInfo, file)) {
            return;
        }
        emit(
            ruleIds.IMAGE_FORMAT_PSD,
            ext === 'psb'
                ? 'Adobe PSB (Large Document Format) image sources are not supported.'
                : 'PSD footage "' + layerInfo.source.name + '" is imported as a single layer. Only PSD footage imported as Merged Layers is supported.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Source',
                detail: ext,
            })
        );
    }

    function validateSourceFormat(layerInfo) {
        // Catches any layer whose imported source is .ai - shape layers
        // created from AI artwork, AVLayers placed directly from .ai
        // imports, etc.
        if (!layerInfo) {
            return;
        }
        var ext = getLowerExtension(getLayerSourceFile(layerInfo));
        if (ext !== 'ai') {
            return;
        }
        emit(
            ruleIds.SOURCE_FORMAT_AI,
            'Adobe Illustrator (.ai) source files are not supported.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Source',
                detail: ext,
            })
        );
    }

    // ----------------------------------------------- 14/15. Mask mode + expansion

    // AE's MaskMode enum values for the modes the user listed as
    // unsupported. Keys are numeric so we can compare against the raw
    // .maskMode value without depending on the global being defined at
    // capture time.
    var unsupportedMaskModeNames = {};
    try {
        if (typeof MaskMode !== 'undefined') {
            unsupportedMaskModeNames[MaskMode.LIGHTEN] = 'Lighten';
            unsupportedMaskModeNames[MaskMode.DARKEN] = 'Darken';
            // Difference IS supported by the engine (GL4X via glTextureBarrier);
            // exported as mask mode "f" and composited as acc' = |acc - src|.
        }
    } catch (e) {
        // MaskMode unavailable in some host contexts - leave map empty
        // and the validator becomes a no-op.
    }

    function validateMask(layerInfo, maskElement, maskIndex) {
        if (!maskElement) {
            return;
        }
        var modeName = unsupportedMaskModeNames[maskElement.maskMode];
        if (modeName) {
            emit(
                ruleIds.MASK_MODE,
                'Mask mode "' + modeName + '" is not supported.',
                ctxFromLayer(layerInfo, {
                    propertyPath: 'Masks/' + (maskElement.name || ('Mask ' + maskIndex)) + '/Mode',
                    detail: modeName,
                })
            );
        }
        var expansionProp = null;
        try {
            expansionProp = maskElement.property('Mask Expansion');
        } catch (e) {
            expansionProp = null;
        }
        if (expansionProp) {
            var hasNonZero = false;
            try {
                hasNonZero = expansionProp.value !== 0;
            } catch (e) {
                hasNonZero = false;
            }
            var hasKeyframes = false;
            try {
                hasKeyframes = expansionProp.numKeys > 0;
            } catch (e) {
                hasKeyframes = false;
            }
            if (hasNonZero || hasKeyframes) {
                emit(
                    ruleIds.MASK_EXPANSION,
                    'Mask expansion is not supported.',
                    ctxFromLayer(layerInfo, {
                        propertyPath: 'Masks/' + (maskElement.name || ('Mask ' + maskIndex)) + '/Mask Expansion',
                        detail: hasKeyframes ? 'animated' : 'value=' + expansionProp.value,
                    })
                );
            }
        }
    }

    // ---------------------------------------------- 16. Layer blend mode

    var unsupportedBlendModeNames = {};
    try {
        if (typeof BlendingMode !== 'undefined') {
            unsupportedBlendModeNames[BlendingMode.DARKER_COLOR] = 'Darker Color';
            unsupportedBlendModeNames[BlendingMode.DIVIDE] = 'Divide';
            unsupportedBlendModeNames[BlendingMode.LIGHTER_COLOR] = 'Lighter Color';
            unsupportedBlendModeNames[BlendingMode.STENCIL_ALPHA] = 'Stencil Alpha';
            unsupportedBlendModeNames[BlendingMode.STENCIL_LUMA] = 'Stencil Luma';
            unsupportedBlendModeNames[BlendingMode.SILHOUETE_ALPHA] = 'Silhouette Alpha';
            unsupportedBlendModeNames[BlendingMode.SILHOUETTE_LUMA] = 'Silhouette Luma';
        }
    } catch (e) {
        // BlendingMode unavailable - validator becomes a no-op.
    }

    function validateBlendMode(layerInfo) {
        if (!layerInfo) {
            return;
        }
        var name = unsupportedBlendModeNames[layerInfo.blendingMode];
        if (!name) {
            return;
        }
        emit(
            ruleIds.BLEND_MODE,
            'Layer blend mode "' + name + '" is not supported.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Layer/BlendingMode',
                detail: name,
            })
        );
    }

    function validateNestedTrackMatte(layerInfo) {
        if (!layerInfo || layerInfo.isTrackMatte !== true || layerInfo.hasTrackMatte !== true) {
            return;
        }
        emit(
            ruleIds.NESTED_TRACK_MATTE,
            'This layer is a track matte and has its own track matte. Only its use as a matte is exported, so its own matte does not apply.',
            ctxFromLayer(layerInfo, {
                propertyPath: 'Layer/TrackMatte',
            })
        );
    }

    // ------------------------------------------------------ public surface

    ob.validateLayerMotionBlur = validateLayerMotionBlur;
    ob.validateCompMotionBlur = validateCompMotionBlur;
    ob.validateShapeItem = validateShapeItem;
    ob.validateImageStyles = validateImageStyles;
    ob.validateEffectElement = validateEffectElement;
    ob.validateTextAnimator = validateTextAnimator;
    ob.validateExpressionsOnLayer = validateExpressionsOnLayer;
    ob.validateProtectedRegions = validateProtectedRegions;
    ob.validateCollapseTransformation = validateCollapseTransformation;
    ob.validateVideoFormat = validateVideoFormat;
    ob.validateImageFormat = validateImageFormat;
    ob.validateSourceFormat = validateSourceFormat;
    ob.validateMask = validateMask;
    ob.validateBlendMode = validateBlendMode;
    ob.validateNestedTrackMatte = validateNestedTrackMatte;

    // Exposed so tests / other helpers can introspect the whitelist.
    ob.supportedEffectsByMatchName = supportedEffectsByMatchName;
    ob.unsupportedShapeOpMatchNames = unsupportedShapeOpMatchNames;
    ob.unsupportedRangeModeNames = unsupportedRangeModeNames;
    ob.unsupportedMaskModeNames = unsupportedMaskModeNames;
    ob.unsupportedBlendModeNames = unsupportedBlendModeNames;

    return ob;
}());
