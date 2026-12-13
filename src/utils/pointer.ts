export function isTouchPrimaryInput(view: { matchMedia?: ((query: string) => { matches: boolean }) | undefined } = window): boolean {
  return view.matchMedia?.('(pointer: coarse)').matches ?? false;
}
