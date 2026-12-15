import Link from "next/link";
import { Button } from "@/components/ui/button";
import { KoshMark } from "@/components/kosh/logo";

export default function NotFound() {
  return (
    <div className="bg-dot-grid flex min-h-screen flex-col items-center justify-center gap-5 px-4 text-center">
      <KoshMark className="text-foreground size-10" />
      <div className="space-y-1.5">
        <p className="text-primary font-mono text-xs tracking-[0.14em] uppercase">404</p>
        <h1 className="text-2xl font-semibold tracking-tight">Nothing at this address</h1>
      </div>
      <Button asChild>
        <Link href="/">Back to the desk</Link>
      </Button>
    </div>
  );
}
