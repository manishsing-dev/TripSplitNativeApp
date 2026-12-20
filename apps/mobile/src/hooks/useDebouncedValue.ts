import { useEffect, useState } from 'react';

/**
 * Debounces a rapidly changing value (such as live search text) by `delayMs`.
 */
export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(
      () => {
        setDebounced(value);
      },
      delayMs <= 0 ? 0 : delayMs,
    );
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return delayMs <= 0 ? value : debounced;
}
