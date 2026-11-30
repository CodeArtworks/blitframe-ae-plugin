/*jslint vars: true , plusplus: true, devel: true, nomen: true, regexp: true, indent: 4, maxerr: 50 */
/*global $, esprima, escodegen*/

$.__bodymovin.bm_expressionHelper = (function () {
    var settingsHelper = $.__bodymovin.bm_settingsHelper;
    var bm_eventDispatcher = $.__bodymovin.bm_eventDispatcher;
    var generalUtils = $.__bodymovin.bm_generalUtils;
    var ob = {};
    var expressionStr;
    var renderingExpressions = [];
    var onStart, onEnd;

    function expressionIsValue(expression) {
        if(expression === 'value') {
            return true;
        }
        return false;
    }

    function hasExpressions(prop) {
        return prop.expressionEnabled && !prop.expressionError;
    }

    function checkExpression(prop, returnOb) {
        // Re-enabled: the engine now evaluates expressions at runtime
        // (QuickJSExpressionEngine), so the raw expression source is written
        // to the keyframe object's .x field again via the panel round-trip
        // (bm:expression:process -> esprima rewrite -> saveExpression).
        // The EXPRESSION_PRESENT validation warning is emitted independently
        // by validateExpressionsOnLayer and still flags every expression.
        // Baked props never reach this call (shouldBakeExpression wins in
        // exportKeyframes), so bake takes precedence over live export.
        if (hasExpressions(prop)) {
            if (expressionIsValue(prop.expression)) {
                return;
            }
            onStart();
            expressionStr = prop.expression;
            var objectData = {
                id: generalUtils.random(10),
                ob: returnOb,
                text: expressionStr,
            }
            bm_eventDispatcher.sendEvent('bm:expression:process', objectData);
            renderingExpressions.push(objectData);
        }
    }

    function shouldBakeExpression(property) {
        // Bake when the user enabled expression baking and this property has
        // an active, non-'value' expression. The engine has no runtime
        // expression evaluator, so baking to dense keyframes is how
        // expressions round-trip.
        return settingsHelper.shouldBakeExpressions()
            && hasExpressions(property)
            && !expressionIsValue(property.expression);
    }

    function saveExpression(expressionData, id) {
        var i = 0, len = renderingExpressions.length;
        for (i = 0; i < len; i += 1) {
            if (renderingExpressions[i].id === id) {
                var keyframeOb = renderingExpressions[i].ob;
                if (expressionData.isStatic) {
                    keyframeOb.a = 0;
                    keyframeOb.k = expressionData.text;
                } else if (!expressionData.hasFailed) {
                    keyframeOb.x = expressionData.text;
                }
                renderingExpressions.splice(i, 1);
                break;
            }
        }
        if (renderingExpressions.length === 0) {
            onEnd();
        }
    }

    function checkReady() {
        return renderingExpressions.length === 0;
    }

    function reset() {
        renderingExpressions = [];
    }

    function setCallbacks(_onStart, _onEnd) {
        onStart = _onStart;
        onEnd = _onEnd;
    }

    ob.checkExpression = checkExpression;
    ob.shouldBakeExpression = shouldBakeExpression;
    ob.hasExpressions = hasExpressions;
    ob.saveExpression = saveExpression;
    ob.reset = reset;
    ob.checkReady = checkReady;
    ob.setCallbacks = setCallbacks;

    return ob;
}());