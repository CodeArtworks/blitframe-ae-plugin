/*jslint vars: true, plusplus: true, devel: true, nomen: true, regexp: true, indent: 4, maxerr: 50 */
/*global $, app, ThreeDModelLayer*/

$.__bodymovin.bm_materialAssignmentHelper = (function () {
    'use strict';

    var ob = {};
    var state = null;
    var modelComps = {};
    var noOverride = 4294967295;
    var layerOverrideKind = 2;
    var atomProperties = [
        ['pm', 'ADBE3D Material Projection'],
        ['ut', 'ADBE3D Uniform Tiling'],
        ['ro', 'ADBE3D Mat Rand Offset'],
        ['rs', 'ADBE3D Mat Rand Offset Seed'],
        ['of', 'ADBE3D Material Texturre Offset'],
        ['r', 'ADBE3D Material Rotation'],
        ['s', 'ADBE3D Material Scale'],
        ['o', 'ADBE3D Opacity'],
        ['rg', 'ADBE3D Roughness'],
        ['mc', 'ADBE3D Metallic'],
        ['ec', 'ADBE3D Emission'],
        ['ei', 'ADBE3D Emission Intensity'],
        ['ar', 'ADBE3D Ambient']
    ];
    var engineSettings = ['ADBE3D Opacity', 'ADBE3D Roughness', 'ADBE3D Metallic', 'ADBE3D Emission', 'ADBE3D Emission Intensity'];

    function load() {
        state = {overrides: {}, materialLayers: {}, readable: false, unsaved: false};
        if (typeof ThreeDModelLayer === 'undefined') {
            return;
        }
        var projectFile = app.project.file;
        if (!projectFile || !projectFile.exists) {
            return;
        }
        state.unsaved = app.project.dirty === true;
        projectFile.encoding = 'BINARY';
        if (!projectFile.open('r')) {
            return;
        }
        var data = projectFile.read();
        projectFile.close();
        if (data.substr(0, 4) !== 'RIFX') {
            return;
        }
        if (data.indexOf('mtov') < 0) {
            state.readable = true;
            return;
        }
        var stack = [{pos: 12, end: data.length, owner: -1}];
        var pending = null;
        while (stack.length > 0) {
            var frame = stack[stack.length - 1];
            if (frame.pos + 8 > frame.end) {
                stack.pop();
                continue;
            }
            var tag = data.substr(frame.pos, 4);
            var len = data.charCodeAt(frame.pos + 4) * 16777216 + data.charCodeAt(frame.pos + 5) * 65536
                + data.charCodeAt(frame.pos + 6) * 256 + data.charCodeAt(frame.pos + 7);
            var body = frame.pos + 8;
            if (body + len > frame.end) {
                stack.pop();
                continue;
            }
            frame.pos = body + len + (len % 2);
            var expectsName = pending;
            pending = null;
            if (tag === 'LIST') {
                if (len >= 4 && data.substr(body, 4) !== 'btdk') {
                    stack.push({pos: body + 4, end: body + len, owner: frame.owner});
                }
            } else if (tag === 'ldta' && len >= 4) {
                frame.owner = data.charCodeAt(body) * 16777216 + data.charCodeAt(body + 1) * 65536
                    + data.charCodeAt(body + 2) * 256 + data.charCodeAt(body + 3);
            } else if (tag === 'mtov' && len >= 8) {
                var kind = data.charCodeAt(body + 4) + data.charCodeAt(body + 5) * 256
                    + data.charCodeAt(body + 6) * 65536 + data.charCodeAt(body + 7) * 16777216;
                if (kind >= 2147483648) {
                    kind -= 4294967296;
                }
                pending = {
                    ref: data.charCodeAt(body) + data.charCodeAt(body + 1) * 256
                        + data.charCodeAt(body + 2) * 65536 + data.charCodeAt(body + 3) * 16777216,
                    kind: kind,
                    nm: null
                };
                if (!state.overrides[frame.owner]) {
                    state.overrides[frame.owner] = [];
                }
                state.overrides[frame.owner].push(pending);
                if (pending.kind === layerOverrideKind && pending.ref !== noOverride) {
                    state.materialLayers[pending.ref] = true;
                }
            } else if (tag === 'Utf8' && expectsName) {
                expectsName.nm = data.substr(body, len);
                try {
                    expectsName.nm = decodeURIComponent(escape(expectsName.nm));
                } catch (decodeError) {
                }
            }
        }
        state.readable = true;
    }

    // A material's layer sits in its model's composition, so the project file is read only for a composition that has a 3D model.
    function hasModelLayer(comp) {
        if (modelComps[comp.id] === undefined) {
            var found = false;
            for (var i = 1; i <= comp.numLayers && !found; i += 1) {
                found = comp.layer(i) instanceof ThreeDModelLayer;
            }
            modelComps[comp.id] = found;
        }
        return modelComps[comp.id];
    }

    function isMaterialLayer(layerInfo) {
        if (typeof ThreeDModelLayer === 'undefined' || !hasModelLayer(layerInfo.containingComp)) {
            return false;
        }
        if (state === null) {
            load();
        }
        return state.materialLayers[layerInfo.id] === true;
    }

    // After Effects has these settings from 2027 on, and the engine reads every one of them, so earlier versions export no materials.
    function hasEngineSettings(parade) {
        for (var i = 1; i <= parade.numProperties; i += 1) {
            for (var j = 0; j < engineSettings.length; j += 1) {
                if (!parade.property(i).property(engineSettings[j])) {
                    return false;
                }
            }
        }
        return true;
    }

    function exportMaterials(layerInfo, layerData, frameRate) {
        var parade = layerInfo.property('ADBE3D Material Parade');
        if (!parade || parade.numProperties === 0 || !hasEngineSettings(parade)) {
            return;
        }
        if (state === null) {
            load();
        }
        var keyframeHelper = $.__bodymovin.bm_keyframeHelper;
        var validation = $.__bodymovin.bm_validationManager;
        var ruleIds = validation.ruleIds;
        var ctx = {compName: layerInfo.containingComp.name, layerName: layerInfo.name, layerIndex: layerInfo.index};
        if (!state.readable) {
            validation.warning(ruleIds.MATERIAL_UNSAVED, 'Material assignments are read from the saved project file. Save the project to export them.', {});
        } else if (state.unsaved) {
            validation.warning(ruleIds.MATERIAL_UNSAVED, 'The project has unsaved changes. Material assignments are read from the saved project file; save the project and export again if they changed.', {});
        }
        var overrides = state.overrides[layerInfo.id] || [];
        var matched = overrides.length === parade.numProperties;
        if (state.readable && !matched) {
            validation.warning(ruleIds.MATERIAL_ASSIGNMENT, 'Materials in the saved project file do not match this layer. Save the project and export again.', ctx);
        }
        layerData.mats = [];
        var i, j;
        for (i = 1; i <= parade.numProperties; i += 1) {
            var atom = parade.property(i);
            var material = {nm: atom.name};
            for (j = 0; j < atomProperties.length; j += 1) {
                var prop = atom.property(atomProperties[j][1]);
                if (prop) {
                    material[atomProperties[j][0]] = keyframeHelper.exportKeyframes(prop, frameRate, layerData.sr);
                }
            }
            var override = matched ? overrides[i - 1] : null;
            if (override && override.nm !== null && override.nm !== atom.name) {
                validation.warning(ruleIds.MATERIAL_ASSIGNMENT, 'Material "' + atom.name + '" does not match the saved project file. Save the project and export again.', ctx);
                override = null;
            }
            if (override && override.ref !== noOverride) {
                if (override.kind !== layerOverrideKind) {
                    validation.warning(ruleIds.MATERIAL_ASSIGNMENT, 'Material "' + atom.name + '" uses an unsupported override type ' + override.kind + '.', ctx);
                } else {
                    var materialLayer = null;
                    try {
                        materialLayer = app.project.layerByID(override.ref);
                    } catch (lookupError) {
                        materialLayer = null;
                    }
                    if (materialLayer && materialLayer.containingComp.id === layerInfo.containingComp.id) {
                        material.ml = materialLayer.index;
                    } else {
                        validation.warning(ruleIds.MATERIAL_ASSIGNMENT, 'Material "' + atom.name + '" uses a layer that is missing from this composition.', ctx);
                    }
                }
            }
            layerData.mats.push(material);
        }
    }

    function reset() {
        state = null;
        modelComps = {};
    }

    ob.isMaterialLayer = isMaterialLayer;
    ob.exportMaterials = exportMaterials;
    ob.reset = reset;
    return ob;
}());
