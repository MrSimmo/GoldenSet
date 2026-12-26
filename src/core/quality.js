// Visual tiers. `scale` is render resolution relative to the output (temporal upscaling fills the rest);
// `maxPixels` caps output size so a 5K display does not cost more than the tier was tuned for.
export const TIERS = {
  low: { label: 'Low', order: 0, maxPixels: 1.0e6, maxRatio: 1.25, scale: 1, msaa: 0, taa: false, ao: false, bloom: false, motionBlur: false, shafts: false, dof: false, shadow: 1024, soft: false, crowd: 0.45, detail: 0, reflect: 0, grass: 0, dust: 0.35 },
  medium: { label: 'Medium', order: 1, maxPixels: 2.2e6, maxRatio: 1.75, scale: 1, msaa: 4, taa: false, ao: false, bloom: true, motionBlur: false, shafts: true, dof: false, shadow: 2048, soft: false, crowd: 0.7, detail: 1, reflect: 0.35, grass: 0, dust: 0.6 },
  high: { label: 'High', order: 2, maxPixels: 4.2e6, maxRatio: 2, scale: 0.75, msaa: 0, taa: true, ao: true, bloom: true, motionBlur: false, shafts: true, dof: true, shadow: 3072, soft: true, crowd: 1, detail: 2, reflect: 0.5, grass: 0.5, dust: 1 },
  ultra: { label: 'Ultra', order: 3, maxPixels: 8.3e6, maxRatio: 2, scale: 0.85, msaa: 0, taa: true, ao: true, bloom: true, motionBlur: true, shafts: true, dof: true, shadow: 4096, soft: true, crowd: 1, detail: 2, reflect: 0.75, grass: 1, dust: 1 },
};
export const TIER_NAMES = Object.keys(TIERS);

// iPad Pro panels that only shipped with an M4 or later, in physical pixels, long side first.
const M4_IPADS = ['2752x2064', '2420x1668'];

// First guess from what the browser tells us; the frame-time governor corrects it later.
// Safari never reports more than 8 cores on a Mac, so 8 has to be enough for the top tier.
export function detectTier(isWebGPU) {
  const mobile = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4;
  const sides = [screen.width, screen.height].map((v) => Math.round(v * devicePixelRatio)).sort((a, b) => b - a);
  if (!isWebGPU) return mobile ? 'low' : cores >= 8 ? 'high' : 'medium';
  if (mobile) return M4_IPADS.includes(sides.join('x')) ? 'ultra' : sides[0] * sides[1] > 3.7e6 && Math.min(screen.width, screen.height) >= 768 ? 'high' : 'medium';
  return cores >= 8 ? 'ultra' : 'medium';
}
