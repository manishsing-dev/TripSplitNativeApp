// src/services/network/networkState.ts
import {
  getSessionEpoch,
  hasSyncAccount,
  onSyncAccountChange,
} from '../../db/sessionEpoch';
import type { QueueGroup } from '../../db/database.interface';
import { Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { syncEngine } from '../../sync/syncEngine';
import { syncQueue } from '../../sync/syncQueue';

export type NetworkStatus = 'ONLINE' | 'OFFLINE';
export type SyncStatusState = 'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR';

export type NetworkListener = (status: {
  isOnline: boolean;
  syncState: SyncStatusState;
  pendingCount: number;
  groups: QueueGroup[];
  lastPull: string | null;
  queueUnavailable: boolean;
}) => void;

class NetworkStateService {
  private isOnline: boolean = true;
  private syncState: SyncStatusState = 'IDLE';
  private pendingCount: number = 0;
  private groups: QueueGroup[] = [];
  private lastPull: string | null = null;
  private queueUnavailable = false;
  private revision = 0;
  private listeners: Set<NetworkListener> = new Set();
  private subscription: any = null;

  constructor() {
    onSyncAccountChange(() => {
      this.revision++;
      this.syncState = 'IDLE';
      this.pendingCount = 0;
      this.lastPull = null;
      this.groups = [];
      this.queueUnavailable = false;
      this.notify();
      // Wait for the previous database lease to detach before reading.
      void Promise.resolve().then(() => this.refreshPendingCount());
    });
    syncQueue.subscribe(() => {
      void this.refreshPendingCount();
    });
    this.initialize();
  }

  private async initialize() {
    // Initial connectivity check
    await this.checkConnectivity();

    // Listen for network changes
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.addEventListener('online', () => this.handleOnlineChange(true));
        window.addEventListener('offline', () =>
          this.handleOnlineChange(false),
        );
      }
    } else {
      try {
        this.subscription = NetInfo.addEventListener(state => {
          // Only treat as offline when the OS explicitly reports no connection;
          // isInternetReachable can falsely report false on 5G/VPNs.
          const online = state.isConnected !== false;
          return this.handleOnlineChange(online);
        });
      } catch (err) {
        console.warn(
          '[NetworkState] Failed to attach NetworkStateListener:',
          err,
        );
      }
    }

    // Subscribe to sync engine status
    syncEngine.subscribe(state => {
      this.syncState = state;
      this.refreshPendingCount();
    });

    // Load queued changes on startup
    this.refreshPendingCount();
  }

  async checkConnectivity(): Promise<boolean> {
    try {
      if (Platform.OS === 'web') {
        this.isOnline =
          typeof navigator !== 'undefined' ? navigator.onLine : true;
      } else {
        const state = await NetInfo.fetch();
        this.isOnline = state.isConnected !== false;
      }
    } catch {
      this.isOnline = true;
    }
    this.notify();
    return this.isOnline;
  }

  private async handleOnlineChange(online: boolean) {
    const epoch = getSessionEpoch();
    const wasOffline = !this.isOnline;
    this.isOnline = online;
    await this.refreshPendingCount();

    // Auto-trigger sync when transitioning from offline to online
    if (
      wasOffline &&
      online &&
      this.isOnline &&
      epoch === getSessionEpoch() &&
      hasSyncAccount()
    ) {
      console.log('[NETWORK_ONLINE] Connectivity restored');
      console.log(
        '[SYNC_TRIGGERED] Reason: network_reconnect (forceRetry=true)',
      );
      syncEngine.sync(undefined, true).catch(() => {});
    }

    this.notify();
  }

  async refreshPendingCount(): Promise<number> {
    if (!hasSyncAccount()) return 0;
    const epoch = getSessionEpoch();
    const revision = ++this.revision;
    const stale = () =>
      epoch !== getSessionEpoch() || revision !== this.revision;
    try {
      const { groups, lastPull } = await syncQueue.overview();
      if (stale()) return this.pendingCount;
      this.groups = groups;
      this.lastPull = lastPull;
      this.pendingCount = groups.reduce((sum, row) => sum + row.count, 0);
      this.queueUnavailable = false;
    } catch {
      if (stale()) return this.pendingCount;
      this.queueUnavailable = true;
    }
    this.notify();
    return this.pendingCount;
  }

  subscribe(listener: NetworkListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => this.listeners.delete(listener);
  }

  private notify() {
    const state = this.getStatus();
    this.listeners.forEach(fn => fn(state));
  }

  getStatus() {
    return {
      isOnline: this.isOnline,
      syncState: this.syncState,
      pendingCount: this.pendingCount,
      groups: this.groups,
      lastPull: this.lastPull,
      queueUnavailable: this.queueUnavailable,
    };
  }
}

export const networkStateService = new NetworkStateService();
