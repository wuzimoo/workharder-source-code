const BROWSER_NAMES = ['chrome', 'safari', 'firefox', 'arc', 'edge', 'brave', 'opera', 'vivaldi'];

export function isBrowserApp(appName: string, processName: string): boolean {
  const value = `${appName} ${processName}`.toLowerCase();
  return BROWSER_NAMES.some((browser) => value.includes(browser));
}

export function extractDomain(urlValue: string | null | undefined): string | null {
  if (!urlValue) {
    return null;
  }

  try {
    const parsed = new URL(urlValue);
    return parsed.hostname || null;
  } catch {
    return null;
  }
}
