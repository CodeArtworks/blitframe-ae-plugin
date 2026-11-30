import type { CompositionInfo, CompositionList, ExportCheck, InstalledFonts } from '../shared/bridge';

// What the panel asks After Effects for besides an export or an import.

function activeComp(): CompItem | null {
  var item = app.project ? app.project.activeItem : null;
  return item instanceof CompItem ? item : null;
}

function findComp(id: number): CompItem | null {
  for (var i = 1; i <= app.project.numItems; i += 1) {
    var item = app.project.item(i);
    if (item instanceof CompItem && item.id === id) {
      return item;
    }
  }
  return null;
}

// The newest composition of that name wins, since an import adds one beside any older copy.
function findCompByName(name: string): CompItem | null {
  var found: CompItem | null = null;
  for (var i = 1; i <= app.project.numItems; i += 1) {
    var item = app.project.item(i);
    if (item instanceof CompItem && item.name === name && (!found || item.id > found.id)) {
      found = item;
    }
  }
  return found;
}

export function compositions(): CompositionList {
  var list: CompositionInfo[] = [];
  if (!app.project) {
    return { project: null, projectFolder: null, activeId: null, items: list };
  }
  var active = activeComp();
  for (var i = 1; i <= app.project.numItems; i += 1) {
    var item = app.project.item(i);
    if (item instanceof CompItem) {
      list.push({
        id: item.id,
        name: item.name,
        width: item.width,
        height: item.height,
        frameRate: item.frameRate,
        duration: item.duration,
        layers: item.numLayers,
        folder: item.parentFolder && item.parentFolder !== app.project.rootFolder ? item.parentFolder.name : '',
      });
    }
  }
  var file = app.project.file;
  return {
    project: file ? file.displayName : null,
    projectFolder: file ? file.parent.fsName : null,
    activeId: active ? active.id : null,
    items: list,
  };
}

export function openComposition(id: number): boolean {
  var comp = findComp(id);
  if (comp) {
    comp.openInViewer();
  }
  return !!comp;
}

// An export finding names its composition and the layer's index there, an import note the layer's name; the layer is selected in an
// open timeline so it can be fixed.
export function selectLayer(compName: string, layer: number | string): boolean {
  var comp = findCompByName(compName);
  if (!comp) {
    return false;
  }
  var target: Layer | null = null;
  var i;
  if (typeof layer === 'number') {
    target = layer >= 1 && layer <= comp.numLayers ? comp.layer(layer) : null;
  } else {
    for (i = 1; i <= comp.numLayers; i += 1) {
      if (comp.layer(i).name === layer) {
        target = comp.layer(i);
        break;
      }
    }
  }
  if (!target) {
    return false;
  }
  comp.openInViewer();
  for (i = 1; i <= comp.numLayers; i += 1) {
    comp.layer(i).selected = false;
  }
  target.selected = true;
  return true;
}

// app.fonts arrived in After Effects 24.0; before it the panel cannot tell which fonts are missing and says so.
export function installedFonts(): InstalledFonts {
  if (!app.fonts || !app.fonts.allFonts) {
    return { known: false, names: [] };
  }
  var names: string[] = [];
  var groups = app.fonts.allFonts;
  for (var i = 0; i < groups.length; i += 1) {
    for (var j = 0; j < groups[i].length; j += 1) {
      names.push(groups[i][j].postScriptName);
    }
  }
  return { known: true, names: names };
}

function countGradients(group: PropertyGroup): number {
  var n = 0;
  for (var i = 1; i <= group.numProperties; i += 1) {
    var p = group.property(i);
    if (p.matchName === 'ADBE Vector Graphic - G-Fill' || p.matchName === 'ADBE Vector Graphic - G-Stroke') {
      n += 1;
    } else if (p.propertyType !== PropertyType.PROPERTY) {
      n += countGradients(p as PropertyGroup);
    }
  }
  return n;
}

// The exporter reads gradient colour stops from the project file as last saved (ProjectParser.jsx): After Effects gives scripts no
// other way to them. So an export of a composition with gradients needs the project saved, with no unsaved changes.
export function exportCheck(id: number): ExportCheck {
  var gradients = 0;
  var seen: { [key: number]: boolean } = {};
  var walk = function (c: CompItem | null) {
    if (!c || seen[c.id]) {
      return;
    }
    seen[c.id] = true;
    for (var i = 1; i <= c.numLayers; i += 1) {
      var layer = c.layer(i);
      if (layer instanceof ShapeLayer) {
        gradients += countGradients(layer.property('ADBE Root Vectors Group') as PropertyGroup);
      } else if ((layer as AVLayer).source instanceof CompItem) {
        walk((layer as AVLayer).source as CompItem);
      }
    }
  };
  walk(findComp(id));
  return { saved: !!app.project.file, dirty: !!app.project.dirty, gradients: gradients };
}

// Saves where the project already lives; an unsaved project gets After Effects' own Save As dialog. Answers whether it is saved now.
export function saveProject(): boolean {
  if (app.project.file) {
    app.project.save();
  } else {
    app.project.saveWithDialog();
  }
  return !!app.project.file && !app.project.dirty;
}

// Everything an import made is in its own folder in the Project panel. One undo step does not always cover an import (a gradient
// layer is built through a project import of its own), so the panel offers this instead.
export function removeImport(folderId: number): boolean {
  for (var i = 1; i <= app.project.numItems; i += 1) {
    var item = app.project.item(i);
    if (item instanceof FolderItem && item.id === folderId) {
      app.beginUndoGroup('Remove Blitframe import');
      item.remove();
      app.endUndoGroup();
      return true;
    }
  }
  return false;
}

export function hostVersion(): string {
  return app.version;
}
