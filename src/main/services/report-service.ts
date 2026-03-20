import type { ActivitySample, ActivityBlock, DailyReport, WorkSession } from '../../shared/types';
import { isBrowserApp } from './browser';
import { getDayBounds } from './date';
import type { DataStore } from './storage';

interface BlockAccumulator extends ActivityBlock {
  mergeKey: string;
}

export class ReportService {
  constructor(private readonly store: DataStore) {}

  async generateDailyReport(date: string): Promise<DailyReport> {
    const bounds = getDayBounds(date);
    const sessions = await this.store.getWorkSessionsInRange(bounds.startMs, bounds.endMs);
    const samples = await this.store.getActivitySamplesInRange(bounds.startMs, bounds.endMs);

    const topApps = new Map<string, number>();
    const topDomains = new Map<string, number>();

    let activeMs = 0;
    let idleMs = 0;
    let screenshotCount = 0;

    const activityBlocks: BlockAccumulator[] = [];

    for (let index = 0; index < samples.length; index += 1) {
      const sample = samples[index];
      if (!sample) {
        continue;
      }
      const durationMs = this.resolveSampleDurationMs(index, samples, sessions, bounds.endMs);
      if (durationMs <= 0) {
        continue;
      }

      if (sample.screenshotPath) {
        screenshotCount += 1;
      }

      if (sample.isIdle) {
        idleMs += durationMs;
      } else {
        activeMs += durationMs;
      }

      const appKey = sample.appName || sample.processName || 'unknown_app';
      topApps.set(appKey, (topApps.get(appKey) ?? 0) + durationMs);

      const domainKey = this.resolveDomainBucket(sample);
      if (domainKey) {
        topDomains.set(domainKey, (topDomains.get(domainKey) ?? 0) + durationMs);
      }

      const block = this.toBlock(sample, durationMs);
      const previousBlock = activityBlocks[activityBlocks.length - 1];

      if (previousBlock && previousBlock.mergeKey === block.mergeKey && block.startTime <= previousBlock.endTime + 6_000) {
        previousBlock.endTime = block.endTime;
        previousBlock.durationMs = previousBlock.endTime - previousBlock.startTime;
      } else {
        activityBlocks.push({ ...block, mergeKey: block.mergeKey });
      }
    }

    const totalTrackedMs = sessions.reduce((acc, session) => {
      const start = Math.max(session.startedAt, bounds.startMs);
      const end = Math.min(session.endedAt ?? Date.now(), bounds.endMs);
      return acc + Math.max(0, end - start);
    }, 0);

    return {
      date,
      totalTrackedMs,
      activeMs,
      idleMs,
      sessionWindows: sessions.map((session) => ({
        startedAt: session.startedAt,
        endedAt: session.endedAt
      })),
      screenshotCount,
      topApplications: this.sortDurationMap(topApps),
      topDomains: this.sortDurationMap(topDomains),
      activityBlocks: activityBlocks.map(({ mergeKey: _mergeKey, ...block }) => block)
    };
  }

  private resolveSampleDurationMs(
    sampleIndex: number,
    samples: ActivitySample[],
    sessions: WorkSession[],
    dayEndMs: number
  ): number {
    const sample = samples[sampleIndex];
    if (!sample) {
      return 0;
    }
    const nextSample = samples[sampleIndex + 1];

    const session = sessions.find((item) => item.id === sample.sessionId);
    const sessionEnd = session ? Math.min(session.endedAt ?? Date.now(), dayEndMs) : dayEndMs;

    const endMs = nextSample ? Math.min(nextSample.timestamp, sessionEnd) : sessionEnd;
    return Math.max(0, endMs - sample.timestamp);
  }

  private resolveDomainBucket(sample: ActivitySample): string | null {
    if (sample.domain) {
      return sample.domain;
    }

    if (isBrowserApp(sample.appName, sample.processName)) {
      return 'browser_unknown';
    }

    return null;
  }

  private toBlock(sample: ActivitySample, durationMs: number): BlockAccumulator {
    const label = sample.isIdle
      ? 'idle'
      : sample.domain || (isBrowserApp(sample.appName, sample.processName) ? 'browser_unknown' : sample.appName || 'unknown_app');

    return {
      startTime: sample.timestamp,
      endTime: sample.timestamp + durationMs,
      label,
      appName: sample.appName,
      windowTitle: sample.windowTitle,
      isIdle: sample.isIdle,
      durationMs,
      mergeKey: `${sample.isIdle ? 'idle' : 'active'}|${label}|${sample.windowTitle}`
    };
  }

  private sortDurationMap(source: Map<string, number>): Array<{ name: string; durationMs: number }> {
    return [...source.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 10)
      .map(([name, durationMs]) => ({ name, durationMs }));
  }
}
