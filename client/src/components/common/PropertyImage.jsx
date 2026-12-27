import { memo } from 'react';

const LOCAL_PROP_PREFIX = '/images/properties/';

/**
 * Renders responsive AVIF -> WebP -> JPEG `<picture>` elements for local
 * compressed property assets, falling back cleanly for uploaded images.
 */
const PropertyImage = memo(function PropertyImage({
  src,
  alt,
  className = '',
  priority = false,
  sizes = '(max-width: 640px) 92vw, 440px',
}) {
  const isLocalOptimized =
    typeof src === 'string' &&
    src.startsWith(LOCAL_PROP_PREFIX) &&
    /\.(jpe?g|png)$/i.test(src);

  const imgProps = {
    src,
    alt,
    width: 800,
    height: 450,
    loading: priority ? 'eager' : 'lazy',
    decoding: 'async',
    fetchpriority: priority ? 'high' : 'auto',
    className,
  };

  if (!isLocalOptimized) {
    return <img {...imgProps} />;
  }

  const base = src.replace(/\.(jpe?g|png)$/i, '');

  return (
    <picture>
      <source
        type="image/avif"
        srcSet={`${base}-480.avif 480w, ${base}-800.avif 800w`}
        sizes={sizes}
      />
      <source
        type="image/webp"
        srcSet={`${base}-480.webp 480w, ${base}-800.webp 800w`}
        sizes={sizes}
      />
      <img {...imgProps} />
    </picture>
  );
});

export default PropertyImage;
