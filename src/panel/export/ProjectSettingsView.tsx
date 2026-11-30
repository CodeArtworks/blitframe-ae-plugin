import { useState } from 'react';
import type { ProjectSettings } from '../../core/exporter/destination';
import { useServices } from '../services';

// Bodymovin's Project Settings that work here: how exported files are named, where compositions without a folder of their own go,
// and whether the Done screen shows.
export function ProjectSettingsView({
  project,
  projectFolder,
  initial,
  onChange,
  onClose,
}: {
  project: string | null;
  projectFolder: string | null;
  initial: ProjectSettings;
  onChange: (settings: ProjectSettings) => void;
  onClose: () => void;
}) {
  const services = useServices();
  const [s, setS] = useState(initial);
  const update = (next: ProjectSettings) => {
    setS(next);
    onChange(next);
  };
  const chooseLocation = (): string | null =>
    services.chooseFolder('Choose the default folder for exports', s.customLocation ?? projectFolder ?? undefined);

  const row = (key: keyof ProjectSettings, title: string, desc: string, onToggle?: (on: boolean) => void) => (
    <label className="opt" data-project-setting={key}>
      <input
        type="checkbox"
        checked={!!s[key]}
        onChange={(e) => (onToggle ? onToggle(e.target.checked) : update({ ...s, [key]: e.target.checked }))}
      />
      <span>
        <span className="title">{title}</span>
        <span className="desc">{desc}</span>
      </span>
      <span />
    </label>
  );

  return (
    <section className="view" data-project-settings>
      <div className="screen-head">
        <h2>Project settings</h2>
        <span className="muted ellipsis" title={project ?? undefined}>
          {project ?? 'Unsaved project'}
        </span>
      </div>
      <div className="scroll">
        <div className="opt-list box">
          {row('useCompName', 'Use comp name', 'Names the exported file after the composition instead of data.json')}
          {row('compNameAsFolder', 'Include comp name as folder', 'Adds a folder named after the composition to the saving path')}
          {row(
            'useAeLocation',
            'Use AE location',
            projectFolder ? 'Defaults the destination folder to where the project is saved' : 'Save the project first to use its folder',
            (on) => update({ ...s, useAeLocation: on, useCustomLocation: on ? false : s.useCustomLocation }),
          )}
          {row('useCustomLocation', 'Use custom saving location', 'Defaults the destination folder to a folder you choose', (on) => {
            if (!on) return update({ ...s, useCustomLocation: false });
            const folder = s.customLocation ?? chooseLocation();
            if (folder) update({ ...s, useCustomLocation: true, useAeLocation: false, customLocation: folder });
          })}
          {s.useCustomLocation && (
            <div className="folder-line">
              <span className="tail" title={s.customLocation ?? ''}>
                <bdi dir="ltr">{s.customLocation}</bdi>
              </span>
              <button
                onClick={() => {
                  const folder = chooseLocation();
                  if (folder) update({ ...s, customLocation: folder });
                }}
              >
                Change…
              </button>
            </div>
          )}
          {row('skipDoneView', 'Skip Done view', 'Goes back to the composition list when an export is done')}
        </div>
      </div>
      <div className="footer">
        <span className="spacer" />
        <button className="primary" onClick={onClose} data-project-close>
          Close
        </button>
      </div>
    </section>
  );
}
