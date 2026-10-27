import { TenantProvider } from "@/components/tenant/tenant-provider";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <TenantProvider>{children}</TenantProvider>;
}
