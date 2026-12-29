/** For the button that starts the work: Enter is enough, and the page stays where it is. */
export const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
