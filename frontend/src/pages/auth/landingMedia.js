// Local design-review media only. vite.config.js aliases this module to the
// empty fallback for production builds, so these reference frames are never
// emitted into a release bundle.
const media = import.meta.glob('./local-sequence/*.{avif,svg}', {
  eager: true,
  query: '?inline',
  import: 'default',
})

export const frames = Array.from({ length: 82 }, (_, i) => media[`./local-sequence/${i}.avif`])
export const maize = media['./local-sequence/maize.svg']
export const hasGrowth = frames.every(Boolean)
