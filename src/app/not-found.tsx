import { TransitionLink } from "@/components/system/PageTransition";

export default function NotFound() {
  return (
    <main id="main" className="gutter flex min-h-[100svh] flex-col justify-center gap-10">
      <p className="mono-label text-mute">
        <span className="text-violet-hi">404</span> · route not found
      </p>
      <h1 className="max-w-[14ch] text-display font-medium">This path doesn&apos;t resolve.</h1>
      <p className="mono-text max-w-md text-fog">
        $ cd /<br />
        <span className="text-dim">The page you asked for isn&apos;t part of the system. Yet.</span>
      </p>
      <TransitionLink href="/" className="mono-label w-fit border-b border-line-strong pb-1 text-paper hover:border-violet">
        ← Back to the interface
      </TransitionLink>
    </main>
  );
}
