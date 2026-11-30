import type { SelectedProperty } from '../shared/bridge';

// The Supported Features tab works on what is selected in the active composition's timeline.

function activeComp(): CompItem | null {
  var item = app.project ? app.project.activeItem : null;
  return item instanceof CompItem ? item : null;
}

export function selectedProperties(): SelectedProperty[] {
  var comp = activeComp();
  var list: SelectedProperty[] = [];
  if (!comp) {
    return list;
  }
  var layers = comp.selectedLayers;
  for (var i = 0; i < layers.length; i += 1) {
    var props = layers[i].selectedProperties;
    for (var j = 0; j < props.length; j += 1) {
      list.push({ matchName: props[j].matchName, name: props[j].name, layer: layers[i].name });
    }
  }
  return list;
}
