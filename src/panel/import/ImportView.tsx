import { useState } from 'react';
import { useMenu } from '../hooks';
import { useServices } from '../services';
import { useImports } from './useImports';

// The old importer's screen: a button, a line about what is open, and a log of what the import did. It works on this computer only.
export function ImportView({ visible }: { visible: boolean }) {
  const services = useServices();
  const { files } = services;
  const imports = useImports();
  const [over, setOver] = useState(false);
  const [menuOpen, setMenuOpen, menuRoot] = useMenu<HTMLDivElement>();

  const choose = (zip: boolean) => {
    setMenuOpen(false);
    const last = services.store.get('lastImportFolder', '');
    const picked = zip
      ? services.chooseFile('Choose a Blitframe project ZIP', last, ['zip'])
      : services.chooseFolder('Choose a Blitframe project folder', last);
    if (picked) {
      services.store.set('lastImportFolder', files.dirname(picked));
      void imports.openLocal(picked);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0] as File & { path?: string };
    // Dropped files carry their path in After Effects' browser; a plain browser gives none, so a drop there does nothing.
    if (file?.path && !imports.busy) void imports.openLocal(file.path);
  };

  return (
    <section
      className="view"
      role="tabpanel"
      id="view-import"
      aria-labelledby="tab-import"
      hidden={!visible}
      onDragEnter={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="import-actions">
        <div className="menu-anchor" ref={menuRoot}>
          <button
            className="primary"
            disabled={imports.busy}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            data-import-local
          >
            Import
          </button>
          {menuOpen && (
            <div className="menu down" role="menu">
              <button role="menuitem" onClick={() => choose(false)} data-import-folder>
                Project folder… <span className="version">with data.json</span>
              </button>
              <button role="menuitem" onClick={() => choose(true)} data-import-zip>
                Project ZIP… <span className="version">.zip</span>
              </button>
            </div>
          )}
        </div>
      </div>
      {imports.panel('Pick a project above, or drop a project folder or ZIP here.', over)}
    </section>
  );
}
