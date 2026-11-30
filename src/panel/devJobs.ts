/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ExporterSettings } from '../shared/bridge';
import { checkFolder, exportComposition, importChecked } from './flows';
import type { Services } from './services';

// The development build (id ending in ".dev") looks for a job file when it opens and runs it: imports, exports and ZIPs, writing each
// result to the file the job names. The corpus checks in tools/corpus drive the panel this way; the released panel never reads it.

interface Step {
  action: 'import' | 'export' | 'eval';
  source?: string;
  freshProject?: boolean;
  exportTo?: string;
  comp?: string;
  settings?: ExporterSettings;
  script?: string;
}

export async function runTestJob(services: Services): Promise<void> {
  if (!services.devEval) return;
  const nodeRequire = (window as any).cep_node?.require ?? (window as any).require;
  const fs = nodeRequire('fs');
  const path = nodeRequire('path');
  const os = nodeRequire('os');
  const jobPath = path.join(os.tmpdir(), 'blitframe-panel-job.json');
  if (!fs.existsSync(jobPath)) return;
  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8')) as { steps: Step[]; resultPath?: string };
  fs.unlinkSync(jobPath);
  const out = job.resultPath ?? path.join(os.tmpdir(), 'blitframe-panel-job-result.json');
  const results: unknown[] = [];
  const write = (final: boolean) => fs.writeFileSync(out, JSON.stringify({ final, results }, null, 1));
  const evalScript = services.devEval;

  for (const step of job.steps) {
    const started = Date.now();
    let outcome: unknown;
    try {
      if (step.action === 'import') {
        // The exporter finds gradient stops in the saved project by layer and shape names, so a round trip runs in a project of its own:
        // an earlier copy of the same composition would be found first.
        if (step.freshProject) await evalScript('app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); app.newProject(); "ok"');
        const prepared = await checkFolder(services, step.source!, step.source!);
        const cancel = services.files.cancelFile();
        const imported = await importChecked(services, prepared, cancel);
        cancel.remove();
        outcome = imported;
        if (imported.ok && step.exportTo) {
          const list = await services.host.compositions();
          const comp = list.items.find((c) => c.id === imported.compId);
          await evalScript(
            'app.project.save(new File(' + JSON.stringify(path.join(os.tmpdir(), 'blitframe-roundtrip.aep').replace(/\\/g, '/')) + '))',
          );
          const exported = comp ? await exportComposition(services, comp, step.exportTo, () => undefined, step.settings) : null;
          outcome = {
            import: imported,
            export: exported && { ok: exported.ok, seconds: exported.seconds, findings: exported.findings, files: exported.files.map((f) => f.rel) },
          };
        }
      } else if (step.action === 'export') {
        const list = await services.host.compositions();
        const comp = list.items.find((c) => c.name === step.comp);
        const exported = comp ? await exportComposition(services, comp, step.exportTo!, () => undefined, step.settings) : null;
        outcome = exported
          ? { ok: exported.ok, seconds: exported.seconds, findings: exported.findings, files: exported.files.map((f) => f.rel) }
          : { ok: false, error: 'No composition named ' + step.comp };
      } else if (step.action === 'eval') {
        outcome = await evalScript(step.script!);
      }
    } catch (err) {
      outcome = { ok: false, error: String((err as Error)?.stack ?? err) };
    }
    results.push({ step, ms: Date.now() - started, outcome });
    write(false);
  }
  write(true);
}
