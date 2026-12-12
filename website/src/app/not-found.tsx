import { ButtonLink } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-32 text-center">
      <p className="font-mono text-sm text-muted-fg">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Page not found</h1>
      <div className="mt-8"><ButtonLink href="/">Back to the home page</ButtonLink></div>
    </div>
  );
}
