// What a keyframe track may animate, and what kind of value each takes. One table: the animate parser checks
// against it, the document keeps only tracks named in it.
export const BLEND_MODES = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light",
  "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];

// name, label, value kinds, what the node must be for the track to mean anything (or null)
const ROWS = [
  ["positionX", "Position X", "scalar", null], ["positionY", "Position Y", "scalar", null],
  ["offsetX", "Offset X", "scalar", null], ["offsetY", "Offset Y", "scalar", null],
  ["scale", "Scale", "scalar", null], ["scaleX", "Scale X", "scalar", null], ["scaleY", "Scale Y", "scalar", null],
  ["rotation", "Rotation", "scalar", null], ["skewX", "Skew X", "scalar", null], ["skewY", "Skew Y", "scalar", null],
  ["opacity", "Opacity", "scalar", null], ["color", "Color", "color", "solid-fill"], ["blur", "Blur", "scalar", null],
  ["volume", "Volume", "scalar", "audio-source"], ["effectParam", "Effect parameter", "scalar color", "effect-param"],
  ["width", "Width", "scalar", null], ["height", "Height", "scalar", null], ["strokeWidth", "Stroke width", "scalar", null],
  ["radius", "Radius", "scalar", null], ["radiusTL", "Radius top left", "scalar", null], ["radiusTR", "Radius top right", "scalar", null],
  ["radiusBR", "Radius bottom right", "scalar", null], ["radiusBL", "Radius bottom left", "scalar", null],
  ["gradientStopOffset", "Gradient stop offset", "scalar", "gradient-stop"], ["gradientStopColor", "Gradient stop color", "color", "gradient-stop"],
  ["gradientStopOpacity", "Gradient stop opacity", "scalar", "gradient-stop"], ["textProgress", "Text progress", "scalar", null],
  ["fontWeight", "Font weight", "scalar", "shaped-text"], ["fontWidth", "Font width", "scalar", "shaped-text"],
  ["bendAmplitude", "Bend amplitude", "scalar", "shaped-text"], ["bendPhase", "Bend phase", "scalar", "shaped-text"],
  ["bendWavelength", "Bend wavelength", "scalar", "shaped-text"], ["bendStretch", "Bend stretch", "scalar", "shaped-text"],
  ["textDrawProgress", "Text draw progress", "scalar", "shaped-text"],
  ["maskX", "Mask X", "scalar", "mask"], ["maskY", "Mask Y", "scalar", "mask"], ["maskWidth", "Mask width", "scalar", "box-mask"],
  ["maskHeight", "Mask height", "scalar", "box-mask"], ["morphProgress", "Morph progress", "scalar", "morph-path"],
  ["gap", "Gap", "scalar", "auto-layout"], ["rowGap", "Row gap", "scalar", "auto-layout"], ["paddingTop", "Padding top", "scalar", "auto-layout"],
  ["paddingRight", "Padding right", "scalar", "auto-layout"], ["paddingBottom", "Padding bottom", "scalar", "auto-layout"],
  ["paddingLeft", "Padding left", "scalar", "auto-layout"], ["revealProgress", "Frame reveal", "scalar", "frame"],
  // a path's stroke drawn from its start to this share of its length; the number a counting text shows
  ["drawProgress", "Draw progress", "scalar", "path"], ["number", "Number", "scalar", "counting-text"],
];
export const PROPERTIES = Object.fromEntries(ROWS.map(([name, label, kinds, hint]) => [name, { label, kinds: kinds.split(" "), hint }]));
export const ANIMATABLE = ROWS.map(([name]) => name);
// What only a shape, a text or a file has: a group (a frame is one) cannot be animated in these.
const NOT_A_GROUPS = new Set(["color", "volume", "strokeWidth", "radius", "radiusTL", "radiusTR", "radiusBR", "radiusBL", "gradientStopOffset", "gradientStopColor",
  "gradientStopOpacity", "textProgress", "fontWeight", "fontWidth", "bendAmplitude", "bendPhase", "bendWavelength", "bendStretch", "textDrawProgress", "morphProgress", "drawProgress", "number"]);
export const onGroup = (property) => !NOT_A_GROUPS.has(property);
