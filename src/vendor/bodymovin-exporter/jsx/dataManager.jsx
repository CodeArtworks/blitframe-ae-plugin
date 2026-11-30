/*jslint vars: true , plusplus: true, devel: true, nomen: true, regexp: true, indent: 4, maxerr: 50 */
/*global File, $*/

$.__bodymovin.bm_dataManager = (function () {

    var ob = {};
    var _endCallback;
    var JSON = $.__bodymovin.JSON;
    var bm_eventDispatcher = $.__bodymovin.bm_eventDispatcher;
    var exporterHelpers = $.__bodymovin.bm_exporterHelpers;
    var exportStatuses = exporterHelpers.exportStatuses;
    var exportTypes = exporterHelpers.exportTypes;
    var bm_bannerExporter = $.__bodymovin.bm_bannerExporter;
    var bm_standardExporter = $.__bodymovin.bm_standardExporter;
    var bm_standaloneExporter = $.__bodymovin.bm_standaloneExporter;
    var bm_demoExporter = $.__bodymovin.bm_demoExporter;
    var bm_avdExporter = $.__bodymovin.bm_avdExporter;
    var bm_smilExporter = $.__bodymovin.bm_smilExporter;
    var bm_riveExporter = $.__bodymovin.bm_riveExporter;
    var bm_fileManager = $.__bodymovin.bm_fileManager;
    var layerTypes = $.__bodymovin.layerTypes;
    var settingsHelper = $.__bodymovin.bm_settingsHelper;

    var results = {
        avd: {
            status: exportStatuses.IDLE
        },
        smil: {
            status: exportStatuses.IDLE
        },
        banner: {
            status: exportStatuses.IDLE
        },
        demo: {
            status: exportStatuses.IDLE
        },
        rive: {
            status: exportStatuses.IDLE
        },
        standalone: {
            status: exportStatuses.IDLE
        },
        standard: {
            status: exportStatuses.IDLE
        }
    }

    function separateComps(layers, comps) {
        var i, len = layers.length;
        for (i = 0; i < len; i += 1) {
            if (layers[i].ty === layerTypes.precomp && layers[i].compId) {
                comps.push({
                    id: layers[i].compId,
                    nm: layers[i].compName,
                    fr: layers[i].frameRate,
                    pfr: layers[i].preserveNestedFrameRate,
                    layers: layers[i].layers
                });
                separateComps(layers[i].layers, comps);
                delete layers[i].compId;
                delete layers[i].layers;
                delete layers[i].compName;
                delete layers[i].frameRate;
                delete layers[i].preserveNestedFrameRate;
            }
        }
    }

    function deleteAssetParams(assets) {
        if (!assets) {
            return;
        }
        var i, len = assets.length;
        for (i = 0; i < len; i += 1) {
            assets[i].fileId = undefined;
        }
    }
    
    function deleteLayerParams(layers) {
        var i, len = layers.length;
        for (i = 0; i < len; i += 1) {
            delete layers[i].isValid;
            delete layers[i].isGuide;
            delete layers[i].isAdjustment;
            delete layers[i].render;
            delete layers[i].enabled;
            if (layers[i].ty === layerTypes.precomp && layers[i].layers) {
                deleteLayerParams(layers[i].layers);
            }
        }
    }

    function deleteExtraParams(data, settings) {
        if (data.fonts.length === 0) {
            delete data.fonts;
            delete data.chars;
        } else {
            if (!settings.glyphs) {
                delete data.chars;
            }
        }
        deleteAssetParams(data.assets);
        deleteExcludedLayers(data.layers);
        deleteLayerParams(data.layers);
    }

    function deleteExcludedLayers(layers) {
        var i, len = layers.length;
        for (i = 0; i < len; i += 1) {
            if (layers[i]._excluded) {
                layers.splice(i, 1);
                i -= 1;
                len -= 1;
            } else if (layers[i].ty === layerTypes.precomp && layers[i].layers) {
                deleteExcludedLayers(layers[i].layers);
            }
        }
    }

    function moveCompsToAssets(data) {
        if (data.comps) {
            if (data.assets) {
                data.assets = data.assets.concat(data.comps);
            } else {
                data.assets = data.comps;
            }
            data.comps = null;
            delete data.comps;
        }
    }

    function onResult(type, status) {

        results[type].status = status;
        var idleCount = 0, failedCount = 0
        for (var exportType in results) {
            if (results[exportType].status === exportStatuses.IDLE) {
                idleCount += 1;
            } else if (results[exportType].status === exportStatuses.FAILED) {
                failedCount += 1;
            }
        }
        
        if (idleCount === 0) {
            if (failedCount > 0) {
                bm_eventDispatcher.sendEvent('bm:alert', {message: 'Some exports failed.<br /> Is Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network enabled?'});
            }
            _endCallback();
        }
    }

    function resetStatus() {
        results[exportTypes.AVD].status = exportStatuses.IDLE;
        results[exportTypes.SMIL].status = exportStatuses.IDLE;
        results[exportTypes.BANNER].status = exportStatuses.IDLE;
        results[exportTypes.DEMO].status = exportStatuses.IDLE;
        results[exportTypes.RIVE].status = exportStatuses.IDLE;
        results[exportTypes.STANDALONE].status = exportStatuses.IDLE;
        results[exportTypes.STANDARD].status = exportStatuses.IDLE;
    }
    
    function saveData(data, destinationPath, config, callback) {
        resetStatus();

        _endCallback = callback;

        var destinationFile = new File(destinationPath);
        var destinationFileName = destinationFile.name;
        var destinationFileNameWithoutExtension = destinationFileName.substr(0, destinationFileName.lastIndexOf('.'));

        deleteExtraParams(data, config);
        separateComps(data.layers, data.comps);
        moveCompsToAssets(data);

        var stringifiedData

        if (settingsHelper.shouldPrettyPrint()) {
            stringifiedData = JSON.stringify(data, null, '\t');
        } else {
            stringifiedData = JSON.stringify(data);
            stringifiedData = stringifiedData.replace(/\n/g, '');
        }

        bm_fileManager.addFile(destinationFileNameWithoutExtension + '.json', ['raw'], stringifiedData, 'main');

        ////

        bm_avdExporter.save(destinationPath, config, onResult);
        bm_smilExporter.save(destinationPath, config, onResult);
        bm_bannerExporter.save(destinationPath, config, onResult);
        bm_demoExporter.save(destinationPath, config, onResult, data);
        bm_riveExporter.save(destinationPath, config, onResult);
        bm_standardExporter.save(destinationPath, config, onResult);
        bm_standaloneExporter.save(destinationPath, config, onResult);

    }

    // Persists the validation summary alongside the export, matching
    // saveReport()'s on-disk layout (a "report" subfolder next to the JSON).
    // Writes two files: machine-readable validation.json and a tiny
    // standalone validation.html the user can open in a browser.
    function saveValidation(summary, destinationPath) {
        var destinationData = exporterHelpers.parseDestination(destinationPath, 'report');
        var jsonFile = new File(destinationData.folder.fsName);
        jsonFile.changePath('validation.json');
        jsonFile.open('w', 'TEXT', '????');
        jsonFile.encoding = 'UTF-8';
        var jsonStr = JSON.stringify(summary).replace(/\n/g, '');
        try {
            jsonFile.write(jsonStr);
            jsonFile.close();
        } catch (error) {
            bm_eventDispatcher.log('ERROR SAVE VALIDATION JSON');
        }
        var htmlFile = new File(destinationData.folder.fsName);
        htmlFile.changePath('validation.html');
        htmlFile.open('w', 'TEXT', '????');
        htmlFile.encoding = 'UTF-8';
        try {
            htmlFile.write(buildValidationHtml(summary));
            htmlFile.close();
        } catch (error) {
            bm_eventDispatcher.log('ERROR SAVE VALIDATION HTML');
        }
        return {
            jsonPath: jsonFile.fsName,
            htmlPath: htmlFile.fsName,
        };
    }

    // Self-contained HTML viewer. No network, no framework - safe to open
    // from a CEP sandbox or a plain browser. Embeds the summary as a
    // JSON literal and renders it client-side so we don't have to escape
    // findings into HTML strings inside ExtendScript.
    function buildValidationHtml(summary) {
        var payload = JSON.stringify(summary).replace(/<\/script/gi, '<\\/script');
        return '<!doctype html><html><head><meta charset="utf-8">' +
            '<title>Bodymovin validation</title>' +
            '<style>' +
                'body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#222;color:#eee;margin:0;padding:24px;}' +
                'h1{font-size:18px;margin:0 0 8px;}' +
                '.meta{color:#aaa;font-size:12px;margin-bottom:16px;}' +
                '.summary{display:flex;gap:16px;margin-bottom:16px;}' +
                '.pill{padding:6px 10px;border-radius:4px;font-size:12px;}' +
                '.pill.error{background:#5a1f1f;color:#ffb4b4;}' +
                '.pill.warning{background:#5a4a1f;color:#ffe2a8;}' +
                '.pill.info{background:#1f3a5a;color:#bcd6ff;}' +
                '.pill.ok{background:#1f5a2c;color:#bfe9c6;}' +
                'table{width:100%;border-collapse:collapse;font-size:12px;}' +
                'th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #333;vertical-align:top;}' +
                'th{color:#aaa;font-weight:normal;}' +
                'tr.error td:first-child{color:#ff8a8a;}' +
                'tr.warning td:first-child{color:#ffd07c;}' +
                'tr.info td:first-child{color:#9fc4ff;}' +
            '</style></head><body>' +
            '<h1>Bodymovin validation</h1>' +
            '<div class="meta" id="meta"></div>' +
            '<div class="summary" id="summary"></div>' +
            '<table id="findings"><thead><tr>' +
                '<th>Severity</th><th>Comp</th><th>Layer</th>' +
                '<th>Property</th><th>Message</th></tr></thead><tbody></tbody></table>' +
            '<script id="payload" type="application/json">' + payload + '</script>' +
            '<script>' +
                'var data=JSON.parse(document.getElementById("payload").textContent);' +
                'document.getElementById("meta").textContent=' +
                    '"Composition: "+(data.animationName||"?")+" • finished: "+new Date(data.finishedAt).toLocaleString();' +
                'var s=document.getElementById("summary");' +
                'function pill(cls,text){var d=document.createElement("span");d.className="pill "+cls;d.textContent=text;return d;}' +
                'if(data.passed){s.appendChild(pill("ok","All checks passed"));}' +
                's.appendChild(pill("error",data.counts.error+" errors"));' +
                's.appendChild(pill("warning",data.counts.warning+" warnings"));' +
                's.appendChild(pill("info",data.counts.info+" info"));' +
                'var tb=document.querySelector("#findings tbody");' +
                'data.findings.forEach(function(f){' +
                    'var tr=document.createElement("tr");tr.className=f.severity;' +
                    '["severity","compName","layerName","propertyPath","message"].forEach(function(k){' +
                        'var td=document.createElement("td");td.textContent=f[k]==null?"":String(f[k]);tr.appendChild(td);' +
                    '});tb.appendChild(tr);' +
                '});' +
                'if(!data.findings.length){var tr=document.createElement("tr");var td=document.createElement("td");' +
                    'td.colSpan=5;td.style.color="#9fc4ff";td.textContent="No findings.";tr.appendChild(td);tb.appendChild(tr);}' +
            '</script></body></html>';
    }

    function saveReport(reportData, destinationPath) {
        // var destinationFile = new File(destinationPath);
        // var destinationFileName = destinationFile.name;
        // var destinationFileNameWithoutExtension = destinationFileName.substr(0, destinationFileName.lastIndexOf('.'));
        var destinationData = exporterHelpers.parseDestination(destinationPath, 'report');
        var demoDestinationFile = new File(destinationData.folder.fsName);
        demoDestinationFile.changePath('report.json');
        demoDestinationFile.open('w', 'TEXT', '????');
        demoDestinationFile.encoding = 'UTF-8';
        var reportStr = JSON.stringify(reportData);
        reportStr = reportStr.replace(/\n/g, '');
        try {
            demoDestinationFile.write(reportStr);
            demoDestinationFile.close();
        } catch (error) {
            bm_eventDispatcher.log('ERROR SAVE REPORT')
        }
        return demoDestinationFile.fsName;
    }
    
    ob.saveData = saveData;
    ob.saveReport = saveReport;
    ob.saveValidation = saveValidation;

    return ob;
}());