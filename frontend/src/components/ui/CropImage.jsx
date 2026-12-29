// Reusable CropImage component with 4/3 aspect framing, lazy loading, and graceful fallback
import { useState } from 'react'
import { Sprout } from 'lucide-react'
import { getCropImage } from '../../lib/cropImages'
import { cn } from '../../lib/utils'

export function CropImage({
  cropType,
  src,
  alt,
  aspectRatio = '4/3',
  className = '',
  imgClassName = '',
}) {
  const [failed, setFailed] = useState(false)
  const resolvedSrc = src || getCropImage(cropType)
  const resolvedAlt = alt || `${cropType || 'Agricultural produce'} harvest`

  const aspectClass =
    aspectRatio === '16/9'
      ? 'aspect-video'
      : aspectRatio === '1/1'
      ? 'aspect-square'
      : 'aspect-[4/3]'

  return (
    <div
      className={cn(
        'relative overflow-hidden bg-oat rounded-xl border border-hairline',
        aspectClass,
        className
      )}
    >
      {failed ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted p-4">
          <Sprout className="w-8 h-8 text-canopy" strokeWidth={1.75} />
          <span className="text-xs font-medium text-loam">{cropType || 'Produce'}</span>
        </div>
      ) : (
        <img
          src={resolvedSrc}
          alt={resolvedAlt}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={cn(
            'w-full h-full object-cover transition-transform duration-300 ease-tactile',
            imgClassName
          )}
        />
      )}
    </div>
  )
}

export default CropImage
