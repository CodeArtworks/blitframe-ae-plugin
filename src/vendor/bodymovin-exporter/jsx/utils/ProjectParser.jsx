/*global XML, $, app*/

$.__bodymovin.bm_ProjectHelper = (function(){

    var bm_generalUtils = $.__bodymovin.bm_generalUtils;
    var bm_eventDispatcher = $.__bodymovin.bm_eventDispatcher;
    var JSON = $.__bodymovin.JSON;
    var fileString = '';

    var ob = {};
    ob.init = init;
    ob.getGradientData = getGradientData;
    ob.end = end;

    function init(){
        fileString = '';
    }

    function end(){
        fileString = '';
    }

    function getProjectData(){
        var proj = app.project;
        var ff = proj.file;
        if(!ff) {
            fileString = '<no file>';
        } else {
            var demoFile = new File(ff.absoluteURI);
            demoFile.open('r', 'TEXT', '????');
            //demoFile.encoding = 'UTF-8';
			//Fix for AE 2026 gradient fills
			var isAE26OrAbove = parseFloat(app.version) >= 26;
            if (isAE26OrAbove) {
                demoFile.encoding = 'BINARY';
                demoFile.open('r', 'BINARY', '????');
			}else{
				 demoFile.open('r', 'TEXT', '????');
			}
            fileString = demoFile.read(demoFile.length);
        }
    }

    function sortFunction(a, b) {
        var a_0 = Number(a[0].toString())
        var b_0 = Number(b[0].toString())
        if (a_0 === b_0) {
            return 0;
        }
        else {
            return (a_0 < b_0) ? -1 : 1;
        }
    }

    // A name After Effects stores is a Utf8 chunk: "Utf8", its byte length, then the name. Matching that whole form keeps "g" from
    // matching the first letter g in the file and "Soft" from matching "Soft 2". A composition's own name has its data (cdta) after it.
    function findStoredName(name, from, composition) {
        var encoded = unescape(encodeURIComponent(name));
        var at = fileString.indexOf(encoded, from);
        while (at !== -1) {
            var size = at >= 4
                ? ((fileString.charCodeAt(at - 4) & 255) * 16777216) + ((fileString.charCodeAt(at - 3) & 255) * 65536)
                    + ((fileString.charCodeAt(at - 2) & 255) * 256) + (fileString.charCodeAt(at - 1) & 255)
                : -1;
            if (size === encoded.length && fileString.substr(at - 8, 4) === 'Utf8'
                    && (!composition || fileString.substr(at + encoded.length, 64).indexOf('cdta') !== -1)) {
                return at;
            }
            at = fileString.indexOf(encoded, at + 1);
        }
        return -1;
    }

    function getGradientData(shapeNavigation, numKeys){
        if(!fileString){
            getProjectData();
        }
        var hasNoGradColorData = false;
        if(fileString.indexOf('ADBE Vector Grad Colors') === -1) {
            hasNoGradColorData = true;
        }
        numKeys = numKeys ? numKeys : 1;
        var gradientIndex = 0, navigationIndex = 0;
        var i = 0, len = shapeNavigation.length;
        // The composition's name turns up first wherever it is used, as a precomp layer's name for one, and the layer names searched
        // next would then be found in whichever composition the file stores first; so the search starts at its own definition.
        while (i < len) {
            var stringIndex = findStoredName(shapeNavigation[i], i === 0 ? 0 : navigationIndex + 1, i === 0);
            // After Effects leaves a name out of the file when it is the property's own display name ("Gradient Fill"). Restarting
            // the search from the top then read the wrong gradient or none, so a missing name is skipped, and a missing gradient
            // name is replaced by that gradient's match name, which comes just before its colours.
            if (stringIndex !== -1) {
                navigationIndex = stringIndex;
            } else if (i === len - 1) {
                var fillAt = fileString.indexOf('ADBE Vector Graphic - G-Fill', navigationIndex + 1);
                var strokeAt = fileString.indexOf('ADBE Vector Graphic - G-Stroke', navigationIndex + 1);
                var ownAt = fillAt === -1 ? strokeAt : strokeAt === -1 ? fillAt : Math.min(fillAt, strokeAt);
                if (ownAt !== -1) {
                    navigationIndex = ownAt + 1;
                }
            }
            i += 1;
        }
        gradientIndex = fileString.indexOf('ADBE Vector Grad Colors',navigationIndex);
        var gradFillIndex = fileString.indexOf('ADBE Vector Graphic - G-Fill',navigationIndex);
        var gradStrokeIndex = fileString.indexOf('ADBE Vector Graphic - G-Stroke',navigationIndex);
        var limitIndex;
        if(gradStrokeIndex !== -1 && gradFillIndex !== -1){
            limitIndex = Math.min(gradFillIndex,gradStrokeIndex);
        } else {
            limitIndex = Math.max(gradFillIndex,gradStrokeIndex);
        }
        if(limitIndex === -1){
            limitIndex = Number.MAX_VALUE;
        }
        //var regEx = /<prop.map>/g;
        var currentKey = 0, keyframes = [], hasOpacity = false, maxOpacities = 0, maxColors = 0;
        while(currentKey < numKeys){
            var gradientData = {};
            gradientIndex = fileString.indexOf('<prop.map',gradientIndex);
            if(hasNoGradColorData || gradientIndex > limitIndex || (gradientIndex === -1 && limitIndex === Number.MAX_VALUE)){
                gradientData.c = [[0,1,1,1],[1,0,0,0]];
                maxColors = Math.max(maxColors,2);
            } else {
                var endMatch = '</prop.map>';
                var lastIndex = fileString.indexOf(endMatch,gradientIndex);
                var xmlString = fileString.substr(gradientIndex,lastIndex+endMatch.length-gradientIndex);
                xmlString = xmlString.replace(/\n/g,'');
                var XML_Ob = new XML(xmlString);
                var stops = XML_Ob['prop.list'][0]['prop.pair'][0]['prop.list'][0]['prop.pair'][0]['prop.list'][0]['prop.pair'][0]['prop.list'][0]['prop.pair'];
                var colors = XML_Ob['prop.list'][0]['prop.pair'][0]['prop.list'][0]['prop.pair'][1]['prop.list'][0]['prop.pair'][0]['prop.list'][0]['prop.pair'];
                i = 0;
                len = stops.length();
                var opacitiesArr = [],op, floats, nextFloats, midPoint, midPosition;
                while(i<len){
                    floats = stops[i]['prop.list'][0]['prop.pair'][0]['array'][0].float;
                    op = [];
                    op.push(bm_generalUtils.roundNumber(Number(floats[0].toString()),3));
                    op.push(bm_generalUtils.roundNumber(Number(floats[2].toString()),3));
                    if(op[1] !== 1){
                        hasOpacity = true;
                    }
                    opacitiesArr.push(op);
                    midPosition = bm_generalUtils.roundNumber(Number(floats[1].toString()),3);
                    if(i<len-1 /*&& midPosition !== 0.5*/){
                        op = [];
                        nextFloats = stops[i+1]['prop.list'][0]['prop.pair'][0]['array'][0].float;
                        midPoint = Number(floats[0].toString()) + (Number(nextFloats[0].toString())-Number(floats[0].toString()))*midPosition;
                        var midPointValue = Number(floats[2].toString()) + (Number(nextFloats[2].toString())-Number(floats[2].toString()))*0.5;
                        op.push(bm_generalUtils.roundNumber(midPoint,3));
                        op.push(bm_generalUtils.roundNumber(midPointValue,3));
                        opacitiesArr.push(op);
                    }
                    i += 1;
                }
                i = 0;
                len = colors.length();
                var colorsArr = [];
                var sortedColors = [];
                while (i < len) {
                    sortedColors.push(colors[i]['prop.list'][0]['prop.pair'][0]['array'][0].float);
                    i += 1;
                }

                sortedColors.sort(sortFunction);

                i = 0;

                while (i < len) {
                    floats = sortedColors[i];
                    op = [];
                    op.push(bm_generalUtils.roundNumber(Number(floats[0].toString()),3));
                    op.push(bm_generalUtils.roundNumber(Number(floats[2].toString()),3));
                    op.push(bm_generalUtils.roundNumber(Number(floats[3].toString()),3));
                    op.push(bm_generalUtils.roundNumber(Number(floats[4].toString()),3));
                    colorsArr.push(op);
                    midPosition = bm_generalUtils.roundNumber(Number(floats[1].toString()),3);
                    if(i<len-1 /*&& midPosition !== 0.5*/){
                        op = [];
                        nextFloats = sortedColors[i+1];
                        midPoint = Number(floats[0].toString()) + (Number(nextFloats[0].toString())-Number(floats[0].toString()))*midPosition;
                        var midPointValueR = Number(floats[2].toString()) + (Number(nextFloats[2].toString())-Number(floats[2].toString()))*0.5;
                        var midPointValueG = Number(floats[3].toString()) + (Number(nextFloats[3].toString())-Number(floats[3].toString()))*0.5;
                        var midPointValueB = Number(floats[4].toString()) + (Number(nextFloats[4].toString())-Number(floats[4].toString()))*0.5;
                        op.push(bm_generalUtils.roundNumber(midPoint,3));
                        op.push(bm_generalUtils.roundNumber(midPointValueR,3));
                        op.push(bm_generalUtils.roundNumber(midPointValueG,3));
                        op.push(bm_generalUtils.roundNumber(midPointValueB,3));
                        colorsArr.push(op);
                    }
                    i += 1;
                }
                gradientData.c = colorsArr;
                gradientData.o = opacitiesArr;
                maxOpacities = Math.max(maxOpacities,opacitiesArr.length);
                maxColors = Math.max(maxColors,colorsArr.length);
            }

            gradientIndex = lastIndex;

            keyframes.push(gradientData);
            currentKey += 1;
        }
        i = 0;
        var arr, arrayLength,count,lastValue,offsetValue, mergedKeys = [], mergedArr, j;
        while(i<numKeys){
            mergedArr = [];
            if(keyframes[i].c.length < maxColors){
                arr = keyframes[i].c;
                arrayLength = arr.length;
                lastValue = arr[arrayLength - 1];
                offsetValue = lastValue[0];
                count = 0;
                while(arrayLength + count<maxColors){
                    offsetValue -= 0.001;
                    arr.splice(arrayLength-1,0,[offsetValue,lastValue[1],lastValue[2],lastValue[3]]);
                    count += 1;
                }
            }
            for(j=0;j<maxColors;j+=1){
                for(var k = 0; k < 4; k += 1){
                    mergedArr.push(keyframes[i].c[j][k]);
                }
            }
            if(!hasOpacity){
                delete keyframes[i].o;
            } else {
                if(keyframes[i].o.length < maxOpacities){
                    arr = keyframes[i].o;
                    arrayLength = arr.length;
                    lastValue = arr[arrayLength - 1];
                    offsetValue = lastValue[0];
                    count = 0;
                    while(arrayLength + count<maxOpacities){
                        offsetValue -= 0.001;
                        arr.splice(arrayLength-1,0,[offsetValue,lastValue[1],lastValue[2],lastValue[3]]);
                        count += 1;
                    }
                }
                for(j=0;j<maxOpacities;j+=1){
                    for(var l = 0; l < 2; l += 1){
                        mergedArr.push(keyframes[i].o[j][l]);
                    }
                }
            }
            if(numKeys <= 1){
                mergedKeys = mergedArr;
            } else {
                mergedKeys.push(mergedArr);
            }
            i += 1;
        }

        return {
            m:mergedKeys,
            p: maxColors
        };

    }
    
    return ob;
}())