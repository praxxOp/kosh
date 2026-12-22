import Link from "next/link";
import { Button } from "@/components/ui/button";
import Logo from "@/components/layout/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 px-4 text-center">
      <Logo className="me-0 size-12" />
      <div className="space-y-1.5">
        <p className="text-muted-foreground text-sm font-medium">404</p>
        <h1 className="text-2xl font-bold tracking-tight">Nothing at this address</h1>
      </div>
      <Button asChild>
        <Link href="/">Back to the dashboard</Link>
      </Button>
    </div>
  );
}
