import { Sidebar } from "@/components/layout/sidebar";
import { TenantProvider } from "@/components/tenant/tenant-provider";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <TenantProvider>
      <div className="flex min-h-screen bg-[#090a0d] text-zinc-100">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">{children}</div>
      </div>
    </TenantProvider>
  );
}
