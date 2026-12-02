/**
 * Run `cb` once the page is actually visible to the viewer.
 *
 * Direct load: immediately (afterTransition = false).
 * Arrival through the global power-cycle transition: the overlay keeps
 * `html.is-transitioning` until it has fully opened, so wait for that class
 * to go (afterTransition = true). A timeout guarantees we never wait forever.
 *
 * Returns a cancel function (safe to call at any time).
 */
export function whenPageRevealed(cb: (afterTransition: boolean) => void, maxWaitMs = 4000): () => void {
  const html = document.documentElement;
  if (!html.classList.contains("is-transitioning")) {
    cb(false);
    return () => {};
  }

  let done = false;
  let observer: MutationObserver | null = null;
  let timer = 0;

  const stop = () => {
    done = true;
    observer?.disconnect();
    window.clearTimeout(timer);
  };
  const finish = () => {
    if (done) return;
    stop();
    cb(true);
  };

  observer = new MutationObserver(() => {
    if (!html.classList.contains("is-transitioning")) finish();
  });
  observer.observe(html, { attributes: true, attributeFilter: ["class"] });
  timer = window.setTimeout(finish, maxWaitMs);

  return stop;
}
