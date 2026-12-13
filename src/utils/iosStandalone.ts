export function isIOSStandalone(options: { userAgent: string; platform: string; maxTouchPoints: number; standalone: boolean; displayModeStandalone: boolean }): boolean {
  const { userAgent, platform, maxTouchPoints, standalone, displayModeStandalone } = options;
  if (!standalone && !displayModeStandalone) {
    return false;
  }

  const isIOS = /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  return isIOS;
}

export function applyIOSStandaloneClass(root: HTMLElement = document.documentElement): boolean {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  const isStandalone = navigatorWithStandalone.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const matches = isIOSStandalone({
    userAgent: navigator.userAgent,
    platform: navigator.platform ?? '',
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: navigatorWithStandalone.standalone === true,
    displayModeStandalone: isStandalone,
  });
  root.classList.toggle('ios-standalone', matches);
  return matches;
}
