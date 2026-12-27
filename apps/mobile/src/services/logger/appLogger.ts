import config from '../../config';

export type AppLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type AppLogCategory =
  | 'API'
  | 'AUTH'
  | 'BOOKING'
  | 'VENDOR'
  | 'SOCKET'
  | 'NAVIGATION'
  | 'PUSH'
  | 'SYSTEM';

export interface AppLogEntry {
  id: string;
  timestamp: string;
  level: AppLogLevel;
  category: AppLogCategory;
  message: string;
  requestId?: string;
  metadata?: Record<string, any>;
}

type LogListener = (entries: AppLogEntry[]) => void;

const MAX_CLIENT_LOGS = 300;
const SENSITIVE_KEY_RE =
  /(password|token|secret|authorization|cookie|apikey|cvv)/i;

function sanitizeMeta(
  data?: Record<string, any>,
  depth = 0,
): Record<string, any> | undefined {
  if (!data || typeof data !== 'object' || depth > 4) return undefined;
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeMeta(v, depth + 1);
    } else {
      clean[k] = v;
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

class AppLogger {
  private entries: AppLogEntry[] = [];
  private listeners = new Set<LogListener>();
  private seq = 0;

  private emit(
    level: AppLogLevel,
    category: AppLogCategory,
    message: string,
    metadata?: Record<string, any>,
    requestId?: string,
  ): AppLogEntry {
    this.seq += 1;
    const cleanMeta = sanitizeMeta(metadata);
    const entry: AppLogEntry = {
      id: `m_${Date.now()}_${this.seq}`,
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      requestId,
      metadata: cleanMeta,
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_CLIENT_LOGS) {
      this.entries.splice(0, this.entries.length - MAX_CLIENT_LOGS);
    }

    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      const reqTag = requestId ? ` [${requestId.slice(0, 8)}]` : '';
      const line = `[${category}]${reqTag} ${message}`;
      if (level === 'error') console.error(line, cleanMeta || '');
      else if (level === 'warn') console.warn(line, cleanMeta || '');
      else if (level !== 'debug') console.log(line, cleanMeta || '');

      this.forwardToLocalBackend(entry);
    }

    this.notify();
    return entry;
  }

  private forwardToLocalBackend(entry: AppLogEntry): void {
    // Config errors must not trigger a secondary failure or a fallback network call.
    let apiUrl: string;
    try {
      apiUrl = config.API_URL;
    } catch {
      return;
    }
    // Only forward to local dev server so VS Code shows unified mobile+backend logs
    if (
      !apiUrl ||
      (!apiUrl.includes('localhost') &&
        !apiUrl.includes('10.0.2.2') &&
        !apiUrl.includes('192.168.'))
    ) {
      return;
    }
    if (entry.message.includes('/dev/logs')) return;
    if (entry.level === 'debug') return;

    fetch(`${apiUrl}/dev/logs/client`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).catch(() => {
      // Never loop or surface UI errors from background log forwarding
    });
  }

  private notify(): void {
    const snapshot = this.getLogs();
    this.listeners.forEach(listener => {
      try {
        listener(snapshot);
      } catch {
        // ignore listener failure
      }
    });
  }

  debug(
    category: AppLogCategory,
    message: string,
    metadata?: Record<string, any>,
    requestId?: string,
  ) {
    return this.emit('debug', category, message, metadata, requestId);
  }

  info(
    category: AppLogCategory,
    message: string,
    metadata?: Record<string, any>,
    requestId?: string,
  ) {
    return this.emit('info', category, message, metadata, requestId);
  }

  warn(
    category: AppLogCategory,
    message: string,
    metadata?: Record<string, any>,
    requestId?: string,
  ) {
    return this.emit('warn', category, message, metadata, requestId);
  }

  error(
    category: AppLogCategory,
    message: string,
    metadata?: Record<string, any>,
    requestId?: string,
  ) {
    return this.emit('error', category, message, metadata, requestId);
  }

  getLogs(): AppLogEntry[] {
    return [...this.entries].reverse();
  }

  clear(): void {
    this.entries = [];
    this.notify();
  }

  subscribe(listener: LogListener): () => void {
    this.listeners.add(listener);
    listener(this.getLogs());
    return () => {
      this.listeners.delete(listener);
    };
  }

  exportText(): string {
    return this.getLogs()
      .map(e => {
        const reqPart = e.requestId ? ` [req:${e.requestId.slice(0, 8)}]` : '';
        const metaPart = e.metadata ? ` ${JSON.stringify(e.metadata)}` : '';
        return `${e.timestamp} [MOBILE] [${e.level.toUpperCase()}] [${e.category}]${reqPart} ${e.message}${metaPart}`;
      })
      .join('\n');
  }
}

export const appLogger = new AppLogger();
