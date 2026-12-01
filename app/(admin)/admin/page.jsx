import { prisma } from "@/lib/db/prisma";
import { AdminConsoleClient } from "./admin-client";

export const dynamic = "force-dynamic";

export default async function AdminConsolePage() {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return <AdminConsoleClient initialUsers={users} />;
}
