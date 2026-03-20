import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Logger {
  constructor(private readonly logFilePath: string) {
    mkdirSync(dirname(logFilePath), { recursive: true });
  }

  info(message: string): void {
    this.write('INFO', message);
  }

  warn(message: string): void {
    this.write('WARN', message);
  }

  error(message: string, error?: unknown): void {
    const suffix = error ? ` | ${this.formatUnknown(error)}` : '';
    this.write('ERROR', `${message}${suffix}`);
  }

  private write(level: string, message: string): void {
    const line = `${new Date().toISOString()} [${level}] ${message}\n`;
    appendFileSync(this.logFilePath, line, 'utf8');
    if (level === 'ERROR') {
      console.error(line.trim());
      return;
    }
    if (level === 'WARN') {
      console.warn(line.trim());
      return;
    }
    console.log(line.trim());
  }

  private formatUnknown(error: unknown): string {
    if (error instanceof Error) {
      return `${error.name}: ${error.message}`;
    }
    return String(error);
  }
}
