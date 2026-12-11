import type { ExporterSettings } from '../../shared/bridge';

export type ExportMode = 'standard' | 'split' | 'report';

// The settings Bodymovin's screen gave every new composition (its src/redux/reducers/compositions.js), so the exporter behaves as it did
// under 1.0.15, except that images are never compressed and original assets are always copied. Its settingsHelper turns glyphs off:
// Blitframe renders text from fonts, never from glyph outlines.
export function defaultSettings(comp: { width?: number; height?: number }): ExporterSettings {
  return {
    segmented: false,
    segmentedTime: 10,
    standalone: false,
    avd: false,
    glyphs: true,
    includeExtraChars: false,
    bundleFonts: false,
    inlineFonts: false,
    hiddens: false,
    original_assets: true,
    original_names: false,
    should_encode_images: false,
    should_compress: false,
    should_skip_images: false,
    should_reuse_images: false,
    should_include_av_assets: false,
    compression_rate: 80,
    extraComps: { active: false, list: [] },
    guideds: false,
    ignore_expression_properties: false,
    export_old_format: false,
    use_source_names: false,
    shouldTrimData: false,
    skip_default_properties: false,
    not_supported_properties: false,
    pretty_print: false,
    useCompNamesAsIds: false,
    export_mode: 'standard',
    export_modes: { standard: true, demo: false, standalone: false, banner: false, avd: false, smil: false, rive: false, reports: false },
    demoData: { backgroundColor: '#fff' },
    banner: {
      lottie_origin: 'local',
      lottie_path: 'https://',
      lottie_library: 'full',
      lottie_renderer: 'svg',
      width: comp.width || 500,
      height: comp.height || 500,
      use_original_sizes: true,
      original_width: comp.width || 500,
      original_height: comp.height || 500,
      click_tag: 'https://',
      zip_files: true,
      shouldIncludeAnimationDataInTemplate: false,
      shouldLoop: false,
      loopCount: 0,
      localPath: null,
    },
    expressions: { shouldBake: false, shouldCacheExport: false, shouldBakeBeyondWorkArea: false, sampleSize: 1 },
    audio: { isEnabled: true, shouldRaterizeWaveform: true, bitrate: '__bodymovin_sound_template_16' },
    metadata: { includeFileName: false, customProps: [] },
    template: { active: false, id: 0, errors: [] },
    essentialProperties: { active: true, useSlots: false, skipExternalComp: false },
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// Saved settings over the defaults, one level deep, so a group saved before a field was added still gets that field.
export function exportSettings(comp: { width?: number; height?: number }, saved?: ExporterSettings | null): ExporterSettings {
  const settings = defaultSettings(comp);
  for (const [key, value] of Object.entries(saved ?? {})) {
    settings[key] = isObject(value) && isObject(settings[key]) ? { ...settings[key], ...value } : value;
  }
  settings.should_compress = false;
  settings.original_assets = true;
  // Blitframe gives the engine each font's file itself, so a font inlined into data.json only makes the file bigger.
  settings.inlineFonts = false;
  settings.compression_rate = Number(settings.compression_rate);
  return settings;
}

export function exportMode(settings: ExporterSettings): ExportMode {
  if (settings.export_modes?.reports) return 'report';
  return settings.segmented ? 'split' : 'standard';
}

// Split and Report both still write data.json: Split cuts it into parts, Report adds report.json beside it.
export function withExportMode(settings: ExporterSettings, mode: ExportMode): ExporterSettings {
  return {
    ...settings,
    segmented: mode === 'split',
    export_mode: 'standard',
    export_modes: { ...settings.export_modes, standard: true, reports: mode === 'report' },
  };
}
