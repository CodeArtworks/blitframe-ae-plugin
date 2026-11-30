import type { Lottie } from './types';

export function shapesContainGradient(shapes: Lottie[]): boolean {
  if (!shapes) {
    return false;
  }
  for (var i = 0; i < shapes.length; i++) {
    if (shapes[i].ty === 'gf' || shapes[i].ty === 'gs') {
      return true;
    }
    if (shapes[i].it && shapesContainGradient(shapes[i].it)) {
      return true;
    }
  }
  return false;
}

// Stable ids, snapshotted before a project import: After Effects 26.3 can import a file successfully while importFile returns null, so
// the new items are found by id, never by index or name.
export function projectItemIds(): { [key: number]: boolean } {
  var ids: { [key: number]: boolean } = {};
  for (var i = 1; i <= app.project.numItems; i++) {
    ids[app.project.item(i).id] = true;
  }
  return ids;
}

export function newProjectItems(before: { [key: number]: boolean }): _ItemClasses[] {
  var items = [];
  for (var i = 1; i <= app.project.numItems; i++) {
    var item = app.project.item(i);
    if (!before[item.id]) {
      items.push(item);
    }
  }
  return items;
}

// Removes only items this import created; copied native shapes do not depend on the temporary comp or file.
export function removeProjectItems(items: _ItemClasses[]): void {
  var folders = [];
  for (var i = items.length - 1; i >= 0; i--) {
    if (items[i] instanceof FolderItem) {
      folders.push(items[i] as FolderItem);
    } else {
      items[i].remove();
    }
  }
  // A removed AE object must never be touched again, even with instanceof.
  for (var j = 0; j < folders.length; j++) {
    if (folders[j].numItems === 0) {
      folders[j].remove();
    }
  }
}
