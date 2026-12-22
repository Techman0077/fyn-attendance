import { useState, useEffect } from 'react';

export default function EmployeePhoto({ src, alt = 'Employee', className = 'thumb', placeholderText = '' }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (!src || broken) {
    return (
      <span className={`${className} ph`} role="img" aria-label={`${alt} (no photo)`}>
        {placeholderText}
      </span>
    );
  }

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}
