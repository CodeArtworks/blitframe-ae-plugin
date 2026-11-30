# Native gradient seed

After Effects gives scripts no way to set gradient stops. The importer therefore builds each shape layer that has gradients as a small
AEPX project from `gradient-seed-26.3.json`, imports it, fills in the rest through the normal scripting API, and copies the layer into
the composition. The seed never comes from the user's open project.

The seed is serialized After Effects project data, not a documented format. It was made in After Effects 26.3 from an isolated project
holding one shape layer with a Gradient Fill group (`VG_FILL_SEED`) and a Gradient Stroke group (`VG_STROKE_SEED`), with the animated
key layout taken from a second project. It holds no footage and no paths. Do not edit its records by hand: recreate it from such a
project and run the corpus (`npm run corpus -- gradients`) in every After Effects version the plugin supports. Import errors are
reported in the panel, never hidden.
