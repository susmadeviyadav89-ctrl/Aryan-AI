import { useState } from 'react';

interface BrandMarkProps {
  sizeClass?: string;
  alt?: string;
}

export function BrandMark({ sizeClass = 'w-8 h-8 rounded-lg', alt = 'Aryan AI' }: BrandMarkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        className={`${sizeClass} shrink-0 flex items-center justify-center bg-slate-900 text-white dark:bg-blue-600 font-display font-bold select-none`}
        aria-label={alt}
      >
        <svg viewBox="0 0 24 24" className="w-3/5 h-3/5" fill="none" aria-hidden="true">
          <path
            d="M12 3.5L4.5 20.5H8.4L10 16.6H14L15.6 20.5H19.5L12 3.5ZM11.1 13.4L12 10.9L12.9 13.4H11.1Z"
            fill="currentColor"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src="/src/assets/images/aryan_ai_emblem_1797087173230.jpg"
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} shrink-0 object-cover select-none`}
    />
  );
}
